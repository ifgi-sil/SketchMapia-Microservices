import os
from django.shortcuts import render
from django.http import HttpResponse
import json
from shapely import ops, union_all,reverse
from shapely.geometry import Point, box, LineString, MultiLineString
from shapely.ops import snap, unary_union, linemerge
import numbers
import numpy as np
import geopandas as gpd
import pandas as pd
import networkx as nx
from collections import defaultdict
import copy




def get_max_route_order(gdf, idxs, prop="sketchrouteorder"):

    max_val = None

    for idx in idxs:
        val = gdf.at[idx, prop] if prop in gdf.columns else None

        if val is None:
            continue

        try:
            val = int(val)
        except:
            continue

        if max_val is None or val > max_val:
            max_val = val

    return max_val


def merge_lines_ordered(geoms):
    """Merge a set of LineStrings into one geometry.

    Uses shapely.ops.linemerge which walks the endpoint graph properly and
    only chains segments that actually touch. When the input is a single
    chain, the result is a LineString; when the input contains branches or
    disconnected pieces, the result is a MultiLineString -- every piece is
    preserved, nothing is dropped.

    The previous implementation iterated in id order and, when the next
    segment did not touch the previous end, attached it to the nearest
    endpoint anyway -- producing a straight-line jump across the map.
    """
    if not geoms:
        return None
    if len(geoms) == 1:
        return LineString(geoms[0].coords)
    merged = linemerge(list(geoms))
    return merged

def merge_simple_intersections(linegdf):

    nodes = []
    for line in linegdf.geometry:
        nodes.append(Point(line.coords[0]))
        nodes.append(Point(line.coords[-1]))

    nodes_gs = gpd.GeoSeries(nodes)
    unique_nodes = nodes_gs.drop_duplicates()


    streetsegments_geoseries = linegdf.geometry


    # Build spatial index for lines
    sindex = streetsegments_geoseries.sindex

    records = []
    for i, n in enumerate(unique_nodes):
        # Candidate line indices that might intersect
        possible_idxs = list(sindex.intersection(n.bounds))
        if not possible_idxs:
            records.append({
                "geometry": n,
                "n_intersections": 0,
                "line_ids": []
            })
            continue

        # Filter actual intersections
        intersects_mask = streetsegments_geoseries.iloc[possible_idxs].intersects(n)
        intersecting_ids = list(linegdf.iloc[possible_idxs][intersects_mask]["id"])

        records.append({
            "geometry": n,
            "n_intersections": len(intersecting_ids),
            "line_ids": intersecting_ids
        })

    # Return GeoDataFrame
    pointsandlines =  gpd.GeoDataFrame(records)


    filteredsegments = pointsandlines[pointsandlines["n_intersections"] == 2]


    # --- STEP 2: Build connectivity graph
    G = nx.Graph()
    for line_ids in filteredsegments["line_ids"]:
        if len(line_ids) == 2:
            G.add_edge(line_ids[0], line_ids[1])

    # --- STEP 3: Find connected components (chains)
    merged_records = []
    merged_ids = set()
    id_mapping = {}
    merged_audit = []

    for component in nx.connected_components(G):
        component_ids = list(component)
        linestobemerged = linegdf[linegdf["id"].isin(component_ids)].copy()

        print("CONNECTED COMPONENT:", component_ids)

        merged_line = merge_lines_ordered(list(linestobemerged.geometry))
        representative_row = linestobemerged.iloc[0].copy()
        new_id = representative_row["id"]

        representative_row["geometry"] = merged_line
        representative_row["merged_from"] = component_ids

        merged_records.append(representative_row)
        merged_ids.update(component_ids)

        # map old ids → new id
        for old_id in component_ids:
            id_mapping[old_id] = new_id

        print("CURRENT ID MAPPING =", id_mapping)

        merged_audit.append({
            "new_id": new_id,
            "merged_from": component_ids
        })

    # --- STEP 4: Combine back
    merged_gdf = gpd.GeoDataFrame(merged_records)
    cleaned_gdf = linegdf[~linegdf["id"].isin(merged_ids)].copy()
    cleaned_gdf = pd.concat([cleaned_gdf, merged_gdf], ignore_index=True)

    gj = json.loads(cleaned_gdf.to_json())

    # Remove feature-level "id"
    for feature in gj["features"]:
        feature.pop("id", None)  # remove the "id" key if it exists
    geojson_str = json.dumps(gj)



    return geojson_str, id_mapping, merged_audit




