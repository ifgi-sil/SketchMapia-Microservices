"""
    Computes the relative orientation between connected street segments at junctions
        - at the moment between all streets 
        - computes angles in Clockwise range between (P1-> P0 -> p2)
        - the angles are classified in to different ranges 
            i.e. left, right, front and so on....
@author: s_jan001

"""


import  numpy as np
from qualifier.utils_i4l import pattern


def computeAngle(l1, l2):
    l1Coord=  l1.coords[:]
    #print (l1Coord[:])
    #print ("first Point:",l1Coord[:1])
    #print ("last Point:", l1Coord[-1:])
    
    v1=np.array(l1.coords[:])[0] - np.array(l1.coords[:])[-1] 
   # print ("0........",np.array(l1.coords[:])[0])
    #print ("1........",np.array(l1.coords[:])[-1])
    v2=np.array(l2.coords[:])[-1] - np.array(l2.coords[:])[0]
        
    #print "lines", l1, l2
    #print "vectors", v1, v2
 

    #print "*v1[::-1], *v2[::-1]", v1[::-1], v2[::-1]
    ang1 = np.arctan2(*v1[::-1])
    ang2 = np.arctan2(*v2[::-1])
    #print ang1, " in degrees ", np.rad2deg((ang1) % (2 * np.pi))
    #print ang2, " in degrees ", np.rad2deg((ang2) % (2 * np.pi))
    rangle= (ang1 - ang2) % (2 * np.pi)
    dangle= np.rad2deg(rangle)
    return rangle, dangle
    
#computeAngle(LineString((Point(0,0),Point(0,1))), LineString((Point(0, 0),Point(1, -1))))

def opraRelations(angle):
    if (angle <= 25.0 and angle > 0.0):
        return "back_of"
    if (angle <= 68.0 and angle > 25.0):
        return "sharp_left_of"
    if(angle <= 112.0 and angle > 68.0):
        return "left_of"
    elif (angle <= 155.0 and angle > 112.0):
        return "half_left"
    elif (angle <= 205.0 and angle > 155.0):
        return "front_of"
    elif (angle <= 248.0 and angle > 205.0):
        return "half_right"
    elif (angle <= 292.0 and angle > 248.0):
        return "right_of"
    elif (angle <= 335.0 and angle > 292.0):
        return "sharp_right_of"
    elif (angle <= 360.0 and angle > 335):
        return "back_of"
    else:
        return "none"

    
    
def computeOPRA(l1, l2):
    touch = pattern('FF1F00102')
    im_pettern=l1.relate(l2)
    #print ("im_pattern....:",im_pettern)
    rangle, dangle = computeAngle(l1, l2)
    #print (dangle)
    if(touch.matches(im_pettern)):
        opraRelation = opraRelations(dangle)
        return opraRelation
    else:
        return "nonAdjacent"

def _opra_angle_feature(id1, id2, l1, l2, touching=None):
    """Drawing data for one OPRA relation (only for pairs that touch end to
    end, the only pairs OPRA classifies).

    computeAngle measures the angle counter-clockwise from v2 to v1, where
    v1 = l1.start - l1.end and v2 = l2.end - l2.start (start-to-end chords,
    so it depends on drawing direction, not on the shared point). The arc
    is drawn at the meeting point from `start_deg` (direction of v2)
    sweeping `angle` degrees counter-clockwise, i.e. exactly the angle that
    was classified."""
    if touching is None:
        touching = pattern('FF1F00102').matches(l1.relate(l2))
    if not touching:
        return None
    _, dangle = computeAngle(l1, l2)
    c1, c2 = l1.coords[:], l2.coords[:]
    v2 = np.array(c2[-1]) - np.array(c2[0])
    meet = l1.intersection(l2)
    if meet.geom_type != 'Point':
        meet = meet.representative_point()
    return {
        "obj 1": id1,
        "obj 2": id2,
        "relation": opraRelations(dangle),
        "angle": round(float(dangle), 1),
        "start_deg": round(float(np.rad2deg(np.arctan2(v2[1], v2[0]))), 3),
        "point": [float(meet.x), float(meet.y)],
        "chord1": [list(map(float, c1[0])), list(map(float, c1[-1]))],
        "chord2": [list(map(float, c2[0])), list(map(float, c2[-1]))],
    }


def qualify_OPRA(data):
    #every qualifier function must specify these two parameters
    qualify_OPRA.relation_set = 'opra'
    qualify_OPRA.arity = 2
    pairs = [(data[i], sec) for i in range(len(data[:-1])) for sec in data[i+1:]
             if (data[i]['geometry'].geom_type == 'LineString'
                 and sec['geometry'].geom_type == 'LineString')]
    # Same result as computeOPRA per pair, but relate() runs once per pair and
    # the angle only for pairs that touch (the only ones it is used for).
    touch = pattern('FF1F00102')
    relations, angles = [], []
    for a, b in pairs:
        l1, l2 = a['geometry'], b['geometry']
        id1, id2 = a['attributes']['id'], b['attributes']['id']
        touching = touch.matches(l1.relate(l2))
        if touching:
            relation = opraRelations(computeAngle(l1, l2)[1])
            # Angles and positions for the frontend's OPRA layer.
            angles.append(_opra_angle_feature(id1, id2, l1, l2, touching=True))
        else:
            relation = "nonAdjacent"
        relations.append({'obj 1': id1, 'obj 2': id2, 'relation': relation})
    return 'opra', 2, {'angles': angles}, relations


