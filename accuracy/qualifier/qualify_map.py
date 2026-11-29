# -*- coding: utf-8 -*-
"""
Created on Thu Jan 25 12:28:47 2018

@author: Malumbo
"""
from qualifier.geojsonLoader import load_map_geojson
from qualifier.svgLoader import load_map_svg
#from qualifier.qualifier_database_writer import write_to_db
from qualifier.qualifier_interface import qualifier_interface
from qualifier.qualifier_collection import qualifier_functions


# this function computes the qualitative representation of the input data
# and returns it. At the moment the qualifiers for each set of relations are
# specified manually in qualifier_collection. Later we will load them from a settings file.
# When ``groups`` is given (a subset of {'buildings','streets','streetbuilding'}),
# only qualifier functions tagged with one of those groups are run; the
# others are skipped entirely, saving the pairwise computation they would do.
def qualify(data, data_properties, groups=None, context=None, only_context=False):
    qualifier = qualifier_interface(data, data_properties, context)

    # qualify each aspect in turn (only_context: just the qualifiers that
    # take a context, i.e. the route measures, for the second base-map pass)
    for f in qualifier_functions(groups):
        if only_context and not getattr(f, 'uses_context', False):
            continue
        qualifier.qualify(f)

    return qualifier.current_qualitative_representation()

# context: optional dict passed to qualifiers that declare uses_context
# (the route measures get the base map's selection on a sketch map).
def main_loader(mapID, geoJson, data_format, map_type, groups=None, context=None, only_context=False):
   # path = sys.argv[1]
    #data_format = sys.argv[2]
    #map_type = sys.argv[3]

    path = geoJson
    data_format = data_format
    map_type = map_type

    data_properties, data = 0,0

    # load the data
    if data_format.strip().lower() == 'geojson'.lower():
        data_properties, data = load_map_geojson(path, map_type)
    elif data_format.strip().lower() == 'svg'.lower():
        data_properties, data = load_map_svg(path, map_type)

    # if load is successful continue to generate qualitative representation
    # and write the data to the database
    if (not (data_properties == 0 or data == 0)):
        # get the qualitative representation for the whole map

        qualitative_representation = qualify(data, data_properties, groups=groups, context=context,
                                             only_context=only_context)
        #print ("QCN....:",qualitative_representation)


        # write the qualitative representation to the database
        #write_to_db(mapID, qualitative_representation)

    #print (qualitative_representation)
    #return "Exited Successfully!"

    return qualitative_representation
#if __name__=='__main__':
 #   main()