def snap_line_endpoints(lines_gdf, bounds=[[0,0],[600,850]]):

    # store before geometries as WKT (simple, fast)
    before_wkt = {row["id"]: row.geometry.wkt for _, row in lines_gdf.iterrows()}

    # Extract endpoints
    endpoints = [Point(line.coords[0]) for line in lines_gdf.geometry] + \
                [Point(line.coords[-1]) for line in lines_gdf.geometry]
    endpoints_gs = gpd.GeoSeries(endpoints)

    bounds = [[0, 0], [600, 850]]  # xmin, ymin, xmax, ymax in coordinate units
    # Compute tolerance from bounds in same units as coordinates
    xmin, ymin = bounds[0]
    xmax, ymax = bounds[1]
    width = xmax - xmin
    height = ymax - ymin
    tolerance = 0.01 * min(width, height)  # 1% of smaller dimension


    # Snap endpoints
    endpoints_union = unary_union(endpoints_gs)
    snapped_lines = lines_gdf.copy()
    snapped_lines["geometry"] = snapped_lines.geometry.apply(
        lambda g: snap(g, endpoints_union, tolerance)
    )

    # detect real changes
    changed_ids = []
    for _, row in snapped_lines.iterrows():
        _id = row["id"]
        if row.geometry.wkt != before_wkt[_id]:
            changed_ids.append(_id)


    return snapped_lines,changed_ids

def find_snapped_groups(original_lines_gdf, snapped_lines_gdf, id_col="id"):
    # Step 1: before intersections
    before_pairs = endpoint_intersection_pairs(original_lines_gdf, id_col=id_col)

    # Step 2: after intersections
    after_pairs = endpoint_intersection_pairs(snapped_lines_gdf, id_col=id_col)

    # Step 3: pairs that are new (were not intersecting before)
    new_pairs = after_pairs - before_pairs



    return new_pairs


# small helpers
def _to_native_id(x):
    # convert numpy/pandas ints to native int when possible, else str
    try:
        return int(x)
    except Exception:
        return str(x)

def _id_sort_key(x):
    # sort numeric ids numerically, strings lexicographically
    if isinstance(x, int):
        return (0, x)
    try:
        xi = int(x)
        return (0, xi)
    except Exception:
        return (1, str(x))


def endpoint_intersection_pairs(lines_gdf, id_col="id"):
    rows = []

    for _, row in lines_gdf.iterrows():
        geom = row.geometry
        if geom is None or geom.geom_type != "LineString":
            continue

        sid = row[id_col]
        coords = list(geom.coords)
        for (x, y) in coords:
            rows.append({"id": sid, "x": x, "y": y})

    if not rows:
        return set()

    df_ep = pd.DataFrame(rows)

    # group by coordinate, collect ids that meet at that coordinate
    grouped = df_ep.groupby(["x", "y"])["id"].apply(list)

    pairs = set()
    for seg_ids in grouped:
        if len(seg_ids) < 2:
            continue
        seg_ids = [_to_native_id(s) for s in seg_ids]
        for i in range(len(seg_ids)):
            for j in range(i + 1, len(seg_ids)):
                a, b = seg_ids[i], seg_ids[j]
                if a == b:
                    continue
                pairs.add(frozenset((a, b)))

    return pairs

