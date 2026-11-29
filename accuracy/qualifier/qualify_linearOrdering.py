# -*- coding: utf-8 -*-
"""
Order of landmarks and street segments along the route
(Jan, Schwering, Schultz and Chipofya 2014, section 4.2.4).

The route is read as a time line: its segments are chained in route order,
each a closed interval from its start to its end junction (no geometric
merge). Every selected landmark becomes an interval on that line by
projecting its outline perpendicularly onto the route; it may start before
or end after the route.

Relations, as in the paper:
  * landmark - landmark   for every pair of selected landmarks
  * segment  - landmark   for every route segment and selected landmark
Segment - segment relations are left out: which segments meet is measured
by street connectivity, and their order is the route order, which the
sketch copies from the base map.

Each pair gets one of Allen's 13 interval relations ('allen', kept for
detail) and the paper's coarse relation ('relation', used for scoring):
  before  = <  m
  after   = >  mi
  overlap = =  o oi  d di  s si  f fi

Landmark selection: see qualifier/route_settings.py. The landmarks near
the route in the base map OR in the sketch map (union), related on both.
"""
from shapely.geometry import LineString, mapping
from shapely.ops import substring, unary_union

from qualifier.route_settings import (ROUTE_LANDMARK_BUFFER, RouteTimeline, polygon_ids,
                                      route_length, route_segments, sketch_buffer)

# Allen's 13 relations of interval A with respect to interval B.
COARSE = {
    "before": "before", "meets": "before",
    "after": "after", "met_by": "after",
    "equals": "overlap", "overlaps": "overlap", "overlapped_by": "overlap",
    "during": "overlap", "contains": "overlap",
    "starts": "overlap", "started_by": "overlap",
    "finishes": "overlap", "finished_by": "overlap",
}


def allen_relation(a, b, eps=0.0):
    """Allen's interval relation of a = (a1, a2) with respect to b = (b1, b2).
    End points closer than eps count as equal: two buildings sharing a wall
    'meet' on the route even when coordinate rounding (a transform, a
    re-projection) leaves them a hair apart or overlapping."""
    a1, a2 = min(a), max(a)
    b1, b2 = min(b), max(b)
    eq = lambda x, y: abs(x - y) <= eps
    if eq(a2, b1) and not (eq(a1, b1) or eq(a2, b2)):
        return "meets"
    if eq(a1, b2) and not (eq(a1, b1) or eq(a2, b2)):
        return "met_by"
    if a2 < b1:
        return "before"
    if a1 > b2:
        return "after"
    if eq(a1, b1) and eq(a2, b2):
        return "equals"
    if eq(a1, b1):
        return "starts" if a2 < b2 else "started_by"
    if eq(a2, b2):
        return "finishes" if a1 > b1 else "finished_by"
    if a1 > b1 and a2 < b2:
        return "during"
    if a1 < b1 and a2 > b2:
        return "contains"
    return "overlaps" if a1 < b1 else "overlapped_by"


# End points within this fraction of the route length count as equal.
EQUAL_TOLERANCE = 1e-5


def _relation(id1, id2, a, b, kind, eps=0.0):
    fine = allen_relation(a, b, eps)
    return {"obj 1": id1, "obj 2": id2, "relation": COARSE[fine], "allen": fine, "kind": kind}


def select_route_landmarks(data, segments, context):
    """Landmarks taking part, as (id, polygon), in data order, plus the ids
    this map selects by its own buffer and the buffer used.

    context keys (see route_settings.py):
      route_landmarks_fixed   use exactly these (base map, second pass)
      base_route_landmarks    sketch map: union of these and the sketch's
                              own selection (buffer scaled by base_route_length,
                              restricted to base_landmark_ids)
      (none)                  base map, first pass: own selection
    """
    context = context or {}
    polygons = [(d["attributes"]["id"], d["geometry"]) for d in data
                if d["geometry"].geom_type == "Polygon"]
    route = unary_union([g for _, g in segments])
    buffer = ROUTE_LANDMARK_BUFFER
    if "base_route_landmarks" in context:
        buffer = sketch_buffer(route_length(segments), context.get("base_route_length"))
    allowed = context.get("base_landmark_ids")
    allowed = None if allowed is None else {str(i) for i in allowed}
    own = [i for i, p in polygons if p.distance(route) <= buffer
           and (allowed is None or str(i) in allowed)]

    if "route_landmarks_fixed" in context:
        wanted = {str(i) for i in context["route_landmarks_fixed"]}
    elif "base_route_landmarks" in context:
        wanted = {str(i) for i in context["base_route_landmarks"]} | {str(i) for i in own}
    else:
        wanted = {str(i) for i in own}
    return [(i, p) for i, p in polygons if str(i) in wanted], own, buffer


def qualify_linear_ordering(data, context=None):
    relation_set = "linearOrdering"
    arity = 2

    segments = route_segments(data)
    if not segments:
        # No route: empty relation set; analyzeQualitative marks LO skipped.
        return relation_set, arity, {}, []

    timeline = RouteTimeline(segments)
    landmarks, own, buffer = select_route_landmarks(data, segments, context)
    intervals = [(i, timeline.interval_of(p)) for i, p in landmarks]
    eps = EQUAL_TOLERANCE * timeline.length

    results = []
    for k in range(len(intervals)):
        for m in range(k + 1, len(intervals)):
            (i1, a), (i2, b) = intervals[k], intervals[m]
            results.append(_relation(i1, i2, a, b, "landmark-landmark", eps))
    for sid, _ in segments:
        for lid, b in intervals:
            results.append(_relation(sid, lid, timeline.intervals[sid], b, "segment-landmark", eps))

    # For the frontend: each landmark's interval drawn on the chained route
    # (hover a landmark to see it), and the selection for the sketch map.
    chained = []
    for _, g in segments:
        cs = list(g.coords) if g.geom_type == "LineString" else [c for part in g.geoms for c in part.coords]
        chained.extend(cs if not chained else cs[1:])
    route_line = LineString(chained) if len(chained) > 1 else None
    interval_features = []
    for lid, (s, e) in intervals:
        props = {"id": lid, "start": s, "end": e, "length": e - s}
        geom = None
        if route_line is not None:
            cs, ce = max(0.0, min(s, timeline.length)), max(0.0, min(e, timeline.length))
            geom = mapping(substring(route_line, cs, ce))
        interval_features.append({"type": "Feature", "geometry": geom, "properties": props})

    modifiers = {
        "route_length": timeline.length,
        "segment_intervals": {str(sid): list(iv) for sid, iv in timeline.intervals.items()},
        "route_landmarks": [lid for lid, _ in landmarks],
        "own_route_landmarks": own,          # selected by this map's buffer
        "landmark_ids": polygon_ids(data),
        "buffer": buffer,
        "interval_features": interval_features,
    }
    return relation_set, arity, modifiers, results


qualify_linear_ordering.uses_context = True
