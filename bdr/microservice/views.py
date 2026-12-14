import json
import numpy as np
import skimage as sk
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt


def compute_mbr_points(dict_geometry, r_buffer = 1):
    """
    This function will compute the 8 points from the Minimum Bounding 
    Rectangle drawn on a Polygon or MultiPolygon, 
    if it is a PointMarker, it will draw a buffer of 1 pixel radius
    and then extract the 8 points from the MBR.
    """
    coords = dict_geometry["coordinates"][0]
    if dict_geometry["type"] == "Polygon":
        x_min, y_min = np.inf, np.inf
        x_max, y_max = -np.inf, -np.inf
        for c in coords:
            x, y = c
            if x < x_min:
                x_min = x
            if x > x_max:
                x_max = x
            if y < y_min:
                y_min = y
            if y > y_max:
                y_max = y
    elif dict_geometry["type"] == "Point":
        x, y = coords
        x_min, x_max = x - r_buffer, x + r_buffer
        y_min, y_max = y -r_buffer, y + r_buffer
    else:
        return None
    return [
        [x_min, y_max], [(x_min + x_max) / 2, y_max], 
        [x_max, y_max],
        [x_max, (y_min + y_max) / 2], [x_max, y_min],
        [(x_min + x_max) / 2, y_min],
        [x_min, y_min], 
        [x_min, (y_min + y_max) / 2] 
    ]


def junctions_detector(data, map_type, tol=1.0):
    """
    Detects the junctions on a base map or sketch map automaticallly.
    data: list of (line id, GeoJSON geometry dict) pairs.

    A junction is any point where two or more lines meet (so a turn
    between two streets counts too, e.g. in route or maze sketches):
      - endpoints are compared after rounding to 3 decimals, so tiny
        float differences do not hide a junction;
      - an endpoint lying on another line (within `tol` pixels) counts
        too (T-junction). Same rule as find_juncs_from_geojson in GMDA.
    """
    def point_on_segment(px, py, ax, ay, bx, by):
        abx, aby = bx - ax, by - ay
        ab_len_sq = abx * abx + aby * aby
        if ab_len_sq == 0:
            return False
        t = ((px - ax) * abx + (py - ay) * aby) / ab_len_sq
        if t < 0 or t > 1:
            return False
        dx, dy = px - (ax + t * abx), py - (ay + t * aby)
        return dx * dx + dy * dy <= tol * tol

    lines = [(str(l_id), geom["coordinates"]) for l_id, geom in data
             if len(geom["coordinates"]) > 1]
    coord_map = {}  # rounded (x, y) -> list of line ids meeting there

    def add(pt, l_id):
        key = (round(pt[0], 3), round(pt[1], 3))
        coord_map.setdefault(key, [])
        if l_id not in coord_map[key]:
            coord_map[key].append(l_id)

    for l_id, coords in lines:  # shared endpoints
        for pt in (coords[0], coords[-1]):
            add(pt, l_id)
    for l_id, coords in lines:  # endpoint on another line (T-junction)
        for pt in (coords[0], coords[-1]):
            for other_id, other in lines:
                if other_id == l_id:
                    continue
                for k in range(len(other) - 1):
                    if point_on_segment(pt[0], pt[1], other[k][0], other[k][1],
                                        other[k + 1][0], other[k + 1][1]):
                        add(pt, l_id)
                        add(pt, other_id)
                        break

    prefix = 'JB' if map_type == 'basemap' else 'JS'
    junctions = {}  # [JBx/JSx]: [[x, y], [id_lines]]
    dict_mbr = {}   # MBR points of each junction
    j_id = 0
    for (x, y), id_lines in coord_map.items():
        if len(id_lines) >= 2:  # two or more lines meet -> junction
            junc = prefix + str(j_id)
            junctions[junc] = [[x, y], id_lines]
            point = {'type': 'Point', 'coordinates': [[x, y]]}
            dict_mbr[junc] = compute_mbr_points(point)
            j_id += 1
    return junctions, dict_mbr

def mbr_features(role, ref, group_id, pts):
    """The 8-point MBR as one polygon + its 8 numbered points (clockwise from top-left)."""
    common = {'role': role, 'group_id': group_id, 'ref': ref}
    ring = [list(pt) for pt in pts] + [list(pts[0])]
    feats = [{'type': 'Feature',
              'geometry': {'type': 'Polygon', 'coordinates': [ring]},
              'properties': dict(common, kind='mbr')}]
    for i, pt in enumerate(pts, start=1):
        feats.append({'type': 'Feature',
                      'geometry': {'type': 'Point', 'coordinates': list(pt)},
                      'properties': dict(common, kind='mbr_point', index=i)})
    return feats


