"""Route-related settings and helpers shared by Linear Ordering and Left/Right.

Landmark selection is the UNION of what is near the route in either map:
a landmark takes part in Linear Ordering if it lies within the buffer of
the route in the base map OR in the sketch map (for Left/Right: a
(segment, landmark) pair whose landmark lies within the buffer of that
segment in either map). Both maps are then related on that same set, so
a landmark drawn next to the route in the sketch though it is away from it
in the base map is compared too (and usually shows up as an ordering or
side error), and vice versa.

Buffers: ROUTE_LANDMARK_BUFFER map units on the base map; on the sketch
map the same buffer scaled by sketch route length / base route length, so
a sketch drawn at another scale selects the same neighbourhood (route
length measured junction to junction, see route_length).

Only landmarks aligned to the base map (same id in both maps) can be
selected; missing or extra landmarks are a matter for completeness.

Flow (accuracy/microservice/views.py):
  1. base map, no context        -> base selection (buffer)
  2. sketch map, base selection  -> union (base selection + sketch buffer)
  3. base map again on the union, only if the sketch added something
"""
import os

from shapely.geometry import Point

# Distance from the route, in map units of the base map (the editor space is
# about 850 x 600). Override per deployment with the environment variable.
ROUTE_LANDMARK_BUFFER = float(os.environ.get("ROUTE_LANDMARK_BUFFER", "40"))


def sketch_buffer(sketch_route_length, base_route_length):
    """The buffer on the sketch map, scaled to the sketch's route length."""
    if base_route_length and sketch_route_length:
        return ROUTE_LANDMARK_BUFFER * float(sketch_route_length) / float(base_route_length)
    return ROUTE_LANDMARK_BUFFER


def polygon_ids(data):
    return [d["attributes"]["id"] for d in data if d["geometry"].geom_type == "Polygon"]


def route_length(segments):
    """Scale of the route for the sketch buffer: the straight distance from
    start to end junction of every route segment, summed. A detour or a
    wiggly line drawn between the same junctions does not change it; only
    drawing the route at another size does."""
    total = 0.0
    for _, g in segments:
        cs = _coords(g)
        if len(cs) > 1:
            total += Point(cs[0]).distance(Point(cs[-1]))
    return total


def route_order(attributes):
    """Position of a route piece in the route: RouteSeqOrder on the base map,
    SketchRouteSeqOrder on a sketch map (the sketch copies it from the base
    through the alignment)."""
    for key in ("RouteSeqOrder", "SketchRouteSeqOrder"):
        v = attributes.get(key)
        if v is not None:
            try:
                return float(v)
            except (TypeError, ValueError):
                pass
    return None


def route_segments(data):
    """Route pieces (isRoute == 'Yes') in route order: list of (id, geometry).
    The validation service draws every piece in the direction of travel, so
    each piece's geometry runs from its start junction to its end junction."""
    segs = []
    for d in data:
        g, a = d["geometry"], d["attributes"]
        if g.geom_type in ("LineString", "MultiLineString") and a.get("isRoute") == "Yes":
            o = route_order(a)
            segs.append((o is None, o if o is not None else 0.0, str(a.get("id")), a.get("id"), g))
    segs.sort(key=lambda s: s[:3])
    return [(s[3], s[4]) for s in segs]


class RouteTimeline:
    """The route as a time line (Jan et al. 2014): the segments chained in
    route order, each a closed interval [offset, offset + length]. The
    geometry is NOT merged; a point is placed on the time line through the
    nearest route segment."""

    def __init__(self, segments):
        self.segments = segments            # [(id, geometry)]
        self.intervals = {}                 # id -> (start, end)
        offset = 0.0
        self.offsets = []
        for sid, g in segments:
            self.offsets.append(offset)
            self.intervals[sid] = (offset, offset + g.length)
            offset += g.length
        self.length = offset

    def position(self, x, y):
        """Time-line position of a point: perpendicular projection onto the
        nearest route segment. Past the first / last junction of the route
        the position continues beyond 0 / route length (a landmark may start
        before or end after the route); elsewhere it is the projection on
        that segment."""
        p = Point(x, y)
        best = None
        for i, (sid, g) in enumerate(self.segments):
            d = g.distance(p)
            if best is None or d < best[0] - 1e-9:
                best = (d, i)
        i = best[1]
        g = self.segments[i][1]
        t = g.project(p)
        coords = _coords(g)
        if i == 0 and t <= 1e-9 and len(coords) > 1:
            t = min(0.0, _along(coords[0], coords[1], x, y))
        elif i == len(self.segments) - 1 and t >= g.length - 1e-9 and len(coords) > 1:
            t = g.length + max(0.0, _along(coords[-1], _beyond(coords[-2], coords[-1]), x, y))
        return self.offsets[i] + t

    def interval_of(self, polygon):
        """[min, max] time-line positions of a polygon's outline vertices."""
        pos = [self.position(x, y) for x, y in polygon.exterior.coords]
        return (min(pos), max(pos))


def _coords(g):
    if g.geom_type == "LineString":
        return list(g.coords)
    out = []
    for part in g.geoms:
        out.extend(part.coords)
    return out


def _along(a, b, x, y):
    """Signed distance of (x, y) along the direction a -> b, measured from a."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    n = (dx * dx + dy * dy) ** 0.5
    if n == 0:
        return 0.0
    return ((x - a[0]) * dx + (y - a[1]) * dy) / n


def _beyond(a, b):
    """A point past b on the line a -> b (direction of the last edge)."""
    return (2 * b[0] - a[0], 2 * b[1] - a[1])
