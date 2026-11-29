"""Left / right of landmarks with respect to route segments (LR calculus).

Pairs (route segment, landmark): a landmark is paired with every route
segment it lies within the buffer of, in the base map OR in the sketch map
(union; see qualifier/route_settings.py). Both maps relate the same pairs.

context keys:
  lr_pairs_fixed   use exactly these pairs (base map, second pass)
  base_lr_pairs    sketch map: union of these and the sketch's own pairs
                   (buffer scaled by base_route_length, landmarks restricted
                   to base_landmark_ids)
  (none)           base map, first pass: own pairs
"""
from qualifier.utils_i4l import left_or_right
from qualifier.route_settings import (ROUTE_LANDMARK_BUFFER, polygon_ids, route_length,
                                      route_segments, sketch_buffer)


def qualify_LeftRight(data, context=None):
    relation_set = 'leftRight'
    arity = 2
    context = context or {}

    segments = route_segments(data)
    polygons = [(d['attributes']['id'], d['geometry']) for d in data
                if d['geometry'].geom_type == 'Polygon']
    if not segments or not polygons:
        return relation_set, arity, {}, []

    buffer = ROUTE_LANDMARK_BUFFER
    if 'base_lr_pairs' in context:
        buffer = sketch_buffer(route_length(segments), context.get('base_route_length'))
    allowed = context.get('base_landmark_ids')
    allowed = None if allowed is None else {str(i) for i in allowed}
    own = [(sid, lid) for sid, g in segments for lid, p in polygons
           if p.distance(g) <= buffer and (allowed is None or str(lid) in allowed)]

    def keyset(pairs):
        return {(str(s), str(l)) for s, l in pairs}
    if 'lr_pairs_fixed' in context:
        wanted = keyset(context['lr_pairs_fixed'])
    elif 'base_lr_pairs' in context:
        wanted = keyset(context['base_lr_pairs']) | keyset(own)
    else:
        wanted = keyset(own)
    pairs = [(sid, g, lid, p) for sid, g in segments for lid, p in polygons
             if (str(sid), str(lid)) in wanted]

    rels = [{'obj 1': sid, 'obj 2': lid, 'relation': left_or_right(g, p.exterior)}
            for sid, g, lid, p in pairs]
    modifiers = {'pairs': [[sid, lid] for sid, _, lid, _ in pairs],
                 'own_pairs': [[s, l] for s, l in own],
                 'landmark_ids': polygon_ids(data),
                 'route_length': route_length(segments),
                 'buffer': buffer}
    return relation_set, arity, modifiers, rels


qualify_LeftRight.uses_context = True