def compute_LandmarksBDR(basemap_geojson, sketchmap_geojson):
    """
    Returns a JSON file with the 6 BDR measures calculated on landmarks.
    """
    # Data preparation
    # (id, SketchAlign, geometry) / (id, geometry); plain lists, see junctions_detector
    bsm_data = []
    skm_data = []
    dict_align = {} # stores the (base map id, sketch map id) pairs
    X = [] # coordinates of points on the base map
    Y = [] # coordinates of points on the sketch map
    used_pairs = []  # (base id, sketch id, base MBR points, sketch MBR points) of the landmarks used in the fit

    # Sketch map: extraction of the drawn landmarks
    for j in range(len(sketchmap_geojson["features"])): # fills skm_data
        geometry_j = sketchmap_geojson["features"][j]["geometry"]
        if geometry_j["type"] in ("Polygon", "Point"): # only 1:1 polygons/points considered
            id_j = sketchmap_geojson["features"][j]["properties"]["id"]
            skm_data.append((id_j, geometry_j))

    # Base map: creation of a subdataset with only 1:1 aligned polygons
    for i in range(len(basemap_geojson["features"])): # fills bsm_data
        geometry_i = basemap_geojson["features"][i]["geometry"]
        if geometry_i["type"] in ("Polygon", "Point"): # only 1:1 polygons/points considered
            aligned_i = basemap_geojson["features"][i]["properties"]["aligned"]
            if aligned_i:
                SketchAlign_i = basemap_geojson["features"][i]["properties"]["SketchAlign"]
                if type(SketchAlign_i) != list or ( type(SketchAlign_i) == list and len(SketchAlign_i) == 1 ):
                    id_i = basemap_geojson["features"][i]["properties"]["id"]
                    bsm_data.append((id_i, SketchAlign_i, geometry_i))

    # Landmarks alignment
                    if type(SketchAlign_i) == list:
                        dict_align[id_i] = int(SketchAlign_i[0][1:]) # landmark id on sketch map saved without 'S'
                    else: # type String
                        dict_align[id_i] = int(SketchAlign_i[1:])

    # MBRs calculation for the base map & sketch map
                    skm_id = dict_align[id_i]
                    for k in range(len(skm_data)):
                        if str(skm_data[k][0]) == str(skm_id):
                            skm_geom = skm_data[k][1] # geometry corresponding to skm_id
                    bsm_coords_mbr = compute_mbr_points(geometry_i)
                    skm_coords_mbr = compute_mbr_points(skm_geom)
                    X.extend(bsm_coords_mbr)
                    Y.extend(skm_coords_mbr)
                    # keeping the 8 MBR points, so the frontend can draw exactly what was used in the fit
                    used_pairs.append((id_i, skm_id, bsm_coords_mbr, skm_coords_mbr))

    # Estimation of the transformation parameters
    X, Y = np.array(X), np.array(Y)
    tform = sk.transform.SimilarityTransform()
    tform.estimate(X, Y)
    predicted_Y = tform(X)

    # Computation of the 6 BDR measures
    A, B = Y[:, 0], Y[:, 1]
    pred_A, pred_B = predicted_Y[:, 0], predicted_Y[:, 1]
    mean_A, mean_B = np.mean(A), np.mean(B)
    r = 1 - np.sum( (A-pred_A)**2 + (B-pred_B)**2 ) / np.sum( (A-mean_A)**2 + (B-mean_B)**2 )
    DI = 100 * np.sqrt(1 - r**2)
    phi = tform.scale
    theta = np.degrees(tform.rotation)
    alpha1, alpha2 = tform.translation 

    # Layers shown in the frontend: the 8-point MBR (the points BDR really works with)
    # of every landmark that actually entered the fit
    layer_group, base_mbr_feats, sketch_mbr_feats, seen_sketch = {}, [], [], set()
    for b_id, s_id, b_mbr, s_mbr in used_pairs:
        # a sketch landmark and the base landmark(s) aligned to it share one group id (= one colour)
        gid = layer_group.setdefault(s_id, len(layer_group) + 1)
        # 8-point MBR of the base landmark
        base_mbr_feats += mbr_features('base', str(b_id), gid, b_mbr)
        # the sketch landmark is drawn only once, even if several base landmarks are aligned to it
        if s_id not in seen_sketch:
            seen_sketch.add(s_id)
            sketch_mbr_feats += mbr_features('sketch', 'S' + str(s_id), gid, s_mbr)

    return {
        'r': round(r, 4),
        'DI': round(DI, 4),
        'phi': round(phi, 4),
        'theta': round(theta, 4),
        'alpha1': round(alpha1, 4),
        'alpha2': round(alpha2, 4),
        'basemapMBR': {'type': 'FeatureCollection', 'features': base_mbr_feats},
        'sketchmapMBR': {'type': 'FeatureCollection', 'features': sketch_mbr_feats},
    }