def combine_by_alignment(alignment):
    groups = []

    for key, value in alignment.items():
        if key == "checkAlignnum":
            continue

        base = set(value["BaseAlign"]["0"])
        sketch = set(sum(value["SketchAlign"].values(), []))

        merged = False

        for g in groups:
            if base & g["base"] or sketch & g["sketch"]:
                g["base"].update(base)
                g["sketch"].update(sketch)
                merged = True
                break

        if not merged:
            groups.append({
                "base": set(base),
                "sketch": set(sketch),
                "genType": value.get("genType"),
                "degreeOfGeneralization": value.get("degreeOfGeneralization")
            })

    merged = {}

    for i, g in enumerate(groups, start=1):
        merged[str(i)] = {
            "BaseAlign": {"0": list(g["base"])},
            "SketchAlign": {"0": list(g["sketch"])},
            "genType": g["genType"],
            "degreeOfGeneralization": g["degreeOfGeneralization"]
        }

    merged["checkAlignnum"] = len(groups)
    return merged

def remap_alignment_ids(alignment, id_mapping):
    """
    Update alignment dictionary to reflect new IDs from merging.
    """
    new_alignment = {}

    for key, value in alignment.items():
        if key == "checkAlignnum":
            continue

        new_val = copy.deepcopy(value)

        # ---- BaseAlign remap ----
        new_basealign = {}
        for k, v in value["BaseAlign"].items():
            new_ids = [id_mapping.get(old_id, old_id) for old_id in v]
            new_basealign[k] = list(set(new_ids))

        new_val["BaseAlign"] = new_basealign

        # ---- SketchAlign remap ----
        new_sketchalign = {}
        for k, v in value["SketchAlign"].items():
            new_ids = [id_mapping.get(old_id, old_id) for old_id in v]
            new_sketchalign[k] = list(set(new_ids))

        new_val["SketchAlign"] = new_sketchalign

        new_alignment[key] = new_val

    new_alignment["checkAlignnum"] = len(new_alignment)

    return new_alignment



def validateRoute(line_gdf, route_ids, id_col="id", inplace=False):
    if not route_ids or len(route_ids) < 2:
        return line_gdf if inplace else line_gdf.copy()

    gdf = line_gdf if inplace else line_gdf.copy()
    id_to_idx = {val: idx for idx, val in gdf[id_col].items()}

    def _geom_endpoints(geom):
        """Return (first_coord, last_coord) for either a LineString or a
        MultiLineString. MultiLineString arises when merge_lines_ordered
        collapsed a merge group whose segments do not chain into a single
        line (branches or disconnected bits). We treat the LONGEST sub-line
        as the "through" piece and use its endpoints for route orientation;
        the shorter branches remain in the geometry for GeoJSON output but
        don't drive the route reorder/reverse logic.
        """
        if isinstance(geom, MultiLineString):
            longest = max(geom.geoms, key=lambda ls: ls.length)
            coords = list(longest.coords)
        else:
            coords = list(geom.coords)
        return tuple(coords[0]), tuple(coords[-1])

    # normalize
    if not isinstance(route_ids[0], list):
        route_steps = [[rid] for rid in route_ids]
    else:
        route_steps = [list(step) for step in route_ids]

    def sort_group_spatially(group_ids, entry_point):
        remaining = list(group_ids)
        ordered = []
        current_point = entry_point

        while remaining:
            best_id   = None
            best_idx  = None
            best_dist = float("inf")
            best_flip = False

            for rid in remaining:
                idx = id_to_idx.get(rid)
                if idx is None:
                    continue
                geom  = gdf.at[idx, "geometry"]
                start, end = _geom_endpoints(geom)

                d_start = (start[0]-current_point[0])**2 + (start[1]-current_point[1])**2
                d_end   = (end[0]-current_point[0])**2   + (end[1]-current_point[1])**2

                if d_start < best_dist:
                    best_dist = d_start
                    best_id   = rid
                    best_idx  = idx
                    best_flip = False

                if d_end < best_dist:
                    best_dist = d_end
                    best_id   = rid
                    best_idx  = idx
                    best_flip = True

            if best_flip:
                gdf.at[best_idx, "geometry"] = reverse(gdf.at[best_idx, "geometry"])

            ordered.append(best_id)
            remaining.remove(best_id)
            _, current_point = _geom_endpoints(gdf.at[best_idx, "geometry"])

        return ordered, current_point

    # Step 1: Orient first group using second group as reference
    # Find entry point for first group — work backwards from second group
    first_group  = route_steps[0]
    second_group = route_steps[1]

    s_idx = id_to_idx.get(second_group[0])
    if s_idx is not None:
        s_geom = gdf.at[s_idx, "geometry"]
        # entry to first group is whichever end of second group's first segment
        # is NOT the connection point — use start of second group as the
        # "far end" to orient first group towards it
        entry_for_first, _ = _geom_endpoints(s_geom)
    else:
        f_idx = id_to_idx.get(first_group[0])
        entry_for_first, _ = _geom_endpoints(gdf.at[f_idx, "geometry"])

    # sort first group spatially, ending closest to second group
    # we want the EXIT of first group to be close to second group entry
    # so we find entry_point as the opposite end — use the far end of second group
    s_geom      = gdf.at[s_idx, "geometry"]
    s_start, s_end = _geom_endpoints(s_geom)

    f_idx0      = id_to_idx.get(first_group[0])
    f_geom0     = gdf.at[f_idx0, "geometry"]
    f_start, f_end = _geom_endpoints(f_geom0)

    # pick whichever end of first segment is farther from second group
    d_fs = min((f_start[0]-s_start[0])**2+(f_start[1]-s_start[1])**2,
               (f_start[0]-s_end[0])**2  +(f_start[1]-s_end[1])**2)
    d_fe = min((f_end[0]-s_start[0])**2  +(f_end[1]-s_start[1])**2,
               (f_end[0]-s_end[0])**2    +(f_end[1]-s_end[1])**2)

    # entry_point for sorting = the far end (we want to walk TOWARDS second group)
    far_entry = f_start if d_fs > d_fe else f_end

    ordered_first, exit_point = sort_group_spatially(first_group, far_entry)
    route_steps[0] = ordered_first

    # Step 2: Chain remaining groups
    current_exit = exit_point

    for step_i in range(1, len(route_steps)):
        ordered, current_exit = sort_group_spatially(route_steps[step_i], current_exit)
        route_steps[step_i] = ordered

    return gdf

