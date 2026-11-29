"""
Spyder Editor

This is a temporary script file.

Captures the TOPOLOGICAL RELATIONS between 
    (
        LINE-POLYGON

    )features 

@s_jan

"""

from qualifier.utils_i4l import pattern
from shapely.geometry import *
from shapely import geometry, ops
from shapely.ops import nearest_points
from shapely.geometry import LineString

from qualifier.utils_i4l import left_or_right


def vertex_distances(polygon, line):

    distances = []

    # Exterior ring
    for x, y in polygon.exterior.coords:
        pt = Point(x, y)
        d = pt.distance(line)
        distances.append(d)

    # Interior rings (holes)
    for ring in polygon.interiors:
        for x, y in ring.coords:
            pt = Point(x, y)
            d = pt.distance(line)
            distances.append(d)

    return distances







def topological_relation_line_polygon(line, polygon, tol=1e-3):
    # Only what the decision below uses is computed, and only when it is
    # reached (it runs for every street-building pair). Removed as unused:
    # the line's buffer, nearest_points, vertex_distances and line.relate.
    # Results are unchanged.
    disjoint = line.relate_pattern(polygon, "FF*FF****")
    interiors_meet = line.relate_pattern(polygon, "T*T******")
    distance = line.distance(polygon)

    # 1. Touch: within tolerance, or reaching in without crossing to the
    # other side (left_or_right is only needed in that second case)
    if (disjoint and distance <= tol) or (
            interiors_meet and left_or_right(line, polygon.exterior) != 'crosses'):
        return "touch"
    # Meeting the polygon only on its outline (e.g. a building corner lying
    # exactly on the street) is a touch too; it used to fall through to
    # "unknown", so the same contact read "touch" on a map whose coordinates
    # had been rounded (distance <= tol) and "unknown" on an exact one.
    if not disjoint and not interiors_meet:
        return "touch"

    # 4. In (line fully inside polygon with tolerance). A line farther than
    # tol from the polygon cannot lie inside its tol-buffer, so the buffer
    # is only built when it can matter.
    if distance <= tol and line.within(polygon.buffer(tol)):
        return "in"

        # 2. Cross (true interior crossing)
    if interiors_meet:
        return "cross"

    if disjoint:
        return "disjoint"

    return "unknown"




def qualify_DE9IM_linepolygon(data):

    qualify_DE9IM_linepolygon.relation_set = 'DE9IM'
    qualify_DE9IM_linepolygon.arity = 2

    results = []

    for i in range(len(data) - 1):
        for sec in data[i + 1:]:

            g1 = data[i]['geometry']
            g2 = sec['geometry']

            if (
                (g1.geom_type == 'Polygon' and g2.geom_type == 'LineString')
                or
                (g1.geom_type == 'LineString' and g2.geom_type == 'Polygon')
            ):

                id1 = data[i]['attributes']['id']
                id2 = sec['attributes']['id']



                if g1.geom_type == "Polygon":
                    polygon, line = g1, g2
                else:
                    polygon, line = g2, g1

                relation = topological_relation_line_polygon(line, polygon)

                results.append({
                    'obj 1': id1,
                    'obj 2': id2,
                    'relation': relation
                })

    return 'DE9IM : line_polygon', 2, {}, results