def compute_JunctionsBDR(basemap_geojson, sketchmap_geojson):
    """
    Returns a JSON file with the 6 BDR measures calculated on junctions.
    """
    # Data preparation
    # (id, geometry) pairs; plain lists, see junctions_detector
    bsm_data = []
    skm_data = []
    X = [] # coordinates of points on the base map
    Y = [] # coordinates of points on the sketch map

    # Sketch map: extraction of the drawn landmarks
    for j in range(len(sketchmap_geojson["features"])): # fills skm_data  
        geometry_j = sketchmap_geojson["features"][j]["geometry"]
        if geometry_j["type"] == "LineString": # only 1:1 lines considered
            id_j = sketchmap_geojson["features"][j]["properties"]["id"]
            skm_data.append((id_j, geometry_j))

    # Base map: creation of a subdataset with only 1:1 aligned polygons
    for i in range(len(basemap_geojson["features"])): # fills bsm_data
        geometry_i = basemap_geojson["features"][i]["geometry"]
        if geometry_i["type"] == "LineString": # only 1:1 lines considered
            aligned_i = basemap_geojson["features"][i]["properties"]["aligned"]
            if aligned_i:
                SketchAlign_i = basemap_geojson["features"][i]["properties"]["SketchAlign"]
                if type(SketchAlign_i) != list or ( type(SketchAlign_i) == list and len(SketchAlign_i) == 1 ):
                    id_i = basemap_geojson["features"][i]["properties"]["id"]
                    bsm_data.append((id_i, geometry_i))

    # Detection of junctions
    bsm_junctions, bsm_dict_mbr = junctions_detector(bsm_data, "basemap")
    skm_junctions, skm_dict_mbr = junctions_detector(skm_data, "sketchmap")
    
    # Junctions alignment (1:1 only)
    # A sketch junction matches a base junction if all its lines are among
    # the base junction's lines. With two-line junctions one sketch junction
    # can fit several base junctions (or the reverse); such ambiguous
    # matches are skipped so no junction enters the regression twice.
    
    candidates = {}  # sketch junction -> matching base junctions
    for skm_junc, (_, skm_id_lines) in skm_junctions.items():
        candidates[skm_junc] = [bsm_junc for bsm_junc, (_, bsm_id_lines) in bsm_junctions.items()
                                if set(skm_id_lines) <= set(bsm_id_lines)]
    base_use = {}  # base junction -> how many sketch junctions picked it
    for bsm_list in candidates.values():
        for bsm_junc in bsm_list:
            base_use[bsm_junc] = base_use.get(bsm_junc, 0) + 1
    for skm_junc, bsm_list in candidates.items():
        if len(bsm_list) == 1 and base_use[bsm_list[0]] == 1:
            X.extend(bsm_dict_mbr[bsm_list[0]])
            Y.extend(skm_dict_mbr[skm_junc])

    if len(X) < 2 * 8:  # need at least 2 matched junctions for the fit
        return {'ERROR': 'Insufficient junction pairs'}

    # Estimation of the transformation parameters
    X, Y = np.array(X), np.array(Y)
    tform = sk.transform.SimilarityTransform()
    tform.estimate(X, Y)
    predicted_Y = tform(X)

    # Computation of the 6 BDR measures
    A, B = Y[:, 0], Y[:, 1]
    pred_A, pred_B = predicted_Y[:, 0], predicted_Y[:, 1]
    mean_A, mean_B = np.mean(A), np.mean(B)
    r = 1 - np.sum( (A-pred_A)**2 + (B-pred_B)**2 ) / np.sum( (A-mean_A)**2 + (B-mean_B)**2 )
    DI = 100 * np.sqrt(1 - r**2)
    phi = tform.scale
    theta = np.degrees(tform.rotation)
    alpha1, alpha2 = tform.translation 
    return {
        'r': round(r, 4),
        'DI': round(DI, 4),
        'phi': round(phi, 4),
        'theta': round(theta, 4),
        'alpha1': round(alpha1, 4),
        'alpha2': round(alpha2, 4)
    }


@csrf_exempt
def calculateLandmarksBDR(request):
    """ 
    This is the function that Django will call when the frontend 
    sends a POST request to /bdr/calculateLandmarksBDR/ 
    It reads the two geoJSON payloads and then passes them to 
    compute_bdr, and then sends then back as JSON.

    """
    if request.method != 'POST':
        return JsonResponse({'error': 'POST required'}, status = 405)
    try:
        basemap_geojson = json.loads(request.POST.get('basemapdata', '{}'))
        sketchmap_geojson = json.loads(request.POST.get('sketchmapdata', '{}'))
        result = compute_LandmarksBDR(basemap_geojson, sketchmap_geojson)
        return JsonResponse(result)
    except Exception as e:
        return JsonResponse({'error': str(e)}, status = 500)
    

@csrf_exempt
def calculateJunctionsBDR(request):
    """ 
    This is the function that Django will call when the frontend 
    sends a POST request to /bdr/calculateLandmarksBDR/ 
    It reads the two geoJSON payloads and then passes them to 
    compute_bdr, and then sends then back as JSON.

    """
    if request.method != 'POST':
        return JsonResponse({'error': 'POST required'}, status = 405)
    try:
        basemap_geojson = json.loads(request.POST.get('basemapdata', '{}'))
        sketchmap_geojson = json.loads(request.POST.get('sketchmapdata', '{}'))
        result = compute_JunctionsBDR(basemap_geojson, sketchmap_geojson)
        return JsonResponse(result)
    except Exception as e:
        return JsonResponse({'error': str(e)}, status = 500)