def orient_streets_to_base(sketch_line_features, base_fc, alignment, tol=1.0):
    """Reverse aligned sketch streets drawn in the opposite direction to
    their base street, so that direction-dependent measures (OPRA uses each
    street's start-to-end chord) compare geometry rather than the order in
    which the sketcher drew the line.

    Direction is matched through topology, not angles, so rotated or
    upside-down sketches work. For each sketch street aligned to one or more
    base streets (a group, e.g. one sketch line for a base street split at
    every junction):
      * the base group is joined into one chain; its direction is the one
        most of its pieces (by length) are drawn in;
      * every other street meeting the chain / the sketch line is located by
        its relative position along it (0 = start, 1 = end); sketch
        neighbours are translated to base streets through the alignment;
      * for the neighbours found on both sides, keeping the sketch line as
        drawn should put each at about the same position as in the base;
        if the positions match better reversed, the line is reversed.
    This uses crossings and T-junctions along the street, not only its end
    points, so a street with two dead ends is still oriented by the streets
    that cross it.

    Skipped (left as drawn): route pieces (validateRoute orients them from
    the route order), one base street split over several sketch lines,
    MultiLineStrings, and base groups that do not join into one chain.

    Modifies the features in place. Returns (flipped, undecided) lists of
    sketch sids; undecided = shares neighbours with its base street, but
    their positions do not tell which way round it goes.
    """
    from shapely.geometry import shape
    from shapely.ops import nearest_points

    base_lines = {}
    for f in (base_fc or {}).get("features", []):
        if f.get("geometry", {}).get("type") == "LineString":
            base_lines[str(f["properties"].get("id"))] = shape(f["geometry"])

    groups = []
    for k, v in (alignment or {}).items():
        if k == "checkAlignnum":
            continue
        b = {str(x) for x in v.get("BaseAlign", {}).get("0", [])}
        s = {str(x) for x in sum(v.get("SketchAlign", {}).values(), [])}
        groups.append((b, s))
    sid_to_base = defaultdict(set)
    for b, s in groups:
        for sid in s:
            sid_to_base[sid] |= b

    sketch_lines = {}
    for f in sketch_line_features:
        if f.get("geometry", {}).get("type") == "LineString":
            sketch_lines[str(f["properties"].get("sid"))] = shape(f["geometry"])

    def base_chain(bids):
        """The base group as one LineString in the base's drawing direction."""
        pieces = [base_lines[b] for b in bids if b in base_lines]
        if not pieces:
            return None
        chain = pieces[0] if len(pieces) == 1 else linemerge(pieces)
        if chain.geom_type != "LineString":
            return None
        # linemerge may reverse pieces; follow the majority (by length)
        agree = 0.0
        for p in pieces:
            forward = chain.project(Point(p.coords[0])) <= chain.project(Point(p.coords[-1]))
            agree += p.length if forward else -p.length
        return chain if agree >= 0 else reverse(chain)

    def positions(line, lines, exclude):
        """{street key: relative position (0..1) along `line` where it meets}"""
        out = {}
        for k, g in lines.items():
            if k in exclude or g.distance(line) > tol:
                continue
            pt = nearest_points(line, g)[0]
            out[k] = line.project(pt, normalized=True)
        return out

    flipped, undecided = [], []
    for f in sketch_line_features:
        props = f["properties"]
        sid = str(props.get("sid"))
        if props.get("isRoute") == "Yes" or f["geometry"]["type"] != "LineString":
            continue
        bids = sid_to_base.get(sid, set())
        if not bids:
            continue
        # skip when part of this base street is drawn by another sketch line
        if any((b & bids) and len(s) > 1 for b, s in groups):
            continue
        chain, sl = base_chain(bids), sketch_lines.get(sid)
        if chain is None or sl is None:
            continue

        base_pos = positions(chain, base_lines, bids)
        sketch_pos = {}
        for nsid, t in positions(sl, sketch_lines, {sid}).items():
            for nb in sid_to_base.get(nsid, set()) - bids:
                sketch_pos[nb] = t
        common = set(base_pos) & set(sketch_pos)
        if not common:
            continue

        keep = sum(abs(base_pos[k] - sketch_pos[k]) for k in common)
        flip = sum(abs(base_pos[k] - (1.0 - sketch_pos[k])) for k in common)
        margin = 0.1 * len(common)
        if flip + margin < keep:
            f["geometry"]["coordinates"] = f["geometry"]["coordinates"][::-1]
            flipped.append(sid)
        elif abs(flip - keep) <= margin:
            undecided.append(sid)
    return flipped, undecided


def to_builtin_types(obj):
    """
    Recursively convert numpy / pandas types to native Python types
    Useful just before json.dumps
    """
    # primitives
    if isinstance(obj, (str, bool, type(None))):
        return obj
    if isinstance(obj, numbers.Integral) and not isinstance(obj, bool):
        return int(obj)
    if isinstance(obj, numbers.Real):
        return float(obj)
    # numpy scalar types
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (np.floating,)):
        return float(obj)
    # mapping
    if isinstance(obj, dict):
        return { to_builtin_types(k): to_builtin_types(v) for k, v in obj.items() }
    # list/tuple
    if isinstance(obj, (list, tuple, set)):
        return [to_builtin_types(i) for i in obj]
    # fallback to string
    return str(obj)



def apply_approved_snaps(line_gdf, snap_groups, id_col="id", inplace=False):


    gdf = line_gdf if inplace else line_gdf.copy()

    # id -> row index
    id_to_idx = {row_id: idx for idx, row_id in gdf[id_col].items()}
    snap_groups = snap_groups or []
    for group in snap_groups:
        if not group or len(group) < 2:
            continue

        # anchor is the first id in the group
        anchor_id = group[0]
        anchor_idx = id_to_idx.get(anchor_id)
        if anchor_idx is None:
            continue

        anchor_geom = gdf.at[anchor_idx, "geometry"]
        anchor_coords = list(anchor_geom.coords)
        anchor_endpoints = [anchor_coords[0], anchor_coords[-1]]  # (x,y) tuples

        # snap all other lines in the group to the anchor endpoints
        for sid in group[1:]:
            idx = id_to_idx.get(sid)
            if idx is None:
                continue

            geom = gdf.at[idx, "geometry"]
            coords = list(geom.coords)
            if len(coords) < 2:
                continue

            # endpoints of this line
            ep = [coords[0], coords[-1]]

            # find which endpoint (start or end) is closest to which anchor endpoint
            min_dist2 = float("inf")
            best_anchor = None
            best_ep_idx = None

            for a in anchor_endpoints:
                for j, e in enumerate(ep):
                    dx = a[0] - e[0]
                    dy = a[1] - e[1]
                    d2 = dx*dx + dy*dy  # squared distance
                    if d2 < min_dist2:
                        min_dist2 = d2
                        best_anchor = a
                        best_ep_idx = j

            # move that endpoint to the chosen anchor coord
            if best_ep_idx == 0:
                coords[0] = best_anchor
            else:
                coords[-1] = best_anchor

            gdf.at[idx, "geometry"] = LineString(coords)

    return gdf

from shapely.ops import linemerge

def apply_approved_merges(line_gdf, merge_groups, id_col="id", inplace=False,
                          mapping_out=None):
    """Merge each approved group into one line. If mapping_out is a dict,
    it is filled with {merged id: id of the line that was kept} for every
    member of every group actually merged -- the ids the route and the
    alignment must be rewritten to."""

    gdf = line_gdf if inplace else line_gdf.copy()

    # id -> row index
    id_to_idx = {row_id: idx for idx, row_id in gdf[id_col].items()}

    rows_to_drop = []
    for group in merge_groups:
        if not group or len(group) < 2:
            continue

        # collect valid indices for this group
        idxs = []
        for sid in group:
            idx = id_to_idx.get(sid)
            if idx is not None:
                idxs.append(idx)

        if len(idxs) < 2:
            continue

        # geometries to merge
        geoms = list(gdf.loc[idxs, "geometry"])
        merged_geom = merge_lines_ordered(geoms)

        # representative = first id in group
        rep_id = group[0]
        rep_idx = id_to_idx.get(rep_id)

        # get max sketchrouteorder
        max_order = get_max_route_order(gdf, idxs, "sketchrouteorder")

        if rep_idx is None:
            # fallback: first index in idxs
            rep_idx = idxs[0]
            rep_id = gdf.at[rep_idx, id_col]

        # assign merged geometry to representative row
        gdf.at[rep_idx, "geometry"] = merged_geom
        if max_order is not None:
            gdf.at[rep_idx, "SketchRouteSeqOrder"] = max_order

        # mark other rows for deletion
        for idx in idxs:
            if idx != rep_idx:
                rows_to_drop.append(idx)
            if mapping_out is not None:
                mapping_out[gdf.at[idx, id_col]] = rep_id

    if rows_to_drop:
        gdf = gdf.drop(index=rows_to_drop).reset_index(drop=True)

    return gdf

def convert_mapping_to_sketch_ids(id_mapping):
    sketch_mapping = {}
    for k, v in id_mapping.items():
        sketch_mapping[f"S{k}"] = f"S{v}"
    return sketch_mapping


def validate(request):
    type= request.POST.get('type')
    action = request.POST.get('action', 'preview')  # 'preview' or 'apply'

    if type == "metric":
        metricmapdata = request.POST.get('metricdata')
        routearray_raw = request.POST.get('route')  # string like "[1,2,3]"
        route_ids = json.loads(routearray_raw) if routearray_raw else []


        metricMap = json.loads(metricmapdata)


        features = metricMap.get("features", [])

        line_features = []
        polygon_features = []
        point_features = []

        for f in features:
            gtype = f["geometry"]["type"]
            if gtype == "LineString":
                line_features.append(f)
            elif gtype in ("Polygon", "MultiPolygon"):
                polygon_features.append(f)
            elif gtype in ("Point", "MultiPoint"):
                point_features.append(f)

        # Convert lines to GeoDataFrame. When the user has drawn no streets
        # at all (polygons / landmarks only), skip the snap / merge pipeline
        # entirely -- it needs an 'id' column on the frame and would crash
        # on an empty FeatureCollection otherwise.
        if line_features:
            line_gdf = gpd.GeoDataFrame.from_features(line_features)
            snapped_lines, snapped_ids = snap_line_endpoints(line_gdf)
            grouped_snaps = find_snapped_groups(line_gdf, snapped_lines)
            merged_lines_json, id_mapping, merged_audit = merge_simple_intersections(snapped_lines)
            snap_id_pairs = [sorted(list(g)) for g in grouped_snaps]
        else:
            line_gdf = None
            id_mapping = {}
            merged_audit = []
            snap_id_pairs = []

        audit = {
            "snap": snap_id_pairs,
            "merge": merged_audit
        }


        if action == 'preview':
            # Return proposed edits and audit to UI — do NOT commit changes
            return HttpResponse(json.dumps({
                "audit": to_builtin_types(audit)
            }), content_type="application/json")

        if action == 'apply':
            approved_snap_pairs = request.POST.get('snap')
            approved_merge_pairs = request.POST.get('merge')
            approved_snap_json = json.loads(approved_snap_pairs) if approved_snap_pairs else []
            approved_merge_json = json.loads(approved_merge_pairs) if approved_merge_pairs else []

            if line_gdf is not None:
                snapped_lines = apply_approved_snaps(line_gdf, approved_snap_json, id_col="id", inplace=False)
                approved_merge_json = approved_merge_json or []
                merge_groups = [m["merged_from"] for m in approved_merge_json]
                applied_mapping = {}
                merged_lines = apply_approved_merges(snapped_lines, merge_groups, id_col="id",
                                                     inplace=False, mapping_out=applied_mapping)

                # Remap route ids through the APPROVED merges. apply_approved_merges
                # keeps group[0] as representative and drops the rest, so any route
                # entry pointing at a merged-away id must be rewritten to the rep.
                # Without this, validateRoute does gdf.at[None, "geometry"] and
                # crashes with KeyError: None.
                if applied_mapping and route_ids:
                    remapped = [applied_mapping.get(rid, rid) for rid in route_ids]
                    seen = set()
                    route_ids = [x for x in remapped if not (x in seen or seen.add(x))]

                routecorrected = validateRoute(merged_lines, route_ids, id_col="id", inplace=False)
                edited_lines_geojson = json.loads(routecorrected.to_json())
                edited_line_features = edited_lines_geojson["features"]
            else:
                edited_line_features = []


            # 3) combine back with polygons
            final_geojson = {
                "type": "FeatureCollection",
                "features": edited_line_features + polygon_features + point_features
            }




            return HttpResponse(json.dumps({
                "modifiedStreets": final_geojson
            }), content_type="application/json")


    if type == "sketch":
        sketchmapdata = request.POST.get('sketchdata')
        alignmentdata = request.POST.get('alignment')
        routearray_raw = request.POST.get('route')  # string like "[1,2,3]"
        route_ids = json.loads(routearray_raw) if routearray_raw else []


        sketchMap = json.loads(sketchmapdata)
        alignment = json.loads(alignmentdata)

        # assume metricMap is GeoJSON: {"type": "FeatureCollection", "features": [...]}
        features = sketchMap.get("features", [])

        line_features = []
        polygon_features = []
        point_features = []

        for f in features:
            gtype = f["geometry"]["type"]
            if gtype == "LineString":
                line_features.append(f)
            elif gtype in ("Polygon", "MultiPolygon"):
                polygon_features.append(f)
            elif gtype in ("Point", "MultiPoint"):
                point_features.append(f)

        # Convert lines to GeoDataFrame. Polygons-only sketchmaps (no streets)
        # bypass the snap / merge pipeline, same guard as the metric branch.
        if line_features:
            line_gdf = gpd.GeoDataFrame.from_features(line_features)
            snapped_lines, snapped_ids = snap_line_endpoints(line_gdf)
            grouped_snaps = find_snapped_groups(line_gdf, snapped_lines)
            merged_lines_json, id_mapping, merged_audit = merge_simple_intersections(snapped_lines)
            snap_id_pairs = [sorted(list(g)) for g in grouped_snaps]
        else:
            line_gdf = None
            id_mapping = {}
            merged_audit = []
            snap_id_pairs = []


        audit = {
            "snap": snap_id_pairs,
            "merge": merged_audit
        }

        if action == 'preview':
            # Return proposed edits and audit to UI — do NOT commit changes
            return HttpResponse(json.dumps({
                "audit": to_builtin_types(audit)
            }), content_type="application/json")

        if action == 'apply':
            approved_snap_pairs = request.POST.get('snap')
            approved_merge_pairs = request.POST.get('merge')
            approved_snap_json = json.loads(approved_snap_pairs) if approved_snap_pairs else []
            approved_merge_json = json.loads(approved_merge_pairs) if approved_merge_pairs else []

            applied_mapping = {}   # stays empty when the sketch has no streets
            if line_gdf is not None:
                snapped_lines = apply_approved_snaps(line_gdf, approved_snap_json, id_col="id", inplace=False)
                approved_merge_json = approved_merge_json or []
                merge_groups = [m["merged_from"] for m in approved_merge_json]
                merged_lines = apply_approved_merges(snapped_lines, merge_groups, id_col="id",
                                                     inplace=False, mapping_out=applied_mapping)

                # Same route-remap guard as the metric branch: route ids that got
                # merged away must be rewritten to the surviving representative,
                # otherwise validateRoute hits KeyError: None.
                if applied_mapping and route_ids:
                    remapped = [applied_mapping.get(rid, rid) for rid in route_ids]
                    seen = set()
                    route_ids = [x for x in remapped if not (x in seen or seen.add(x))]

                routecorrected = validateRoute(merged_lines, route_ids, id_col="id", inplace=False)
                edited_lines_geojson = json.loads(routecorrected.to_json())
                edited_line_features = edited_lines_geojson["features"]
            else:
                edited_line_features = []

            # 3) combine back with polygons
            final_geojson = {
                "type": "FeatureCollection",
                "features": edited_line_features + polygon_features + point_features
            }

            # id_mapping is {} when no streets existed; convert_mapping_to_sketch_ids
            # and remap_alignment_ids become no-ops in that case.
            # Only the merges that were approved and applied, mapped to the
            # line actually kept. (id_mapping holds every PROPOSED merge,
            # with a representative that apply_approved_merges may not keep.)
            sketch_id_mapping = convert_mapping_to_sketch_ids(applied_mapping)

            print("================================")
            print("ORIGINAL ALIGNMENT")
            print(json.dumps(alignment, indent=2))

            print("SKETCH ID MAPPING")
            print(sketch_id_mapping)

            remapped_alignment = remap_alignment_ids(alignment, sketch_id_mapping)

            print("REMAPPED ALIGNMENT")
            print(json.dumps(remapped_alignment, indent=2))
            print("================================")

            print("BEFORE COMBINE")
            print(json.dumps(remapped_alignment, indent=2))

            corrected_alignment = combine_by_alignment(remapped_alignment)

            print("AFTER COMBINE")
            print(json.dumps(corrected_alignment, indent=2))

            # Draw aligned streets in the same direction as their base street
            # (the route is already oriented by validateRoute). Needs the base
            # map; older callers that don't send it skip this step.
            basedata_raw = request.POST.get('basedata')
            flipped, undecided = [], []
            if basedata_raw and edited_line_features:
                flipped, undecided = orient_streets_to_base(
                    edited_line_features, json.loads(basedata_raw), corrected_alignment)
            print("ORIENTATION flipped:", flipped, "undecided:", undecided)

            response_data = {
                "modifiedStreets": final_geojson,
                "updated_alignment": corrected_alignment,
                "orientation": {"flipped": flipped, "undecided": undecided}
            }



            return HttpResponse(
                json.dumps(to_builtin_types(response_data)),
                content_type="application/json"
            )











