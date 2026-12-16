var sketchMap;
var sketchMaptitle;
var drawnSketchItems;
var alignSketchID=[];
var sketchOtypearray={};
var baseOtypearray={};
var alignBaseID=[];
var allOriginalSketchMaps={};
var allProcessedSketchMaps = {};
var AlignmentArray = {};
var checkAlignnum;
var alignmentArraySingleMap={};
var id=-1;
var bid=-1;
var layerGroupBasemap = new L.LayerGroup();
var layerGroupBasemapGen = new L.LayerGroup();
var sketchOriginalLayer = new L.LayerGroup();
var sketchProcessedLayer = new L.LayerGroup();
var linearOrderingActive = false;
var linearOrdering = new L.LayerGroup();
var layerGroup_junctions = new L.LayerGroup();
var layerGroup_junctions_sm = new L.LayerGroup();
// Overlays that visualize the weighted-scheme flags stamped on the
// generalized basemap (on_route, street_position). Populated by
// generalizedMapExtract in project.js; toggled via the Layer Control.
var layerGroupOnRoute = new L.LayerGroup();
var layerGroupStreetPos = new L.LayerGroup();
var allOnRouteLayer = {};
var allStreetPosLayer = {};

// Dedicated panes that keep the On-route and Junction layers above every
// other layer, whatever order layers are added or toggled in. Leaflet's
// own panes: overlay 400, marker 600, tooltip 650 (tooltips stay on top).
function ensureTopPanes(map) {
    if (!map.getPane('onRoutePane')) {
        map.createPane('onRoutePane').style.zIndex = 640;
    }
    if (!map.getPane('junctionPane')) {
        map.createPane('junctionPane').style.zIndex = 645;
    }
    // Linear Ordering hover lines, above On-route and Junctions.
    if (!map.getPane('linearOrderingPane')) {
        map.createPane('linearOrderingPane').style.zIndex = 648;
    }
}
// 8-point MBR layers (rectangle + its 8 points) that GMDA / BDR really work with
var layerGroup_gmdaMbr = new L.LayerGroup();      // base map side
var layerGroup_gmdaMbr_sm = new L.LayerGroup();   // sketch map side
var layerGroup_bdrMbr = new L.LayerGroup();
var layerGroup_bdrMbr_sm = new L.LayerGroup();
var mbrLayersPerSketchmap = { gmda: {}, bdr: {} }; // method -> sketchmap -> {baseMbr, sketchMbr}
var baseMap;
var baseMaptitle;
var drawnItems;
var addedClickBase = false;
var addedClickSketch = false;
var routeOrder = 0;
var allGenBaseMap = {};
var genbasemap;
var BooleanMissingFeature;
var BooleanEditSketchMode = false;
// Maps opened for editing since their last successful save. Download Project
// checks and saves these first (see downloadProject in project.js).
var baseMapUnsaved = false;
var unsavedSketchMaps = {};   // sketch map title -> true


$(function() {

    $('.btn-link[aria-expanded="true"]').closest('.accordion-item').addClass('active');
  $('.collapse').on('show.bs.collapse', function () {
	  $(this).closest('.accordion-item').addClass('active');
	});

  $('.collapse').on('hidden.bs.collapse', function () {
	  $(this).closest('.accordion-item').removeClass('active');
	});



});








function loadFromImage(){
addedClickBase = false;
var imageList = document.getElementById('fromfile').files;
$("#loadbasemap").hide();
$("#imagemap").show();
    for (var i = 0; i < imageList.length; i++) {
        renderImageFile(imageList[i], location);
    }
}



function renderImageFile(file, location) {
    var reader = new FileReader();
    reader.readAsDataURL(file);

    reader.onload = function (e) {
        var container = L.DomUtil.get('baseMap');
        if (container != null) {
            container._leaflet_id = null;
        }
        var image = new Image();

        baseMaptitle = file.name;
        image.src = this.result;

        baseMap = new L.map('imagemap', {
            crs: L.CRS.Simple,
            pmIgnore: false
        });
        ensureTopPanes(baseMap);

        baseMap.pm.setGlobalOptions({
              snappable: true,
              snapDistance: 20,
              snapSegment: true,
              snapMiddle: true,
              preventMarkerRemoval: false,

              continueDrawing : true,
              pathOptions:{
                opacity:0.7,
                dashArray: [5, 5],
                weight: 5,
                color: "#e8913a",
                radius: 5},
              templineStyle: {
                color: "#e8913a",
                dashArray: [5, 5],
              },
              hintlineStyle: {
                color: "#e8913a",
                dashArray: [5, 5],
              }
});


 var bounds = [[0, 0], [600, 850]];

        var BMLoaded = new L.imageOverlay(image.src,bounds);
        BMLoaded.addTo(baseMap);
        baseMap.fitBounds(bounds);
        enableDefaultArrows(baseMap);
        addMouseCoordinateDisplay(baseMap, 'Base');

        drawnItems = new L.geoJson();
        layerGroupBasemap.addTo(baseMap);
        layerGroupBasemapGen.addTo(baseMap);
        layerGroupOnRoute.addTo(baseMap);
        layerGroupStreetPos.addTo(baseMap);
        drawnItems.addTo(layerGroupBasemap);
        //layerGroup_junctions.addTo(baseMap);




        var layerControl = new L.Control.Layers(null, {
            'Base Map': layerGroupBasemap,
            'Generalized Map': layerGroupBasemapGen,
            'On-route Features': layerGroupOnRoute,
            'Street Position': layerGroupStreetPos,
            'Linear Ordering' : linearOrdering,
            'Junctions': layerGroup_junctions,
            'OPRA angles': opraLayer,
            'GMDA 8-point MBR': layerGroup_gmdaMbr,
            'BDR 8-point MBR': layerGroup_bdrMbr
        }).addTo(baseMap);
        labelButton.addTo(baseMap);
        missingFeatureButton.addTo(baseMap);

        }

$( "#loaded" ).prop( "checked", true );
$( "#loaded" ).prop( "disabled", false );

}






// Streets get direction arrows automatically. Overlay graphics (e.g. the
// OPRA angle arcs) opt out with the polyline option { noArrows: true }.
function isPlainPolyline(layer) {
  return (layer instanceof L.Polyline) && !(layer instanceof L.Polygon)
      && !(layer.options && layer.options.noArrows);
}

function attachAutoArrows(layer, { size = 10 } = {}) {
  if (!isPlainPolyline(layer) || layer._arrowDecorator) return;
  const map = layer._map;

  // create decorator
  const makeDecorator = () => L.polylineDecorator(layer, {
    patterns: [{
      offset: '10%',
      repeat: '25%',
      symbol: L.Symbol.arrowHead({
        pixelSize: size,
        polygon: true,
        pathOptions: {
          color: layer.options?.color || '#e8913a',
          opacity: layer.options?.opacity ?? 0.7,
          fillOpacity: layer.options?.opacity ?? 0.7,
          weight: 1
        }
      })
    }]
  }).addTo(map);

  layer._arrowDecorator = makeDecorator();

  // keep geometry in sync while editing
  const syncPath = () => layer._arrowDecorator && layer._arrowDecorator.setPaths(layer);
  layer.on('pm:edit', syncPath);
  layer.on('pm:vertexadded', syncPath); // for some Leaflet.pm versions

  // update arrow styling whenever the line style changes
  const origSetStyle = layer.setStyle;
  layer.setStyle = function(style) {
    const ret = origSetStyle.call(this, style);
    const color = this.options?.color || '#e8913a';
    const op    = this.options?.opacity ?? 0.7;
    if (this._arrowDecorator) {
      this._arrowDecorator.setPatterns([{
        offset: '10%',
        repeat: '25%',
        symbol: L.Symbol.arrowHead({
          pixelSize: size,
          polygon: true,
          pathOptions: { color, opacity: op, fillOpacity: op, weight: 1 }
        })
      }]);
      this._arrowDecorator.setPaths(this);
    }
    return ret;
  };

  // clean up if the line is removed
  layer.on('remove', () => {
    if (layer._arrowDecorator && layer._arrowDecorator._map) {
      layer._arrowDecorator._map.removeLayer(layer._arrowDecorator);
    }
    layer._arrowDecorator = null;
  });
}


function enableDefaultArrows(map) {
  map.on('layeradd', e => {
    const layer = e.layer;
    // wait until the layer is on the map so layer._map exists
    if (isPlainPolyline(layer)) {
      // ensure it runs after the layer is actually added
      setTimeout(() => attachAutoArrows(layer), 0);
    }
  });
}




function enableRouteSelect(btn) {
  baseMap.pm.disableDraw();
  baseMap.pm.disableGlobalEditMode();

  $($(btn)[0]._container).css('display','inline-flex');
  btn.button.style.boxShadow = 'inset 0 -1px 5px 2px rgba(81, 77, 77, 1)';

  if (!document.getElementById("clearRoute")) {
    $($(btn)[0]._container).append(
      $("<a style='outline: none;width: fit-content;' id='clearRoute' onclick='clearRoute()'>Clear Route</a>")
    );
  }

  drawnItems.eachLayer(function (blayer) {
    blayer.on("click", function (e) {
      if (blayer.feature.properties.otype === "Line") {
        if (!blayer.feature.properties.isRoute) {
          blayer.feature.properties.isRoute = "Yes";
          blayer.feature.properties.RouteSeqOrder = routeOrder + 1;
          blayer.setStyle({ color: "red" });
          routeOrder = routeOrder + 1;
        } else if (blayer.feature.properties.isRoute === "Yes") {
          blayer.feature.properties.isRoute = null;
          delete blayer.feature.properties.RouteSeqOrder;
          blayer.setStyle({ color: "#e8913a" });
          routeOrder = routeOrder - 1;
        }
      }
    });
  });
}

function disableRouteSelect(btn) {
  btn.button.style.boxShadow = null;
  $("#clearRoute").remove();

  drawnItems.eachLayer(function (blayer) {
    blayer.off("click"); // remove only our handler
  });
}


 var routeButton = L.easyButton({

 states: [{
            stateName: 'Select-Route-Mode-On',        // name the state
            icon:      'fa-arrow-trend-up',               // and define its properties
            title:     'SelectRouteOff',      //  its title
            onClick: function(btn, map) {
                 enableRouteSelect(btn);
                 btn.state('Select-Route-Mode-Off');    // change state on click!
            }
        }, {
            stateName: 'Select-Route-Mode-Off',
            icon:      'fa-arrow-trend-up',
            title:     'SelectRouteOn',
            onClick: function(btn, map) {
                disableRouteSelect(btn);
                btn.state("Select-Route-Mode-On");
            }
    }]


 });

 var multibuildingButton = L.easyButton({

 states: [{
            stateName: 'Select-MultiBuilding-Mode-On',        // name the state
            icon:      'fa fa-th-large',               // and define its properties
            title:     'SelectMultiBuildingOff',      // like its title
            onClick: function(btn, map) {
                $($(this)[0]._container).css('display','inline-flex');
                btn.button.style.boxShadow = 'inset 0 -1px 5px 2px rgba(81, 77, 77, 1)';


                drawnItems.eachLayer(function(blayer){

                    blayer.on('click',function(e){
                     if (blayer.feature.properties.otype == "Polygon"){
                    if (!blayer.feature.properties.isMultiBuilding){
                        blayer.feature.properties.isMultiBuilding = "Yes";
                        blayer.setStyle({
                            color: 'red'   //or whatever style you wish to use;
                        });
                    }
                    else if (blayer.feature.properties.isMultiBuilding == "Yes"){
                        blayer.feature.properties.isMultiBuilding = null ;
                        blayer.setStyle({
                            color: '#e8913a'   //or whatever style you wish to use;
                        });
                  }
                  }
                });
            });
             btn.state('Select-MultiBuilding-Mode-Off');    // change state on click!
            }
        }, {
            stateName: 'Select-MultiBuilding-Mode-Off',
            icon:      'fa fa-th-large',
            title:     'SelectMultiBuildingOn',
            onClick: function(btn, map) {
                btn.button.style.boxShadow = null;// and its callback
               drawnItems.eachLayer(function(blayer){
                blayer.off('click');
                });
                btn.state('Select-MultiBuilding-Mode-On');
            }
    }]


 });






function removeLayer(id) {
	layerGroupBasemapGen.eachLayer(function (layer) {
		if (layer._leaflet_id === id){
			layerGroupBasemapGen.removeLayer(layer)
		}
	});
}




function clearRoute(){
        drawnItems.eachLayer(function(blayer){
                        blayer.feature.properties.isRoute = null ;
                        delete blayer.feature.properties.RouteSeqOrder;
                        blayer.setStyle({
                            color: '#e8913a'   //or whatever style you wish to use;
                        });
                        routeOrder = 0;
    });
};

var labelButton = L.easyButton({
position: 'topright',
states: [{
            stateName: 'label-visible',        // name the state
            icon:      'fa-solid fa-info',               // and define its properties
            title:     'showlabels',      // like its title
            onClick: function(btn, map) {
                btn.button.style.boxShadow = 'inset 0 -1px 5px 2px rgba(81, 77, 77, 1)';
                drawnItems.eachLayer(function(blayer){
                    blayer.bindTooltip(String(blayer.feature.properties.id), {permanent:true});
                })
                btn.state('label-invisible');    // change state on click!

                if (allGenBaseMap[sketchMaptitle] != null){
                      allGenBaseMap[sketchMaptitle].eachLayer(function(glayer){
                            glayer.bindTooltip(String(glayer.feature.properties.gen_id), {permanent:true});
                       });
                }
            }
        }, {
            stateName: 'label-invisible',
            icon:      'fa-solid fa-info',
            title:     'hidelabels',
            onClick: function(btn, map) {
                 btn.button.style.boxShadow = null;// and its callback
                 drawnItems.eachLayer(function(blayer){
                    blayer.unbindTooltip();
                })
                if (allGenBaseMap[sketchMaptitle] != null){
                       allGenBaseMap[sketchMaptitle].eachLayer(function(glayer){
                        glayer.unbindTooltip();
                       });
                }
                btn.state('label-visible');
            }
    }]
});


var missingFeatureButton = L.easyButton({
position: 'topright',
states: [{
            stateName: 'missing-invisible',        // name the state
            icon:      'fa-solid fa-square-xmark',               // and define its properties
            title:     'hidemissingfeatures',      // like its title
            onClick: function(btn, map) {
                btn.button.style.boxShadow = 'inset 0 -1px 5px 2px rgba(81, 77, 77, 1)';
                btn.state('missing-visible');    // change state on click!
                BooleanMissingFeature = true;
                GenStyleLayers(allGenBaseMap[sketchMaptitle]);
                styleLayers();
            }
        }, {
            stateName: 'missing-visible',
            icon:      'fa-solid fa-square-xmark',
            title:     'showmissingfeatures',
            onClick: function(btn, map) {
                btn.button.style.boxShadow = null;// and its callback
                btn.state('missing-invisible');
                BooleanMissingFeature = false;
                GenStyleLayers(allGenBaseMap[sketchMaptitle]);
                styleLayers();

            }
    }]
});




var labelButtonSketchMap = L.easyButton({
position: 'topright',
states: [{
            stateName: 'label-visible',        // name the state
            icon:      'fa-solid fa-info',               // and define its properties
            title:     'showlabels',      // like its title
            onClick: function(btn, map) {
                btn.button.style.boxShadow = 'inset 0 -1px 5px 2px rgba(81, 77, 77, 1)';
                console.log("check processlayer", getActiveSketchLayer())
                getActiveSketchLayer().eachLayer(function(slayer){
                var label = slayer.feature.properties.gen_id
                || slayer.feature.properties.sid
                || String(slayer.feature.properties.id);
                slayer.bindTooltip(label, {permanent:true});
                });
                btn.state('label-invisible');    // change state on click!
            }
        }, {
            stateName: 'label-invisible',
            icon:      'fa-solid fa-info',
            title:     'hidelabels',
            onClick: function(btn, map) {
                 btn.button.style.boxShadow = null;// and its callback
                 getActiveSketchLayer().eachLayer(function(slayer){
                    slayer.unbindTooltip();
                })
                btn.state('label-visible');
            }
    }]
});


var drawBM = document.getElementById('drawBM');
$('#drawBM').click(function(){
baseMapUnsaved = true;

baseMap.pm.addControls({
    position: 'topleft',
    drawCircle: false,
    drawMarker: false,
    drawRectangle:false,
    drawText: false,
    drawCircleMarker:false,
    dragMode:false,
    rotateMode:false,
    cutPolygon:false,
    snappingOption:true
});

  baseMap.on('pm:snap', function(e) {
  });

  baseMap.on("pm:globaleditmodetoggled", (e) => {
  if (e.enabled && routeButton._currentState.stateName === "Select-Route-Mode-Off") {
    disableRouteSelect(routeButton);
    routeButton.state("Select-Route-Mode-On");
  }
});

baseMap.on("pm:globalremovalmodetoggled", (e) => {
  if (e.enabled && routeButton._currentState.stateName === "Select-Route-Mode-Off") {
    disableRouteSelect(routeButton);
    routeButton.state("Select-Route-Mode-On");
  }
});

  baseMap.on('pm:drawstart', function(e){
   if (routeButton._currentState.stateName === "Select-Route-Mode-Off") {
    disableRouteSelect(routeButton);
    routeButton.state("Select-Route-Mode-On");
  }

  });

baseMap.on('pm:create', function (event) {

    bid=bid+1;
    var layer = event.layer;


    layer.options.pmIgnore = false; // If the layer is a LayerGroup / FeatureGroup / GeoJSON this line is needed too
    layer.options.snapIgnore= false;
    L.PM.reInitLayer(layer);


    var feature = layer.feature = layer.feature || {}; // Initialize feature
    feature.type = feature.type || "Feature"; // Initialize feature.type
    var props = feature.properties = feature.properties || {}; // Initialize feature.properties
    props.id = bid;
    props.isRoute = null;
    if(event.shape == "Polygon"){
        props.feat_type = "Landmark"
    }
    else{
        props.feat_type = null;
    }
    props.selected=false;
    props.aligned=false;
    props.otype = event.shape;

    drawnItems.addLayer(layer);
      // 🔹 commit snapping to ALL existing base geometries (lines + polygons)
});

baseMap.on('pm:remove', function (e) {
    // Mirror the sketch-side cleanup: if the deleted base feature was
    // part of an alignment, clear the paired sketch feature's aligned/
    // isRoute/group flags (so it goes back to dotted styling) and drop
    // the alignment entry itself.
    try {
        var removedId = e.layer.feature && e.layer.feature.properties
            ? e.layer.feature.properties.id
            : null;
        if (removedId != null) {
            removeAlignmentByBaseID([removedId]);
        }
    } catch (err) {
        console.warn("base pm:remove alignment cleanup skipped:", err);
    }
    alignSketchID = [];
    alignBaseID = [];
    sketchOtypearray = [];
    baseOtypearray = [];
    drawnItems.removeLayer(e.layer);
});





const actions = [];
baseMap.pm.Toolbar.changeActionsOfControl('Polygon', actions);
baseMap.pm.Toolbar.changeActionsOfControl('Polyline', actions);
baseMap.pm.Toolbar.changeActionsOfControl('CircleMarker', actions);


drawnItems.eachLayer(function(blayer){
        blayer.off('click');
        });
addedClickBase = false;
routeButton.addTo(baseMap);
multibuildingButton.addTo(baseMap);
});



async function saveBMHandler() {

  var routeArray = [];
  var routeIDArray = [];

  drawnItems.eachLayer(function (blayer) {
    if (blayer.feature.properties.isRoute == "Yes") {
      routeArray.push(blayer.feature.properties);
    }
  });

  var byrouteorder = routeArray.slice(0);

  byrouteorder.sort(function (a, b) {
    return a.RouteSeqOrder - b.RouteSeqOrder;
  });

  for (var i in byrouteorder) {
    routeIDArray.push(byrouteorder[i].id);
  }

  baseUrl = getServiceUrl('validation');


  // ✅ Wait for AJAX
  const response = await $.ajax({
    headers: { "X-CSRFToken": $.cookie("csrftoken") },
    url: `${baseUrl}/validation/validate/`,
    type: 'POST',
    data: {
      type: "metric",
      metricdata: JSON.stringify(drawnItems.toGeoJSON()),
      route: JSON.stringify(routeIDArray),
      action: 'preview'
    }
  });

  // ✅ Runs AFTER ajax completes
  if (response.audit.merge.length !== 0 || response.audit.snap.length !== 0) {

    await showpreviewModal(response.audit, "metric", routeIDArray);

  } else {

   await callApplyValidate(null, null, "metric", routeIDArray);

  }

}


$("#saveBM").click(async function () {
  try {
    await saveBMHandler();
    console.log("SaveBM finished");
  } catch (err) {
    console.error("Error:", err);
  }
});

let currentAudit = null; // store latest audit globally

function showpreviewModal(audit, type, routeArray) {

  return new Promise((resolve, reject) => {

    currentAudit = audit; // save for later

    let mergetext = "";
    let snaptext = "";

    audit.snap.forEach((s, i) => {
      snaptext += `
        <div class="modal_val_row">
          [${s.join(", ")}]
          <input type="checkbox" class="snapCheck" data-group="${i}">
        </div>
      `;
    });

    audit.merge.forEach((m, i) => {
      mergetext += `
        <div class="modal_val_row">
          [${m.merged_from.join(", ")}]
          <input type="checkbox" class="mergeCheck" data-group="${i}">
        </div>
      `;
    });

    const modal = document.getElementById("myModal");
    modal.style.display = "block";

    document.getElementById("mergeList").innerHTML = mergetext;
    document.getElementById("snapList").innerHTML = snaptext;

    makeModalMovable("myModal");

    const closeBtn = document.getElementById("closeModalBtn");
    const submitBtn = document.getElementById("modalSubmitBtn");

    // Remove old handlers (VERY important)
    closeBtn.onclick = null;
    submitBtn.onclick = null;

    // ✅ Close = cancel
    closeBtn.onclick = function () {

      modal.style.display = "none";

      reject("User closed preview modal");
    };


    // ✅ Submit = apply + resolve
    submitBtn.onclick = async function () {

      try {

        const selectedSnapGroups = [];
        const selectedMergeGroups = [];

        document
          .querySelectorAll(".snapCheck:checked")
          .forEach(chk => {
            const idx = parseInt(chk.dataset.group, 10);
            selectedSnapGroups.push(currentAudit.snap[idx]);
          });

        document
          .querySelectorAll(".mergeCheck:checked")
          .forEach(chk => {
            const idx = parseInt(chk.dataset.group, 10);
            selectedMergeGroups.push(currentAudit.merge[idx]);
          });

        // ✅ WAIT for apply ajax
        await callApplyValidate(
          selectedSnapGroups,
          selectedMergeGroups,
          type,
          routeArray
        );

        modal.style.display = "none";

        resolve(); // ✅ continue chain

      } catch (err) {

        reject(err);

      }
    };

  });
}




// Ask which of the streets the validation service reversed (drawn opposite
// to their base street) should stay reversed. Resolves with the sids to KEEP
// AS DRAWN. While the dialog is open those sketch streets, and the base map
// streets they are aligned to, are marked with a yellow highlight.
function confirmStreetReversal(response) {
  return new Promise(function (resolve) {
    const flipped = response.orientation.flipped;
    const lookups = (typeof buildGenIdLookups === 'function')
      ? buildGenIdLookups(response.updated_alignment) : null;
    const byId = {};
    response.modifiedStreets.features.forEach(function (f) {
      if (flipped.includes(f.properties.sid)) byId[f.properties.sid] = f;
    });

    // Base map street ids each sketch street is aligned to.
    const baseIdsOf = {};
    Object.keys(response.updated_alignment || {}).forEach(function (k) {
      const v = response.updated_alignment[k];
      if (k === 'checkAlignnum' || !v || !v.SketchAlign || !v.BaseAlign) return;
      const sids = [].concat.apply([], Object.values(v.SketchAlign));
      sids.forEach(function (sid) {
        baseIdsOf[sid] = (baseIdsOf[sid] || []).concat((v.BaseAlign[0] || v.BaseAlign['0'] || []).map(String));
      });
    });

    // Highlighter-pen yellow: a wide glow plus a narrower band. It is moved
    // to the bottom of the map's vector layer (bringToBack), so it sits above
    // the map image but BELOW the street lines and their direction arrows,
    // which stay readable on top. No arrows of its own.
    const HL_GLOW = { color: '#ffd600', weight: 20, opacity: 0.35, lineCap: 'round', noArrows: true, interactive: false };
    const HL_BAND = { color: '#ffd600', weight: 9, opacity: 0.6, lineCap: 'round', noArrows: true, interactive: false };
    const HOVER_GLOW = { weight: 28, opacity: 0.5 };
    const HOVER_BAND = { weight: 13, opacity: 0.8 };
    const sketchHL = L.layerGroup(), baseHL = L.layerGroup();
    const layerOf = {};   // sid -> [geoJSON layers of its highlight on both maps]
    const mark = function (sid, geojson, group) {
      const glow = L.geoJSON(geojson, { style: HL_GLOW });
      const band = L.geoJSON(geojson, { style: HL_BAND });
      (layerOf[sid] = layerOf[sid] || []).push({ glow: glow, band: band });
      group.addLayer(glow);
      group.addLayer(band);
    };
    flipped.forEach(function (sid) {
      if (byId[sid]) mark(sid, byId[sid], sketchHL);
      const bids = baseIdsOf[sid] || [];
      if (bids.length && typeof drawnItems !== 'undefined' && drawnItems) {
        drawnItems.eachLayer(function (bl) {
          const p = bl.feature && bl.feature.properties;
          if (p && p.otype === 'Line' && bids.includes(String(p.id))) mark(sid, bl.toGeoJSON(), baseHL);
        });
      }
    });
    const showUnder = function (group, map) {
      if (typeof map === 'undefined' || !map) return;
      group.addTo(map);
      // bands first, then glows, so each glow ends up lowest
      Object.values(layerOf).forEach(function (list) {
        list.forEach(function (h) { h.band.bringToBack(); });
      });
      Object.values(layerOf).forEach(function (list) {
        list.forEach(function (h) { h.glow.bringToBack(); });
      });
    };
    showUnder(sketchHL, typeof sketchMap !== 'undefined' ? sketchMap : null);
    showUnder(baseHL, typeof baseMap !== 'undefined' ? baseMap : null);

    const label = function (sid) {
      const gen = lookups ? resolveGenId(sid, lookups) : '';
      return 'Sketch street ' + sid + (gen && gen !== sid ? ' (base ' + gen + ')' : '');
    };
    const list = document.getElementById('orientList');
    list.innerHTML = flipped.map(function (sid) {
      return '<label class="orientRow" data-sid="' + sid + '" style="display:block; padding:2px 4px; cursor:pointer;">' +
             '<input type="checkbox" class="orientCheck" data-sid="' + sid + '" checked> ' +
             label(sid) + '</label>';
    }).join('');
    list.querySelectorAll('.orientRow').forEach(function (row) {
      const hl = layerOf[row.dataset.sid] || [];
      row.onmouseenter = function () {
        row.style.background = '#fff8c4';
        hl.forEach(function (h) { h.glow.setStyle(HOVER_GLOW); h.band.setStyle(HOVER_BAND); });
      };
      row.onmouseleave = function () {
        row.style.background = '';
        hl.forEach(function (h) {
          h.glow.setStyle({ weight: HL_GLOW.weight, opacity: HL_GLOW.opacity });
          h.band.setStyle({ weight: HL_BAND.weight, opacity: HL_BAND.opacity });
        });
      };
    });

    const modal = document.getElementById('orientModal');
    modal.style.display = 'block';
    // Drag by the header only (so clicks on the tick boxes never move it),
    // to uncover either map.
    document.getElementById('orientModalHeader').onmousedown = function (e) {
      e.preventDefault();
      const startX = e.clientX - modal.offsetLeft, startY = e.clientY - modal.offsetTop;
      document.onmousemove = function (ev) {
        modal.style.left = (ev.clientX - startX) + 'px';
        modal.style.top = Math.max(0, ev.clientY - startY) + 'px';
      };
      document.onmouseup = function () { document.onmousemove = null; document.onmouseup = null; };
    };
    const finish = function (keep) {
      modal.style.display = 'none';
      sketchHL.remove();
      baseHL.remove();
      resolve(keep);
    };
    document.getElementById('orientApplyBtn').onclick = function () {
      const keep = [];
      list.querySelectorAll('.orientCheck').forEach(function (c) { if (!c.checked) keep.push(c.dataset.sid); });
      finish(keep);
    };
    document.getElementById('orientKeepBtn').onclick = function () { finish(flipped.slice()); };
    document.getElementById('orientCloseBtn').onclick = function () { finish(flipped.slice()); };
  });
}


function callApplyValidate(selectedSnapGroups, selectedMergeGroups, type, routeArray) {

  if (type === "metric") {

    return $.ajax({   // ✅ RETURN
      headers: { "X-CSRFToken": $.cookie("csrftoken") },
      url: `${baseUrl}/validation/validate/`,
      type: 'POST',
      data: {
        type: "metric",
        metricdata: JSON.stringify(drawnItems.toGeoJSON()),
        route: JSON.stringify(routeArray),
        action: 'apply',
        merge: JSON.stringify(selectedMergeGroups),
        snap: JSON.stringify(selectedSnapGroups)
      }
    }).then(function (response) {

      console.log("success", response);

      // ✅ Run sync code AFTER ajax
      aftersuccessfulvalidationmetric(response.modifiedStreets);

      return response; // optional, but useful
    });

  }


  if (type === "sketch") {
    return $.ajax({   // ✅ RETURN
      headers: { "X-CSRFToken": $.cookie("csrftoken") },
      url: `${baseUrl}/validation/validate/`,
      type: 'POST',
      data: {
        type: "sketch",
        sketchdata: JSON.stringify(drawnSketchItems.toGeoJSON()),
        action: 'apply',
        route: JSON.stringify(routeArray),
        merge: JSON.stringify(selectedMergeGroups),
        snap: JSON.stringify(selectedSnapGroups),
        alignment: JSON.stringify(alignmentArraySingleMap),
        // lets validation draw aligned streets in the base map's direction
        basedata: JSON.stringify(drawnItems ? drawnItems.toGeoJSON() : {features: []})
      }
    }).then(async function (response) {
      // The validation service reversed aligned streets drawn opposite to
      // their base street. Let the user keep any of them as drawn: those
      // are flipped back here, before the sketch map is rebuilt.
      if (response.orientation && response.orientation.flipped.length) {
        const keep = await confirmStreetReversal(response);
        if (keep.length) {
          response.modifiedStreets.features.forEach(function (f) {
            if (keep.includes(f.properties.sid) && f.geometry.type === 'LineString') {
              f.geometry.coordinates.reverse();
            }
          });
        }
        console.log('Streets reversed to match the base map:',
                    response.orientation.flipped.filter(s => !keep.includes(s)),
                    'kept as drawn:', keep);
      }

      aftersuccessfulvalidationsketch(response);

      return response;
    });

  }

}



function aftersuccessfulvalidationmetric(response){
baseMapUnsaved = false;
if (drawnItems != null) {
                        layerGroupBasemap.removeLayer(drawnItems);
                     }
                    drawnItems = L.geoJSON(response);
                    drawnItems.addTo(layerGroupBasemap);
                    styleLayers();
                    drawnItems.eachLayer(function(blayer){
                        blayer.off('click');
                    });

                    if (addedClickBase == false){
                        addClickBase();
                    }
                    $( "#marked" ).prop( "checked", true );
                    $( "#marked" ).prop( "disabled", false );
                    baseMap.pm.disableDraw();
                    // Hiding the toolbar does not switch its tools off: without
                    // this, a click on a base feature while aligning erases it.
                    baseMap.pm.disableGlobalRemovalMode();
                    baseMap.pm.disableGlobalEditMode();
                    baseMap.pm.disableGlobalDragMode();
                    baseMap.pm.removeControls();
                    drawnItems.setStyle({opacity:1});


                    baseMap.removeControl(routeButton);
                    baseMap.removeControl(multibuildingButton);

                    allOriginalSketchMaps[baseMaptitle] = drawnItems;
}


function aftersuccessfulvalidationsketch(response){
if (drawnSketchItems != null) {
                    sketchMap.removeLayer(drawnSketchItems);
                 }
                drawnSketchItems = L.geoJSON(response.modifiedStreets, {
                    pointToLayer: function(feature, latlng) {
                    return L.circleMarker(latlng);
                }
                });
               allOriginalSketchMaps[sketchMaptitle] = drawnSketchItems;
               sketchOriginalLayer.clearLayers();
               sketchOriginalLayer.addLayer(drawnSketchItems);
               // If the previous drawnSketchItems had been added directly to sketchMap
               // (e.g. via the "first-time" path at line 1054), then sketchOriginalLayer
               // was never on the map and the new features would render invisibly.
               // Mirror the thumbnail-click guard so the group is guaranteed on the map.
               if (sketchMap && !sketchMap.hasLayer(sketchOriginalLayer)) {
                   sketchOriginalLayer.addTo(sketchMap);
               }

                styleLayers();
                hoverfunction();

                // Re-bind permanent tooltips on the fresh layers if the label
                // button was showing labels before Save. The button's current
                // state is 'label-invisible' when labels are on screen (its
                // NEXT click would hide them).
                try {
                    if (labelButtonSketchMap
                        && typeof labelButtonSketchMap.state === 'function'
                        && labelButtonSketchMap.state() === 'label-invisible') {
                        drawnSketchItems.eachLayer(function(slayer){
                            var label = slayer.feature.properties.gen_id
                                || slayer.feature.properties.sid
                                || String(slayer.feature.properties.id);
                            slayer.bindTooltip(label, {permanent:true});
                        });
                    }
                } catch (e) {
                    console.warn("label rebind skipped:", e);
                }

                BooleanEditSketchMode = false;
                delete unsavedSketchMaps[sketchMaptitle];
                alignmentArraySingleMap = response.updated_alignment;
                saveSketchMap();
}


function makeModalMovable(modalId) {
    const modal = document.getElementById(modalId);

    let mouseX = 0, mouseY = 0;
    let modalX = 0, modalY = 0;

    modal.onmousedown = dragMouseDown;

    function dragMouseDown(e) {
        e.preventDefault();

        mouseX = e.clientX;
        mouseY = e.clientY;

        document.onmouseup = stopDragging;
        document.onmousemove = drag;
    }

    function drag(e) {
        e.preventDefault();

        const dx = e.clientX - mouseX;
        const dy = e.clientY - mouseY;

        mouseX = e.clientX;
        mouseY = e.clientY;

        modal.style.top = (modal.offsetTop + dy) + "px";
        modal.style.left = (modal.offsetLeft + dx) + "px";
    }

    function stopDragging() {
        document.onmouseup = null;
        document.onmousemove = null;
    }
}








function addClickBase(){
drawnItems.eachLayer(function(blayer){
        // [debug] warn if this layer already has click listeners before we add another
        var __existing = (blayer._events && blayer._events.click) ? blayer._events.click.length : 0;
        if (__existing > 0) {
            console.warn("[addClickBase] existing click handlers on id",
                blayer.feature.properties.id, "=", __existing);
        }
        blayer.on('click',function(e){
        // [debug] log every base click so we can trace alignBaseID
        console.log("[base click]",
            "id:", blayer.feature.properties.id,
            "wasSelected:", blayer.feature.properties.selected);
        if(blayer.feature.properties.selected==false){
            blayer.feature.properties.selected=true;
            alignBaseID.push(blayer.feature.properties.id);
            baseOtypearray[blayer.feature.properties.id]=blayer.feature.properties.otype;
            styleLayers();
        }
        else{
            blayer.feature.properties.selected = false;
            alignBaseID= alignBaseID.filter(function(item) {
                return item !== blayer.feature.properties.id;
            })
            delete baseOtypearray[blayer.feature.properties.id];
            styleLayers();
        }
        console.log("[base click] alignBaseID after:", JSON.stringify(alignBaseID));
    });
    });

    addedClickBase = true;
}


   var switchingSketchMap = false;   // a save before switching is still running
   $('.thumbnail').click(async function(e){

   if (switchingSketchMap) return;

   // Leaving a sketch map with unsaved edits: save it with the normal check
   // first, while it is still on screen. If the pop-up is closed, stay on it.
   if (BooleanEditSketchMode == true && sketchMaptitle && drawnSketchItems
       && unsavedSketchMaps[sketchMaptitle]) {
     switchingSketchMap = true;
     try {
       await saveSMHandler();
     } catch (err) {
       if (err === "User closed preview modal") {
         alert("The sketch map " + sketchMaptitle + " was not saved, so it is still open.\n" +
               "Click Save Sketchmap, or click Submit in the pop-up with nothing ticked " +
               "to save it as drawn.");
         return;
       }
       // The check itself failed (e.g. the validation service is down).
       if (!confirm("The sketch map " + sketchMaptitle + " could not be checked:\n" +
                    (typeof __describeError === 'function' ? __describeError(err) : err) +
                    "\n\nClick OK to switch anyway (your edits are kept but not checked), " +
                    "or Cancel to stay on it.")) {
         return;
       }
       saveSketchMap();
     } finally {
       switchingSketchMap = false;
     }
   } else if (BooleanEditSketchMode == true){
   saveSketchMap();
   }

   addedClickSketch = false;

     $('#slider').prop('checked', true);
     sketchOverviewActive = false;   // .prop() does not fire the #slider change handler

        if (sketchMap != null) {
            sketchMap.remove();
        }
        var image = new Image();
        image.src = $(e.target).attr('src');

        sketchMap = new L.map('sketchimagemap', {
            crs: L.CRS.Simple
        });
        sketchMap.getContainer().focus = ()=>{};
        ensureTopPanes(sketchMap);

        var bounds = [[0, 0], [600, 850]];
        var SMLoaded = new L.imageOverlay(image.src,bounds);
        SMLoaded.addTo(sketchMap);
        sketchMap.fitBounds(bounds);
        layerGroup_junctions_sm.addTo(sketchMap);
        enableDefaultArrows(sketchMap);
        var layerControl = new L.Control.Layers(null, {
             "Original Sketch Map": sketchOriginalLayer,
            "Generalized_ids": sketchProcessedLayer,
            "Linear Ordering": linearOrdering,
            'Junctions' : layerGroup_junctions_sm,
            'OPRA angles': opraLayerSM,
            "GMDA 8-point MBR": layerGroup_gmdaMbr_sm,
            "BDR 8-point MBR": layerGroup_bdrMbr_sm
        }).addTo(sketchMap);

        sketchMaptitle = $(e.target).parent().attr("data-original-title");
        // Show this sketch map's OPRA angles (base and sketch side).
        if (typeof renderOPRA === 'function') renderOPRA();
        // Reload junction points for the newly selected sketchmap
        layerGroup_junctions_sm.clearLayers();
        if (typeof junctionGeoJsonPerSketchmap !== 'undefined' && junctionGeoJsonPerSketchmap[sketchMaptitle]) {
            L.geoJSON(junctionGeoJsonPerSketchmap[sketchMaptitle], {
                pointToLayer: function(feature, latlng) {
                    return L.circleMarker(latlng, {
                        pane: 'junctionPane',
                        radius: feature.properties.matched ? 7 : 5,
                        fillColor: feature.properties.matched ? '#00ff40' : '#059318',
                        color: '#ffffff',
                        weight: 1.5,
                        fillOpacity: 0.85
                    });
                },
                onEachFeature: function(feature, layer) {
                    layer.bindTooltip(
                        '<b>Junction:</b> ' + feature.properties.junc_id +
                        '<br><b>Lines:</b> ' + feature.properties.line_ids.join(', ') +
                        '<br><b>Matched:</b> ' + (feature.properties.matched ? 'Yes' : 'No'),
                        { permanent: false, direction: 'auto' }
                    );
                }
            }).addTo(layerGroup_junctions_sm);
        }

        if (typeof renderMbrLayers === 'function' && sketchMaptitle) {
            renderMbrLayers(sketchMaptitle);
        }
        // Base map junctions of this sketch map only.
        if (typeof renderBaseJunctions === 'function') renderBaseJunctions();

        // Drop the previous sketch map's results from the base map. This sketch
        // map's are added further down, if it has any; one without results (not
        // analysed, failed, or no features yet) must not show another's.
        layerGroupBasemapGen.clearLayers();
        layerGroupOnRoute.clearLayers();
        layerGroupStreetPos.clearLayers();

        console.log("THUMBNAIL CLICKED:",sketchMaptitle);
        labelButtonSketchMap.addTo(sketchMap);
            sketchOriginalLayer.clearLayers();
            sketchProcessedLayer.clearLayers();
            if (allProcessedSketchMaps.hasOwnProperty(sketchMaptitle)) {
    sketchProcessedLayer.addLayer(
        allProcessedSketchMaps[sketchMaptitle]
    );
}
        if(allOriginalSketchMaps.hasOwnProperty(sketchMaptitle)){
            drawnSketchItems = allOriginalSketchMaps[sketchMaptitle];
            console.log(
    "ADDING ORIGINAL LAYER:",
    sketchMaptitle,
    drawnSketchItems
);
                    sketchOriginalLayer.addLayer(drawnSketchItems);
                   if (!sketchMap.hasLayer(sketchOriginalLayer)) {
                        sketchOriginalLayer.addTo(sketchMap);
                   }
            (!(sketchMaptitle in AlignmentArray))
            if (!(sketchMaptitle in AlignmentArray)){
                checkAlignnum = 1;
                alignmentArraySingleMap={};
         var idArray = Object.values(drawnSketchItems.toGeoJSON().features).map((item) => item.properties.id);
         // Math.max.apply(Math, []) returns -Infinity; guard so a freshly
         // uploaded (feature-less) sketchmap doesn't leave id at -Infinity
         // and produce "S-Infinity" sids on the next pm:create.
         id = idArray.length > 0 ? Math.max.apply(Math, idArray) : 0;
                drawnSketchItems.eachLayer(function(slayer){
                    slayer.feature.properties.selected = false;
                    slayer.feature.properties.aligned = false;
                    slayer.feature.properties.isRoute = null;
                    if (slayer.feature.properties.group){
                        delete slayer.feature.properties.group;
                        delete slayer.feature.properties.groupID;
                    }
                    });
                drawnItems.eachLayer(function(blayer){
                    blayer.feature.properties.selected=false;
                    blayer.feature.properties.aligned=false;
                    if (blayer.feature.properties.group){
                        delete blayer.feature.properties.group;
                        delete blayer.feature.properties.groupID;
                    }
             if (blayer.feature.properties.missing){
                delete blayer.feature.properties.missing;
             }

        });
        styleLayers();
        }
        else{
            checkAlignnum = AlignmentArray[sketchMaptitle].checkAlignnum;
            alignmentArraySingleMap=AlignmentArray[sketchMaptitle];
         var idArray = Object.values(drawnSketchItems.toGeoJSON().features).map((item) => item.properties.id);
         // Same guard as the other thumbnail branch above.
         id = idArray.length > 0 ? Math.max.apply(Math, idArray) : 0;
             drawnSketchItems.eachLayer(function(slayer){
                  delete slayer.feature.properties.group;
                  delete slayer.feature.properties.groupID;
                $.each(alignmentArraySingleMap, function(i, item) {
                    if(alignmentArraySingleMap[i].genType == "Abstraction to show existence"){
                        if((alignmentArraySingleMap[i].SketchAlign[0]).includes(slayer.feature.properties.sid)){
                             slayer.feature.properties.group = true ;
                             slayer.feature.properties.groupID = i;
                        }
                }
                });
            });

            drawnItems.eachLayer(function(blayer){
                  delete blayer.feature.properties.group;
                  delete blayer.feature.properties.groupID;
                $.each(alignmentArraySingleMap, function(i, item) {
                    if(alignmentArraySingleMap[i].genType == "Abstraction to show existence"){
                        if((alignmentArraySingleMap[i].BaseAlign[0]).includes(blayer.feature.properties.id)){
                             blayer.feature.properties.group = true ;
                             blayer.feature.properties.groupID = i;
                        }
                }
                });
            });
         }


        restoreBaseAlignment(alignmentArraySingleMap);
        styleLayers();

        // (The three layers were cleared above, before this sketch map's are added.)
        if (allGenBaseMap[sketchMaptitle] != null){
            genbasemap = allGenBaseMap[sketchMaptitle].addTo(layerGroupBasemapGen);
            GenStyleLayers(genbasemap);
            if (allOnRouteLayer[sketchMaptitle] != null) {
                allOnRouteLayer[sketchMaptitle].addTo(layerGroupOnRoute);
            }
            if (allStreetPosLayer[sketchMaptitle] != null) {
                allStreetPosLayer[sketchMaptitle].addTo(layerGroupStreetPos);
            }
         }
        }
        else{
        drawnSketchItems = new L.geoJson().addTo(sketchMap);
        alignmentArraySingleMap={};
        drawnItems.eachLayer(function(blayer){
            blayer.feature.properties.selected=false;
            blayer.feature.properties.aligned=false;
            if (blayer.feature.properties.missing){
                delete blayer.feature.properties.missing;
            }
            if (blayer.feature.properties.group){
                delete blayer.feature.properties.group;
                delete blayer.feature.properties.groupID;
             }
        });
        styleLayers();
        id = -1;
        checkAlignnum = 1;
        }


   });



    $('#drawSM').click(function(){

    BooleanEditSketchMode = true;
    if (sketchMaptitle) unsavedSketchMaps[sketchMaptitle] = true;

    if (addedClickBase == false){
           addClickBase();
    }


    if (addedClickSketch == false){
        drawnSketchItems.eachLayer(function(slayer){
        slayer.off('click');
        });
         drawnSketchItems.eachLayer(function(slayer){
                 slayer.on('click', function (e) {
                    clickFunctionforSketch(e.target);
                });
            });


    }
        sketchMap.pm.addControls({
            position: 'topleft',
            drawCircle: false,
            drawRectangle:false,
            drawMarker:false,
            drawCircleMarker:true,
            drawText:false,
            dragMode:false,
            rotateMode:false,
            cutPolygon:false,
            snappingOption:true
    });

    sketchMap.pm.setGlobalOptions({

              snappable: true,
              snapDistance: 20,
              snapSegment: true,
              snapMiddle: true,

            preventMarkerRemoval: false,
            continueDrawing: false,
            pathOptions:{
                opacity:0.7,
                weight: 5,
                color: "#e8913a",
                radius: 5,
                dashArray: [5, 5],
                },
            templineStyle: {
                color: "#e8913a",
                dashArray: [5, 5],
             },
            hintlineStyle: {
                color: "#e8913a",
                dashArray: [5, 5],
            }
        });

const sketchActions = [];
sketchMap.pm.Toolbar.changeActionsOfControl('Polygon', sketchActions);
sketchMap.pm.Toolbar.changeActionsOfControl('Polyline', sketchActions);
sketchMap.pm.Toolbar.changeActionsOfControl('CircleMarker', sketchActions);

          sketchMap.on('pm:drawstart', function (e) {
            drawnSketchItems.eachLayer(function(slayer){
                slayer.off('click');
            });
        });

        sketchMap.on('pm:create', function (event) {
                       id=id+1;
            var layer = event.layer;

            layer.options.pmIgnore = false; // If the layer is a LayerGroup / FeatureGroup / GeoJSON this line is needed too
            layer.options.snapIgnore= false;
            L.PM.reInitLayer(layer);

            var feature = layer.feature = layer.feature || {}; // Initialize feature
            feature.type = feature.type || "Feature"; // Initialize feature.type
            var props = feature.properties = feature.properties || {}; // Initialize feature.properties
            props.id = id;
            props.sid= 'S' + id;
            props.isRoute = null;
             if(event.shape == "Polygon"){
    props.feat_type = "Landmark"
    }
    else{
    props.feat_type = null;}
            props.selected = false;
            props.aligned = false;
            props.otype = event.shape;
            drawnSketchItems.addLayer(layer);
     });


       sketchMap.on('pm:drawend', function (e) {
            drawnSketchItems.eachLayer(function(slayer){
                 slayer.on('click', function (e) {
                    clickFunctionforSketch(e.target);
                });
            });
        });

        sketchMap.on('pm:remove', function (e) {
            removeAlignment([e.layer.feature.properties.sid]);
            alignSketchID = [];
            alignBaseID = [];
            sketchOtypearray = [];
            baseOtypearray = [];
            drawnSketchItems.removeLayer(e.layer);
        });



    });



    function clickFunctionforSketch(layer){
         if(layer.feature.properties.selected==false){
            layer.feature.properties.selected = true;
            alignSketchID.push(layer.feature.properties.sid);
            sketchOtypearray[layer.feature.properties.sid]=layer.feature.properties.otype;
            styleLayers();
            }
        else{
            layer.feature.properties.selected = false;
            alignSketchID= alignSketchID.filter(function(item) {
                return item !== layer.feature.properties.sid;
            });
            delete sketchOtypearray[layer.feature.properties.sid];
            styleLayers();
        }

    addedClickSketch = true;

    }

function getActiveSketchLayer() {

    if (
        sketchMap?.hasLayer(sketchProcessedLayer) &&
        allProcessedSketchMaps[sketchMaptitle]
    ) {
        return allProcessedSketchMaps[sketchMaptitle];
    }

    return drawnSketchItems;
}

function findAlignmentConflicts(baseIDs, sketchIDs){

    const conflicts = [];

    for(const key in alignmentArraySingleMap){

        const a = alignmentArraySingleMap[key];

        const baseConflict =
            a.BaseAlign?.[0]?.some(id =>
                baseIDs.includes(id)
            );

        const sketchConflict =
            a.SketchAlign?.[0]?.some(id =>
                sketchIDs.includes(id)
            );

        if(baseConflict || sketchConflict){

            conflicts.push({
                key,
                alignment: a
            });
        }
    }

    return conflicts;
}


function getSelectedFeatures(ids, isSketch){

    const features = [];

    const layerGroup =
        isSketch
        ? drawnSketchItems
        : drawnItems;

    layerGroup.eachLayer(function(layer){

        const id = isSketch
            ? layer.feature.properties.sid
            : layer.feature.properties.id;

        if(ids.includes(id)){

            const gj = layer.toGeoJSON();

            if(gj.geometry.type === "LineString"){

                features.push({
                    id,
                    feature: gj
                });
            }
        }
    });

    return features;
}



function isConnectedNetwork(features){

    if(features.length === 0){
        return {
            connected: true,
            groups: []
        };
    }

    const visited = new Set();
    const groups = [];

    for(let start = 0; start < features.length; start++){

        if(visited.has(start)){
            continue;
        }

        const stack = [start];
        const component = [];

        visited.add(start);

        while(stack.length){

            const current = stack.pop();

            component.push(current);

            for(let i = 0; i < features.length; i++){

                if(
                    visited.has(i) ||
                    i === current
                ){
                    continue;
                }

                const intersections =
                    turf.lineIntersect(
                        features[current],
                        features[i]
                    );

                if(intersections.features.length > 0){

                    visited.add(i);
                    stack.push(i);
                }
            }
        }

        groups.push(component);
    }

    return {
        connected: groups.length <= 1,
        groups
    };
}


function showConnectivityModal(connectivity){

    const baseGroupsHtml =
        connectivity.baseGroups
            ?.map(g => `[${g.join(", ")}]`)
            .join("<br>") || "-";

    const sketchGroupsHtml =
        connectivity.sketchGroups
            ?.map(g => `[${g.join(", ")}]`)
            .join("<br>") || "-";

    document.getElementById(
        "baseConnectivityStatus"
    ).innerHTML = `
        ${
            connectivity.baseConnected
            ? '<span class="status-connected">✓ Connected</span>'
            : '<span class="status-disconnected">✗ Disconnected</span>'
        }
        <div class="connectivity-groups">
            ${baseGroupsHtml}
        </div>
    `;

    document.getElementById(
        "sketchConnectivityStatus"
    ).innerHTML = `
        ${
            connectivity.sketchConnected
            ? '<span class="status-connected">✓ Connected</span>'
            : '<span class="status-disconnected">✗ Disconnected</span>'
        }
        <div class="connectivity-groups">
            ${sketchGroupsHtml}
        </div>
    `;

    document.getElementById(
        "connectivityModal"
    ).style.display = "block";

    makeModalMovable("connectivityModal");

    return new Promise(resolve => {

        document.getElementById(
            "connectivityContinueBtn"
        ).onclick = () => {

            document.getElementById(
                "connectivityModal"
            ).style.display = "none";

            resolve(true);
        };

        document.getElementById(
            "connectivityCancelBtn"
        ).onclick = () => {

            document.getElementById(
                "connectivityModal"
            ).style.display = "none";

            resolve(false);
        };

        const closeBtn =
            document.getElementById(
                "connectivityCloseBtn"
            );

        if(closeBtn){

            closeBtn.onclick = () => {

                document.getElementById(
                    "connectivityModal"
                ).style.display = "none";

                resolve(false);
            };
        }
    });
}



function checkConnectivityMismatch(
    baseIDs,
    sketchIDs
){

    const baseFeatures =
        getSelectedFeatures(
            baseIDs,
            false
        );

    const sketchFeatures =
        getSelectedFeatures(
            sketchIDs,
            true
        );

    const baseResult =
        isConnectedNetwork(
            baseFeatures.map(f => f.feature)
        );

    const sketchResult =
        isConnectedNetwork(
            sketchFeatures.map(f => f.feature)
        );

    const baseGroups =
        baseResult.groups.map(group =>
            group.map(idx =>
                baseFeatures[idx].id
            )
        );

    const sketchGroups =
        sketchResult.groups.map(group =>
            group.map(idx =>
                sketchFeatures[idx].id
            )
        );

    return {

        mismatch:
            baseResult.connected !==
            sketchResult.connected,

        baseConnected:
            baseResult.connected,

        sketchConnected:
            sketchResult.connected,

        baseGroups,

        sketchGroups
    };
}





    // Feature types that can be aligned together, matching what
    // predictGeneralization and the generalization service can handle:
    // streets with streets, buildings with buildings, or sketch dots with
    // base buildings (Collapse). Returns a message when the selection is
    // not allowed, null when it is. Runs before anything is marked aligned.
    function alignmentTypeProblem(sketchtype, basetype) {
        var names = { Line: 'street', Polygon: 'building', CircleMarker: 'dot' };
        var sk = Array.from(new Set(Object.values(sketchtype || {})));
        var bs = Array.from(new Set(Object.values(basetype || {})));
        if (sk.length === 0 || bs.length === 0) return null;   // left to the existing checks
        var label = function (types) {
            return types.map(function (t) { return names[t] || t; }).join(' + ');
        };
        if (sk.length === 1 && bs.length === 1) {
            if (sk[0] === bs[0] && (sk[0] === 'Line' || sk[0] === 'Polygon')) return null;
            if (sk[0] === 'CircleMarker' && bs[0] === 'Polygon') return null;
        }
        if (sk.indexOf('CircleMarker') !== -1) {
            return 'Dots can only be aligned to base buildings, and not together with ' +
                   'sketch streets or buildings.\n\n' +
                   'Selected: sketch ' + label(sk) + ', base ' + label(bs) + '.';
        }
        return 'These features cannot be aligned: sketch ' + label(sk) +
               ' with base ' + label(bs) + '.\n\n' +
               'Align streets with streets, buildings with buildings, or dots with buildings.';
    }

    $('#alignbutton').click(async function(){

    // Feature types first: a blocked selection is left as it is and
    // nothing is marked aligned.
    var typeProblem = alignmentTypeProblem(sketchOtypearray, baseOtypearray);
    if (typeProblem) {
        alert('Cannot align.\n\n' + typeProblem);
        return;
    }

    // [debug] snapshot selection state right before conflict / connectivity checks
    console.log("[align click]",
        "alignBaseID:", JSON.stringify(alignBaseID),
        "alignSketchID:", JSON.stringify(alignSketchID));

    const conflicts =
        findAlignmentConflicts(
            alignBaseID,
            alignSketchID
        );

    const connectivity =
        checkConnectivityMismatch(
            alignBaseID,
            alignSketchID
        );

    if(conflicts.length){

        showAlignmentConflictModal(
            conflicts
        );

        return;
    }

    if(connectivity.mismatch){

    const proceed =
        await showConnectivityModal(
            connectivity
        );

    if(!proceed){
        return;
    }
}

    performAlignment();
    });

function removeAlignmentByKey(key) {

    const alignment = alignmentArraySingleMap[key];

    if (!alignment) {
        return;
    }

    const baseIDs = alignment.BaseAlign?.[0] || [];
    const sketchIDs = alignment.SketchAlign?.[0] || [];

    // Reset sketch features
    drawnSketchItems.eachLayer(function (slayer) {

        if (sketchIDs.includes(slayer.feature.properties.sid)) {

            slayer.feature.properties.aligned = false;
            slayer.feature.properties.selected = false;

            delete slayer.feature.properties.group;
            delete slayer.feature.properties.groupID;

            slayer.feature.properties.isRoute = null;
            delete slayer.feature.properties.SketchRouteSeqOrder;
        }
    });

    // Reset base features
    drawnItems.eachLayer(function (blayer) {

        if (baseIDs.includes(blayer.feature.properties.id)) {

            blayer.feature.properties.aligned = false;
            blayer.feature.properties.selected = false;

            delete blayer.feature.properties.group;
            delete blayer.feature.properties.groupID;
        }
    });

    delete alignmentArraySingleMap[key];

    styleLayers();
}



function performAlignment(){
        drawnItems.eachLayer(function(blayer){
        if (alignBaseID.includes(blayer.feature.properties.id)){
        blayer.feature.properties.aligned = true;
        blayer.feature.properties.selected = false;
        styleLayers();
        if (blayer.feature.properties.isRoute == "Yes"){
            drawnSketchItems.eachLayer(function(slayer){
                if (alignSketchID.includes(slayer.feature.properties.sid)){
                slayer.feature.properties.isRoute = "Yes";
                slayer.feature.properties.SketchRouteSeqOrder = blayer.feature.properties.RouteSeqOrder;
              }

            });
        }
        }
        });
        drawnSketchItems.eachLayer(function(slayer){
        if (alignSketchID.includes(slayer.feature.properties.sid)){
        slayer.feature.properties.aligned = true;
        slayer.feature.properties.selected = false;
        styleLayers();
        }
        });

        align(alignBaseID,alignSketchID,checkAlignnum,sketchOtypearray,baseOtypearray);
        checkAlignnum=checkAlignnum+1;

}

function showAlignmentConflictModal(conflicts){

    let html = "";

    conflicts.forEach(c => {

        html += `
            <div class="modal_val_row">
                Alignment #${c.key}<br>
                Base: [${c.alignment.BaseAlign?.[0]?.join(",")}]
                Sketch: [${c.alignment.SketchAlign?.[0]?.join(",")}]
            </div>
        `;
    });

    document.getElementById("alignmentConflictList")
        .innerHTML = html;

    document.getElementById("alignmentModal")
        .style.display = "block";

     makeModalMovable(
        "alignmentModal"
    );

    window.currentAlignmentConflicts =
        conflicts;
}

document.getElementById("keepNewBtn").onclick = async function(){

    const conflicts =
        window.currentAlignmentConflicts;

    // Check connectivity FIRST using the current selection
    const connectivity =
        checkConnectivityMismatch(
            alignBaseID,
            alignSketchID
        );

    if (connectivity.mismatch) {

        const proceed =
            await showConnectivityModal(
                connectivity
            );

        if (!proceed) {
            return; // keep old alignment intact
        }
    }

    // User accepted → now remove old alignment(s)
    conflicts.forEach(c => {
        removeAlignmentByKey(c.key);
    });

    document.getElementById(
        "alignmentModal"
    ).style.display = "none";

    performAlignment();
};



document.getElementById(
    "keepOldBtn"
).onclick = function(){

    document.getElementById(
        "alignmentModal"
    ).style.display = "none";

   drawnItems.eachLayer(function(blayer){
    blayer.feature.properties.selected = false;
});

drawnSketchItems.eachLayer(function(slayer){
    slayer.feature.properties.selected = false;
});

alignBaseID = [];
alignSketchID = [];
sketchOtypearray = {};
baseOtypearray = {};

styleLayers();
};

document.getElementById(
    "mergeAlignmentBtn"
).onclick = async function(){

    const conflicts =
        window.currentAlignmentConflicts;

    let mergedBase =
        [...alignBaseID];

    let mergedSketch =
        [...alignSketchID];

    conflicts.forEach(c => {

        mergedBase.push(
            ...(c.alignment.BaseAlign?.[0] || [])
        );

        mergedSketch.push(
            ...(c.alignment.SketchAlign?.[0] || [])
        );
    });

    mergedBase =
        [...new Set(mergedBase)];

    mergedSketch =
        [...new Set(mergedSketch)];

const connectivity =
    checkConnectivityMismatch(
        mergedBase,
        mergedSketch
    );

if (connectivity.mismatch) {

    const proceed =
        await showConnectivityModal(
            connectivity
        );

    if (!proceed) {
        return; // keep existing alignments intact
    }
}




    conflicts.forEach(c => {

        removeAlignmentByKey(c.key);

    });
drawnItems.eachLayer(function(blayer){
    if (mergedBase.includes(blayer.feature.properties.id)){
        blayer.feature.properties.aligned = true;
        blayer.feature.properties.selected = false;
    }
});

drawnSketchItems.eachLayer(function(slayer){
    if (mergedSketch.includes(slayer.feature.properties.sid)){
        slayer.feature.properties.aligned = true;
        slayer.feature.properties.selected = false;
    }
});

    align(
        mergedBase,
        mergedSketch,
        checkAlignnum,
        buildTypeMap(
            mergedSketch,
            true
        ),
        buildTypeMap(
            mergedBase,
            false
        )
    );

    checkAlignnum++;

    document.getElementById(
        "alignmentModal"
    ).style.display = "none";

    styleLayers();
};


function buildTypeMap(ids, isSketch){

    const result = {};

    const source =
        isSketch
        ? drawnSketchItems
        : drawnItems;

    source.eachLayer(function(layer){

        const id = isSketch
            ? layer.feature.properties.sid
            : layer.feature.properties.id;

        if(ids.includes(id)){

            result[id] =
                layer.feature.properties.otype;
        }
    });

    return result;
}


    function align(BID,SID,num,sketchtype,basetype){
       var degreeOfGeneralization;
       var BaseAlign={};
       var SketchAlign={};
            BaseAlign[0]=BID;
            SketchAlign[0]=SID;
       degreeOfGeneralization=(BID.length - SID.length)/BID.length;
       var genType;
       (async () => {
          genType = await predictGeneralization(sketchtype,basetype);
          if(genType!= "Generalization Not possible") {
          alignmentArraySingleMap[num]={BaseAlign,SketchAlign,genType,degreeOfGeneralization};
          }
          if(genType == "Abstraction to show existence"){
                drawnItems.eachLayer(function(blayer){
                       if(BID.includes(blayer.feature.properties.id)){
                            blayer.feature.properties.group = true;
                            blayer.feature.properties.groupID = num;
                       }
                });

                drawnSketchItems.eachLayer(function(slayer){
                       if(SID.includes(slayer.feature.properties.sid)){
                            slayer.feature.properties.group = true;
                            slayer.feature.properties.groupID = num;
                       }
                });
             }
        })()

       alignBaseID=[];
       alignSketchID=[];
       sketchOtypearray = {};
       baseOtypearray = {};
       hoverfunction();
    }



function hoverfunction() {

    drawnSketchItems.eachLayer(function (slayer) {

        // Remove previously attached handlers
        if (slayer._alignmentHoverHandler) {
            slayer.off('mouseover', slayer._alignmentHoverHandler);
        }

        if (slayer._alignmentMouseOutHandler) {
            slayer.off('mouseout', slayer._alignmentMouseOutHandler);
        }

        slayer._alignmentHoverHandler = function () {

            console.count("SM hover");

            if (slayer.feature.properties.aligned === true) {

                let hoverarray = [];

                for (let i in alignmentArraySingleMap) {

                    if (
                        alignmentArraySingleMap[i].SketchAlign[0]
                            .includes(slayer.feature.properties.sid)
                    ) {

                        hoverarray.push(
                            alignmentArraySingleMap[i].BaseAlign[0]
                        );

                        hoverarray.push(
                            alignmentArraySingleMap[i].SketchAlign[0]
                        );

                        break;
                    }
                }

                changestyleOnHover(hoverarray);
            }
        };

        slayer._alignmentMouseOutHandler = function () {
            hoverarray = [];
            styleLayers();
        };

        slayer.on('mouseover', slayer._alignmentHoverHandler);
        slayer.on('mouseout', slayer._alignmentMouseOutHandler);
    });
}


  function predictGeneralization(sketchtype,basetype){
        if (checktype(sketchtype,basetype)){
            switch (sketchtype[Object.keys(sketchtype)[0]]){
                case "Line":
                    switch (checkgroupalign(sketchtype,basetype)){
                        case "one-one":
                            return "No generalization";
                            break;
                        case "one-many":
                            return predictGenSingleLine(sketchtype,basetype);
                            break;
                        case "many-many":
                            return "Abstraction to show existence";
                            break;
                        case "two-one":
                            return "Abstraction to show existence - street stub";
                            break;
                    }
                    break;
                case "Polygon":
                    switch (checkgroupalign(sketchtype,basetype)){
                        case "one-one":
                            return "No generalization";
                            break;
                        case "one-many":
                            return "Amalgamation";
                            break;
                        case "many-many":
                            return "Abstraction to show existence";
                            break;
                    }
                    break;
            }

        }
        else if(sketchtype[Object.keys(sketchtype)[0]]=="CircleMarker" || basetype[Object.keys(basetype)[0]]=="CircleMarker"){
            return "Collapse";
        }
        else{
        alert("Error Cannot Align :Basemap feature type is different from sketchmap feature type");
        return "Generalization Not possible"
        }
    }

    function checktype(sketchtype,basetype){
     const allOtype = {...sketchtype,...basetype}
     return new Set(Object.values(allOtype)).size === 1;
    }

    function checkgroupalign(sketchtype,basetype){
        if (Object.keys(sketchtype).length == 1 && Object.keys(basetype).length==1){
            return "one-one";
        }
        if (Object.keys(sketchtype).length == 1 && Object.keys(basetype).length > 1){
            return "one-many";
        }
        if(Object.keys(sketchtype).length > 1 && Object.keys(basetype).length>1){
            return "many-many";
        }
        if(Object.keys(sketchtype).length == 2 && Object.keys(basetype).length == 1){
            return "two-one";
        }
    }


    function changestyleOnHover(Array){
    Array=Array.flat();
     drawnItems.eachLayer(function(blayer){
     for (i in Array){
        if (blayer.feature.properties.id==Array[i]){
                blayer.setStyle({
            color: 'blue'   //or whatever style you wish to use;
        });
        }
    }

     });
     drawnSketchItems.eachLayer(function(slayer){
     for (i in Array){
        if (slayer.feature.properties.sid==Array[i]){
            slayer.setStyle({
            color: 'blue'   //or whatever style you wish to use;
        });
        }
    }
   });

    }


   function saveSketchMap(){
    console.log("calledSave");
     if (sketchMap){
        // Switch the editing tools off too, not just hide the toolbar
        // (otherwise e.g. the eraser stays on while aligning).
        sketchMap.pm.disableGlobalRemovalMode();
        sketchMap.pm.disableGlobalEditMode();
        sketchMap.pm.disableGlobalDragMode();
        sketchMap.pm.removeControls();
        sketchMap.off('pm:drawstart');
        sketchMap.off('pm:drawend');
        sketchMap.off('pm:create');
        }


     if (drawnSketchItems){
     drawnSketchItems.eachLayer(function(slayer){
        slayer.off('click');
        });

     drawnItems.eachLayer(function(blayer){
        blayer.off('click');
        });
     addedClickBase = false;
     addedClickSketch = false;


     allOriginalSketchMaps[sketchMaptitle]=drawnSketchItems;
      drawnSketchItems.setStyle({opacity:1});
      AlignmentArray[sketchMaptitle]=alignmentArraySingleMap;
      AlignmentArray[sketchMaptitle].checkAlignnum = checkAlignnum;
   }
   }





async function saveSMHandler() {
 if (!drawnSketchItems) {
    return;
  }
  syncRouteOrderFromBaseToSketch();
  // new code
var sketchRouteArray = [];

drawnSketchItems.eachLayer(function (slayer) {
    if (slayer.feature.properties.isRoute == "Yes") {
        sketchRouteArray.push(slayer.feature.properties);
    }
});

var sketchRouteGroups = {};
sketchRouteArray.forEach(function(props) {
    var order = props.SketchRouteSeqOrder;
    if (!sketchRouteGroups[order]) sketchRouteGroups[order] = [];
    sketchRouteGroups[order].push(props.id);
});

var sketchIDArray = Object.keys(sketchRouteGroups)
    .map(Number)
    .sort((a, b) => a - b)
    .map(order => sketchRouteGroups[order]);


  baseUrl = getServiceUrl('validation');

  // ✅ Wait for preview ajax
  const response = await $.ajax({
    headers: { "X-CSRFToken": $.cookie("csrftoken") },
    url: `${baseUrl}/validation/validate/`,
    type: 'POST',
    data: {
      type: "sketch",
      sketchdata: JSON.stringify(drawnSketchItems.toGeoJSON()),
      alignment: JSON.stringify(alignmentArraySingleMap),
      route: JSON.stringify(sketchIDArray),
      action: 'preview'
    }
  });



  if (response.audit.merge.length !== 0 || response.audit.snap.length !== 0) {


    await showpreviewModal(response.audit, "sketch", sketchIDArray);
  } else {


    await callApplyValidate(null, null, "sketch", sketchIDArray);
  }

  return response;
}

    $('#saveSM').click(async function(){
 try {
    await saveSMHandler();
    console.log("saveSM finished");
  } catch (err) {
    console.error("saveSM error:", err);
  }

    });


function restoreBaseAlignment(alignmentArraySingleMap){

drawnItems.eachLayer(function(blayer){
    blayer.feature.properties.aligned = false;
    blayer.feature.properties.selected = false;
    // 'missing' belongs to the sketch map it was computed for; drop any
    // left over from another sketch map. The analysis recomputes it.
    delete blayer.feature.properties.missing;
    $.each(alignmentArraySingleMap, function(i, item) {
        if(alignmentArraySingleMap[i].BaseAlign != null && (alignmentArraySingleMap[i].BaseAlign[0]).includes(blayer.feature.properties.id)){
            blayer.feature.properties.aligned=true;
        }
    });
})

hoverfunction();
}

function removeAlignment(alignSketchID){

for (i in alignmentArraySingleMap){

if (alignmentArraySingleMap[i].SketchAlign){
if (alignmentArraySingleMap[i].SketchAlign[0].some(item => alignSketchID.includes(item))){
 drawnSketchItems.eachLayer(function (slayer){
   if ((alignmentArraySingleMap[i].SketchAlign[0]).includes(slayer.feature.properties.sid)){
    slayer.feature.properties.aligned = false;
    slayer.feature.properties.isRoute = null;
    slayer.feature.properties.group = null;
   }
 });
     drawnItems.eachLayer(function(blayer){
     if((alignmentArraySingleMap[i].BaseAlign != null) && (alignmentArraySingleMap[i].BaseAlign[0]).includes(blayer.feature.properties.id)){
        blayer.feature.properties.aligned=false;
     }
     });
     delete alignmentArraySingleMap[i];
     styleLayers();
 }
}
}

}

// Base-side counterpart of removeAlignment: given base feature ids that
// were just removed (or need to be un-aligned), drop the matching entries
// from alignmentArraySingleMap and reset the paired sketch features so
// they render as dotted (unaligned).
function removeAlignmentByBaseID(alignBaseIDList){

for (var i in alignmentArraySingleMap){

if (alignmentArraySingleMap[i].BaseAlign){
if (alignmentArraySingleMap[i].BaseAlign[0].some(function(item){ return alignBaseIDList.includes(item); })){
 drawnSketchItems.eachLayer(function (slayer){
   if ((alignmentArraySingleMap[i].SketchAlign != null) && (alignmentArraySingleMap[i].SketchAlign[0]).includes(slayer.feature.properties.sid)){
    slayer.feature.properties.aligned = false;
    slayer.feature.properties.isRoute = null;
    slayer.feature.properties.group = null;
   }
 });
     drawnItems.eachLayer(function(blayer){
     if((alignmentArraySingleMap[i].BaseAlign[0]).includes(blayer.feature.properties.id)){
        blayer.feature.properties.aligned=false;
     }
     });
     delete alignmentArraySingleMap[i];
     styleLayers();
 }
}
}

}


// ------------------------------------------------------------------
// Sketch map panel toggle (#slider, a CSS-only checkbox).
// Unticked = the multiple-sketch-maps overview: no sketch map is
// selected, so the base map must not show any sketch map's missing
// features or results. Ticked again without clicking a thumbnail =
// back to the same sketch map, so its state is restored. Clicking a
// thumbnail sets everything up itself and is not affected.
// ------------------------------------------------------------------

// True while the overview is shown; renderOPRA checks it so zooming the
// base map does not redraw the last sketch map's OPRA angles.
var sketchOverviewActive = false;

// Base map with no sketch map selected: every feature solid, nothing
// dashed or hidden as missing. Feature properties are left untouched.
function showBaseMapNeutral() {
    if (!drawnItems) return;
    drawnItems.eachLayer(function (blayer) {
        var p = blayer.feature.properties;
        var red = (p.isRoute == "Yes" || p.isMultiBuilding);
        blayer.setStyle({ opacity: 0.7, weight: 5,
                          color: red ? "red" : "#e8913a", dashArray: null });
        if (blayer.getTooltip() && blayer.getTooltip().getElement()) {
            blayer.getTooltip().getElement().style.opacity = '1';
        }
    });
    // Per-sketch-map results; the data stays in allGenBaseMap,
    // allOnRouteLayer and allStreetPosLayer for when it is selected again.
    layerGroupBasemapGen.clearLayers();
    layerGroupOnRoute.clearLayers();
    layerGroupStreetPos.clearLayers();
    // OPRA angles, GMDA/BDR MBRs and any Linear Ordering projection being
    // shown. Their data stays in opraLookup, mbrLayersPerSketchmap and
    // intervalLookup.
    if (typeof opraLayer !== 'undefined') opraLayer.clearLayers();
    layerGroup_gmdaMbr.clearLayers();
    layerGroup_bdrMbr.clearLayers();
    layerGroup_junctions.clearLayers();   // kept per sketch map in junctionBaseGeoJsonPerSketchmap
    if (typeof projectionLayer !== 'undefined') projectionLayer.clearLayers();
}

// Back to the sketch map that was selected before the overview.
function restoreBaseMapForSketch() {
    if (!drawnItems || !sketchMaptitle) return;
    styleLayers();
    layerGroupBasemapGen.clearLayers();
    layerGroupOnRoute.clearLayers();
    layerGroupStreetPos.clearLayers();
    if (allGenBaseMap[sketchMaptitle] != null) {
        GenStyleLayers(allGenBaseMap[sketchMaptitle].addTo(layerGroupBasemapGen));
    }
    if (allOnRouteLayer[sketchMaptitle] != null) {
        allOnRouteLayer[sketchMaptitle].addTo(layerGroupOnRoute);
    }
    if (allStreetPosLayer[sketchMaptitle] != null) {
        allStreetPosLayer[sketchMaptitle].addTo(layerGroupStreetPos);
    }
    if (typeof renderOPRA === 'function') renderOPRA();
    if (typeof renderMbrLayers === 'function') renderMbrLayers(sketchMaptitle);
    if (typeof renderBaseJunctions === 'function') renderBaseJunctions();
}

$(document).on('change', '#slider', function () {
    sketchOverviewActive = !this.checked;
    if (this.checked) {
        restoreBaseMapForSketch();
    } else {
        showBaseMapNeutral();
    }
});

function styleLayers(){

if (drawnSketchItems){

    drawnSketchItems.eachLayer(function(slayer){
            if (slayer.feature.properties.selected){
                slayer.setStyle({weight:12});
            }
            if (!slayer.feature.properties.selected && !slayer.feature.properties.aligned && !slayer.feature.properties.isRoute){
                slayer.setStyle({opacity:0.7,weight: 5,color: "#e8913a",dashArray: [5, 5]});
            }
            if (!slayer.feature.properties.selected && slayer.feature.properties.aligned && !slayer.feature.properties.isRoute){
                slayer.setStyle({opacity:0.7,weight: 5,color: "#e8913a",dashArray: null});
            }
            if (!slayer.feature.properties.selected && !slayer.feature.properties.aligned && slayer.feature.properties.isRoute=="Yes"){
                slayer.setStyle({opacity:0.7,weight: 5,color: "red",dashArray: [5, 5]});
            }
            if(!slayer.feature.properties.selected && slayer.feature.properties.aligned && slayer.feature.properties.isRoute=="Yes"){
                slayer.setStyle({opacity:0.7,weight: 5,color: "red",dashArray: null,});
            }

     });
}

if (drawnItems){
if (BooleanMissingFeature){
    drawnItems.eachLayer(function(blayer){

         if (blayer.feature.properties.selected){
                blayer.setStyle({weight:12});
            }
            if (!blayer.feature.properties.selected && !blayer.feature.properties.aligned && (!blayer.feature.properties.isRoute || !blayer.feature.properties.isMultiBuilding)){
                blayer.setStyle({opacity:0,weight: 5,color: "#e8913a",dashArray: [5, 5]});
               if(blayer.getTooltip()){
                blayer.getTooltip().getElement().style.opacity = '0';
                }
            }
            if (!blayer.feature.properties.selected && blayer.feature.properties.aligned && (!blayer.feature.properties.isRoute || !blayer.feature.properties.isMultiBuilding)){
                blayer.setStyle({opacity:0.7,weight: 5,color: "#e8913a",dashArray: null});
            }
            if (!blayer.feature.properties.selected && !blayer.feature.properties.aligned && (blayer.feature.properties.isRoute=="Yes" || blayer.feature.properties.isMultiBuilding)){
                blayer.setStyle({opacity:0,weight: 5,color: "red",dashArray: [5, 5]});
               if(blayer.getTooltip()){
                blayer.getTooltip().getElement().style.opacity = '0';
                }
            }
            if(!blayer.feature.properties.selected && blayer.feature.properties.aligned &&( blayer.feature.properties.isRoute=="Yes" || blayer.feature.properties.isMultiBuilding)){
                blayer.setStyle({opacity:0.7,weight: 5,color: "red",dashArray: null,});
            }
     });
    }
    else{
     drawnItems.eachLayer(function(blayer){

         if (blayer.feature.properties.selected){
                blayer.setStyle({weight:12});
            }
            if (!blayer.feature.properties.selected && !blayer.feature.properties.aligned && (!blayer.feature.properties.isRoute || !blayer.feature.properties.isMultiBuilding)){
                blayer.setStyle({opacity:0.7,weight: 5,color: "#e8913a",dashArray: [5, 5]});
                if(blayer.getTooltip()){
                blayer.getTooltip().getElement().style.opacity = '1';
                }
            }
            if (!blayer.feature.properties.selected && blayer.feature.properties.aligned && (!blayer.feature.properties.isRoute || !blayer.feature.properties.isMultiBuilding)){
                blayer.setStyle({opacity:0.7,weight: 5,color: "#e8913a",dashArray: null});
            }
            if (!blayer.feature.properties.selected && !blayer.feature.properties.aligned && (blayer.feature.properties.isRoute=="Yes" || blayer.feature.properties.isMultiBuilding)){
                blayer.setStyle({opacity:0.7,weight: 5,color: "red",dashArray: [5, 5]});
                if(blayer.getTooltip()){
                blayer.getTooltip().getElement().style.opacity = '1';
                }
            }
            if(!blayer.feature.properties.selected && blayer.feature.properties.aligned &&( blayer.feature.properties.isRoute=="Yes" || blayer.feature.properties.isMultiBuilding)){
                blayer.setStyle({opacity:0.7,weight: 5,color: "red",dashArray: null,});
            }
     });


    }
    }
}


function predictGenSingleLine(sketchtype, basetype) {
    var datatobesent = new L.geoJson();
    drawnItems.eachLayer(function(blayer) {
      if ((Object.keys(basetype).map(Number)).includes(blayer.feature.properties.id)) {
        datatobesent.addData(blayer.toGeoJSON());
      }
    });
    var coordinates = [];
    for (var i = 0; i < datatobesent.toGeoJSON().features.length; i++) {
    var feature = datatobesent.toGeoJSON().features[i];
    if (feature.geometry.type === "LineString") {
        coordinates.push(feature.geometry.coordinates);
    }
    }
    var result = checkOverlap(coordinates[0], coordinates[1]);
    return result
  }

function checkOverlap(line1, line2) {
var commonPair = false;
for (var i = 0; i < line1.length; i++) {
    for (var j = 0; j < line2.length; j++) {
    if (line1[i][0] == line2[j][0] && line1[i][1] == line2[j][1]) {
        commonPair = true;
        break;
    }
    }
    if (commonPair) {
    break;
    }
}
if (commonPair) {
    return "OmissionMerge";
} else {
    return "Abstraction to show existence";
}
}

 function toggleMenu(menuId) {
        // Hide all other dropdowns before opening the clicked one
        document.querySelectorAll('.menu-options').forEach(menu => {
            if (menu.id !== menuId) {
                menu.style.display = "none";
                menu.style.opacity = "0";
                menu.style.transform = "translateY(-10px)";
            }
        });

        let menu = document.getElementById(menuId);
        let menuButton = menu.parentElement.querySelector(".menu-title");

        // Toggle dropdown visibility
        if (menu.style.display === "block") {
            menu.style.opacity = "0";
            menu.style.transform = "translateY(-10px)";
            setTimeout(() => menu.style.display = "none", 300);
        } else {
            menu.style.display = "block";
            menu.style.width = `${menuButton.offsetWidth}px`;
            setTimeout(() => {
                menu.style.opacity = "1";
                menu.style.transform = "translateY(0)";
            }, 10);
        }
    }
        // ---------------------------------------------------------------
        // Analysis-requirement validation (frontend only). Counts landmarks,
        // routes and junctions among the ALIGNED sketch features of every
        // sketchmap, then gates each analysis checkbox against its rule.
        //   - Landmark = aligned feature with otype === "Polygon" or a dot
        //                (otype === "CircleMarker"); the generalization
        //                service turns dots into small polygons, so QA,
        //                GMDA and BDR all use them as landmarks
        //   - Route    = aligned feature with isRoute === "Yes"
        //   - Junction = shared endpoint (rounded to 3 dp) of >= 3 aligned
        //                sketch lines
        // Stats are cached when the modal opens and refreshed at Run time.
        // ---------------------------------------------------------------
        var __analysisStats = null;

        function __coordKey(pt) {
            return pt[0].toFixed(3) + ',' + pt[1].toFixed(3);
        }

        function __layerCount(layer) {
            if (!layer || typeof layer.getLayers !== 'function') return 0;
            return layer.getLayers().length;
        }

        // Sketch maps that have digitised features (base map excluded).
        function __annotatedSketchNames() {
            if (typeof allOriginalSketchMaps === 'undefined' || !allOriginalSketchMaps) return [];
            return Object.keys(allOriginalSketchMaps).filter(function(n) {
                return n !== baseMaptitle;
            });
        }

        // Sketch map images uploaded in the thumbnail strip, annotated or not.
        // imagesloader keeps each file name on the thumbnail's ratio box.
        function __uploadedSketchNames() {
            var names = [];
            $('#SMholder [data-type="image"] [data-type="image-ratio-box"]').each(function() {
                var n = $(this).attr('data-original-title') || $(this).attr('title');
                if (n && n !== baseMaptitle && names.indexOf(n) === -1) names.push(n);
            });
            return names;
        }

        // Problems that stop the analysis before it starts. Returns a list
        // of messages; empty means the run can go ahead.
        function __preRunProblems(stats) {
            var problems = [];
            if (!baseMaptitle) {
                problems.push('No base map is loaded. Upload a base map first.');
            } else if (__layerCount(allOriginalSketchMaps[baseMaptitle]) === 0) {
                problems.push('The base map "' + baseMaptitle + '" has no annotated features. ' +
                              'Draw its streets and buildings and save them first.');
            }

            var all = __uploadedSketchNames();
            __annotatedSketchNames().forEach(function(n) {
                if (all.indexOf(n) === -1) all.push(n);
            });
            if (all.length === 0) {
                problems.push('No sketch maps are loaded. Upload at least one sketch map.');
                return problems;
            }

            // Sketch maps without annotations or alignments are skipped (the
            // user is warned in runAnalysis); only stop if none is left.
            var skip = __skippedSketchMaps(stats);
            if (all.length - skip.notAnnotated.length - skip.noAlignment.length <= 0) {
                problems.push('No sketch map can be analysed. Annotate at least one sketch map ' +
                              'and align at least one of its features with the base map.');
            }
            return problems;
        }

        // Sketch maps the analysis skips: uploaded but with no annotated
        // features, or annotated but with no feature aligned to the base map.
        function __skippedSketchMaps(stats) {
            var all = __uploadedSketchNames();
            __annotatedSketchNames().forEach(function(n) {
                if (all.indexOf(n) === -1) all.push(n);
            });
            var notAnnotated = all.filter(function(n) {
                return __layerCount(allOriginalSketchMaps[n]) === 0;
            });
            var noAlignment = Object.keys(stats).filter(function(n) {
                return notAnnotated.indexOf(n) === -1 && stats[n].alignedFeatures === 0;
            });
            return { notAnnotated: notAnnotated, noAlignment: noAlignment };
        }

        function computeAnalysisStats() {
            var result = {};
            if (typeof AlignmentArray === 'undefined' || !AlignmentArray) return result;
            // Every annotated sketch map, not only those with an alignment
            // entry: a sketch map annotated but never aligned has no entry
            // yet, and must still be reported as "no aligned features".
            var names = Object.keys(AlignmentArray);
            __annotatedSketchNames().forEach(function(n) {
                if (names.indexOf(n) === -1) names.push(n);
            });
            names = names.filter(function(n) { return n !== baseMaptitle; });
            for (var i = 0; i < names.length; i++) {
                var smName = names[i];
                var layer = (typeof allOriginalSketchMaps !== 'undefined') ? allOriginalSketchMaps[smName] : null;
                if (!layer || typeof layer.eachLayer !== 'function') continue;
                var landmarks = 0, routes = 0, streets = 0, alignedFeatures = 0;
                var endpointCounts = {};
                layer.eachLayer(function(slayer) {
                    var p = slayer.feature && slayer.feature.properties;
                    if (!p || !p.aligned) return;
                    alignedFeatures++;
                    if (p.otype === "Polygon" || p.otype === "CircleMarker") landmarks++;
                    if (p.isRoute === "Yes") routes++;
                    if (p.otype === "Line") {
                        streets++;
                        var gj = slayer.toGeoJSON();
                        var coords = gj.geometry && gj.geometry.coordinates;
                        if (coords && coords.length >= 2) {
                            var a = __coordKey(coords[0]);
                            var b = __coordKey(coords[coords.length - 1]);
                            endpointCounts[a] = (endpointCounts[a] || 0) + 1;
                            endpointCounts[b] = (endpointCounts[b] || 0) + 1;
                        }
                    }
                });
                var junctions = 0;
                for (var k in endpointCounts) if (endpointCounts[k] >= 3) junctions++;
                result[smName] = {
                    landmarks: landmarks,
                    streets: streets,
                    routes: routes,
                    junctions: junctions,
                    alignedFeatures: alignedFeatures
                };
            }
            return result;
        }

        var __checkboxRules = {
            chkAccuracy: {
                displayName: 'Qualitative Accuracy',
                // Umbrella: enabled when at least one of the three group
                // sub-rules can run on at least one sketchmap.
                predicate: function(s) {
                    return s.landmarks >= 2
                        || s.streets >= 2
                        || (s.landmarks >= 1 && s.streets >= 1);
                },
                needText: 'needs ≥2 aligned landmarks, OR ≥2 aligned streets, OR at least one of each',
                detail: function(s) { return 'landmarks=' + s.landmarks + ', streets=' + s.streets; }
            },
            chkAccBuildings: {
                displayName: 'Buildings-only (RCC11)',
                predicate: function(s) { return s.landmarks >= 2; },
                needText: 'needs at least 2 aligned landmarks',
                detail: function(s) { return 'landmarks=' + s.landmarks; }
            },
            chkAccStreets: {
                displayName: 'Streets-only (Street Topology, OPRA)',
                predicate: function(s) { return s.streets >= 2; },
                needText: 'needs at least 2 aligned streets',
                detail: function(s) { return 'streets=' + s.streets; }
            },
            chkAccStreetBuilding: {
                displayName: 'Street–building (DE9IM, Left/Right, Linear Ordering)',
                predicate: function(s) { return s.landmarks >= 1 && s.streets >= 1; },
                needText: 'needs at least 1 aligned landmark and 1 aligned street',
                detail: function(s) { return 'landmarks=' + s.landmarks + ', streets=' + s.streets; }
            },
            chkBuildingsGMDA: {
                displayName: 'Buildings GMDA',
                predicate: function(s) { return s.landmarks >= 2; },
                needText: 'needs at least 2 aligned landmarks',
                detail: function(s) { return 'landmarks=' + s.landmarks; }
            },
            chkJunctionsGMDA: {
                displayName: 'Junctions GMDA',
                predicate: function(s) { return s.junctions >= 2; },
                needText: 'needs at least 2 aligned junctions',
                detail: function(s) { return 'junctions=' + s.junctions; }
            },
            chkLandmarksBDR: {
                displayName: 'Buildings BDR',
                predicate: function(s) { return s.landmarks >= 1; },
                needText: 'needs at least 1 aligned landmark',
                detail: function(s) { return 'landmarks=' + s.landmarks; }
            },
            chkJunctionsBDR: {
                displayName: 'Junctions BDR',
                predicate: function(s) { return s.junctions >= 1; },
                needText: 'needs at least 1 aligned junction',
                detail: function(s) { return 'junctions=' + s.junctions; }
            }
        };

        // Build the "which sub-measures will actually run" note for the
        // Street-building group. Called from refreshCheckboxAvailability
        // whenever the group checkbox is enabled.
        function __streetBuildingNote(stats) {
            var names = Object.keys(stats);
            var rule = __checkboxRules.chkAccStreetBuilding;
            if (!rule) return '';
            var passing = names.filter(function(n){ return rule.predicate(stats[n]); });
            if (passing.length === 0) return '';
            var withRoute = passing.filter(function(n){ return stats[n].routes >= 1; }).length;
            if (withRoute === passing.length) {
                return 'All three sub-measures available.';
            }
            if (withRoute === 0) {
                return 'Route is required for Left/Right and Linear Ordering.';
            }
            return 'DE9IM in all; Left/Right + Linear Ordering only where a route is marked ('
                + withRoute + ' of ' + passing.length + ' sketchmaps).';
        }

        // For each rule: disable the checkbox iff NO sketchmap can satisfy it.
        // If at least one sketchmap passes, leave it tickable — the "Continue
        // anyway?" confirm on Run then covers the partial-fail case.
        function refreshCheckboxAvailability() {
            var stats = __analysisStats || {};
            var names = Object.keys(stats);
            Object.keys(__checkboxRules).forEach(function(id) {
                var rule = __checkboxRules[id];
                var chk = document.getElementById(id);
                if (!chk) return;
                var label = chk.closest ? chk.closest('.modal-option') : null;
                var anyPass = false;
                for (var i = 0; i < names.length; i++) {
                    if (rule.predicate(stats[names[i]])) { anyPass = true; break; }
                }
                if (!anyPass) {
                    chk.checked = false;
                    chk.disabled = true;
                    var reason = rule.displayName + ' ' + rule.needText +
                        (names.length === 0
                            ? '. Upload sketchmaps and align features to enable it.'
                            : '. No sketchmap satisfies this — align more features to enable it.');
                    if (label) {
                        label.classList.add('rule-failed');
                        label.setAttribute('title', reason);
                    } else {
                        chk.setAttribute('title', reason);
                    }
                } else {
                    chk.disabled = false;
                    if (label) {
                        label.classList.remove('rule-failed');
                        label.removeAttribute('title');
                    } else {
                        chk.removeAttribute('title');
                    }
                }
            });

            // Street-building note: show which of its three sub-measures
            // will actually run given the current route presence.
            var sbLabel = (document.getElementById('chkAccStreetBuilding') || {}).closest
                ? document.getElementById('chkAccStreetBuilding').closest('.modal-option')
                : null;
            var sbNoteEl = document.getElementById('note-chkAccStreetBuilding');
            if (sbLabel && sbNoteEl) {
                var text = sbLabel.classList.contains('rule-failed') ? '' : __streetBuildingNote(stats);
                sbNoteEl.textContent = text;
                sbLabel.classList.toggle('has-note', text.length > 0);
            }
        }

        // The umbrella Spatial Accuracy checkbox mirrors the three group
        // checkboxes under it (Buildings-only / Streets-only / Street-building):
        //   - ticking the umbrella ticks every ENABLED group;
        //   - unticking it clears all three;
        //   - a group toggle re-syncs the umbrella (checked iff any group is).
        var __QA_GROUP_IDS = ['chkAccBuildings', 'chkAccStreets', 'chkAccStreetBuilding'];

        function __syncUmbrellaFromGroups() {
            var master = document.getElementById('chkAccuracy');
            if (!master) return;
            var anyOn = __QA_GROUP_IDS.some(function(id) {
                var el = document.getElementById(id);
                return el && el.checked;
            });
            master.checked = anyOn;
        }

        function __applyUmbrellaToGroups() {
            var master = document.getElementById('chkAccuracy');
            if (!master) return;
            __QA_GROUP_IDS.forEach(function(id) {
                var el = document.getElementById(id);
                if (!el || el.disabled) return;
                el.checked = master.checked;
            });
        }

        function bindQAGroupSync() {
            var master = document.getElementById('chkAccuracy');
            if (master && !master.__qaBound) {
                master.addEventListener('change', __applyUmbrellaToGroups);
                master.__qaBound = true;
            }
            __QA_GROUP_IDS.forEach(function(id) {
                var el = document.getElementById(id);
                if (!el || el.__qaBound) return;
                el.addEventListener('change', __syncUmbrellaFromGroups);
                el.__qaBound = true;
            });
        }

        function openAnalyseModal() {
            __analysisStats = computeAnalysisStats();
            refreshCheckboxAvailability();
            bindQAGroupSync();
            // Keep umbrella in sync with whatever the groups show now
            // (e.g. a group just became disabled -> umbrella rechecks).
            __syncUmbrellaFromGroups();
            document.getElementById('analyseModal').style.display = 'flex';
        }

    function closeAnalyseModal() {
        document.getElementById('analyseModal').style.display = 'none';
    }

    async function runAnalysis() {
        // Completeness is hardcoded true regardless of DOM state — the checkbox
        // is disabled in the UI, but this is a safety net against devtools tampering.
        const completeness = true;
        const accBuildings      = (document.getElementById('chkAccBuildings')      || {}).checked === true;
        const accStreets        = (document.getElementById('chkAccStreets')        || {}).checked === true;
        const accStreetBuilding = (document.getElementById('chkAccStreetBuilding') || {}).checked === true;
        // Accuracy "runs" when at least one of its three groups is selected,
        // regardless of the umbrella's own checked state (defensive).
        const accuracy = accBuildings || accStreets || accStreetBuilding;
        // qa_groups is forwarded to analyseMultiMap -> analyzeQualitative so
        // the server only runs the sub-measures that belong to selected groups.
        const qaGroups = [];
        if (accBuildings)      qaGroups.push('buildings');
        if (accStreets)        qaGroups.push('streets');
        if (accStreetBuilding) qaGroups.push('streetbuilding');
        const buildingsGMDA = document.getElementById('chkBuildingsGMDA').checked;
        const junctionsGMDA = document.getElementById('chkJunctionsGMDA').checked;
        const landmarksBDR = document.getElementById('chkLandmarksBDR').checked;
        const junctionsBDR = document.getElementById('chkJunctionsBDR').checked;

        // Fresh stats at run time in case alignments changed while the modal was open.
        var stats = computeAnalysisStats();

        // --- HARD BLOCK: no base map, an empty base map, or no sketch map
        // that can be analysed. No "continue anyway" — tell the user what
        // to fix first.
        var problems = __preRunProblems(stats);
        if (problems.length > 0) {
            alert('Cannot run analysis.\n\n' + problems.join('\n\n'));
            return;
        }

        // --- WARNING: sketch maps without annotations or alignments are
        // skipped; the others are analysed.
        var skip = __skippedSketchMaps(stats);
        var skipNames = skip.notAnnotated.concat(skip.noAlignment);
        if (skipNames.length > 0) {
            var skipText = [];
            if (skip.notAnnotated.length > 0) {
                skipText.push('These sketch maps have no annotated features:\n  • ' +
                              skip.notAnnotated.join('\n  • '));
            }
            if (skip.noAlignment.length > 0) {
                skipText.push('These sketch maps have no features aligned with the base map:\n  • ' +
                              skip.noAlignment.join('\n  • '));
            }
            if (!window.confirm(skipText.join('\n\n') +
                    '\n\nThey will be skipped. Continue with the other sketch maps?')) {
                return;
            }
            // Leave them out of the requirement check below as well.
            skipNames.forEach(function(n) { delete stats[n]; });
        }

        // --- SOFT BLOCK: any ticked optional analysis whose requirement fails.
        // Offer "Continue anyway" — failing sketchmaps will error out.
        var checkedRules = [
            [accuracy,       'chkAccuracy'],
            [buildingsGMDA,  'chkBuildingsGMDA'],
            [junctionsGMDA,  'chkJunctionsGMDA'],
            [landmarksBDR,   'chkLandmarksBDR'],
            [junctionsBDR,   'chkJunctionsBDR']
        ];
        var softIssues = [];
        for (var i = 0; i < checkedRules.length; i++) {
            if (!checkedRules[i][0]) continue;
            var rule = __checkboxRules[checkedRules[i][1]];
            for (var nm in stats) {
                var s = stats[nm];
                if (!rule.predicate(s)) {
                    softIssues.push('• ' + nm + ' — ' + rule.displayName + ' ' +
                                    rule.needText + ' (' + rule.detail(s) + ')');
                }
            }
        }
        if (softIssues.length > 0) {
            var proceed = window.confirm(
                'Some sketchmaps do not meet the requirements for the selected analyses:\n\n' +
                softIssues.join('\n') +
                '\n\nContinue anyway? Failing sketchmaps will error out.'
            );
            if (!proceed) return;
        }


        //NEW ONE: to show/hide the matching table columns based on selection
        const table = document.getElementById('OrderingofMaps');
        table.classList.toggle('hide-accuracy', !accuracy);
        table.classList.toggle('hide-buildings', !buildingsGMDA);
        table.classList.toggle('hide-junctions', !junctionsGMDA);
        table.classList.toggle('hide-landmarks-bdr', !landmarksBDR);
        table.classList.toggle('hide-junctions-bdr', !junctionsBDR);


        closeAnalyseModal();

        analysisFailures = [];
        try {
            // One sketch map at a time: generalization, then completeness,
            // QA and the ticked GMDA/BDR measures together, then its row.
            await analyseMultiMap(completeness, accuracy, qaGroups, {
                buildingsGMDA: buildingsGMDA,
                junctionsGMDA: junctionsGMDA,
                landmarksBDR:  landmarksBDR,
                junctionsBDR:  junctionsBDR,
                skip:          skipNames
            });
        } catch (err) {
            console.error('Analysis stopped:', err);
            $('#loading-spinner').hide();
            alert('The analysis stopped with an error:\n\n' + __describeError(err) +
                  '\n\nDetails are in the browser console (F12).');
            return;
        }

        if (typeof renderOPRA === 'function') renderOPRA();

        if (analysisFailures.length > 0) {
            alert('The analysis finished, but some steps failed:\n\n' +
                  analysisFailures.map(function(f) {
                      return '• ' + f.sketchmap + ' — ' + f.reason;
                  }).join('\n') +
                  '\n\nRows marked ERROR show the reason when you hover over them. ' +
                  'Details are in the browser console (F12).');
        }
    }

    // Hide dropdowns when clicking outside
    document.addEventListener('click', function(event) {
        if (!event.target.closest('.menu-container')) {
            document.querySelectorAll('.menu-options').forEach(menu => {
                menu.style.opacity = "0";
                menu.style.transform = "translateY(-10px)";
                setTimeout(() => menu.style.display = "none", 300);
            });
        }
    });


document.querySelectorAll('.menu-options li').forEach(item => {
    item.addEventListener('click', () => {
        document.querySelectorAll('.menu-options').forEach(menu => {
            menu.style.opacity = "0";
            menu.style.transform = "translateY(-10px)";
            setTimeout(() => menu.style.display = "none", 300);
        });
    });
});



function addMouseCoordinateDisplay(map, label) {
    // label is just to distinguish multiple maps, e.g. "Base" / "Sketch"
    var coordControl = L.control({ position: 'topleft' });

    coordControl.onAdd = function (map) {
        var div = L.DomUtil.create('div', 'leaflet-coord-display');
        div.id = 'coord-display-' + label;
        div.innerHTML = label + ': x: -, y: -';
        return div;
    };

    coordControl.addTo(map);

    map.on('mousemove', function(e) {


    // pixel coords inside map container (often integers)
    const pt = map.latLngToContainerPoint(e.latlng);
    // your displayed values
    var x = e.latlng.lat.toFixed(10);
    var y = e.latlng.lng.toFixed(10);

    var el = document.getElementById('coord-display-' + label);
    if (el) {
        el.innerHTML = label + ': x: ' + x + ', y: ' + y;
    }
    });

    map.on('mouseout', function() {
        var el = document.getElementById('coord-display-' + label);
        if (el) {
            el.innerHTML = label + ': x: -, y: -';
        }
    });
}



function syncRouteOrderFromBaseToSketch() {

    if (!alignmentArraySingleMap) return;

    // loop over each alignment group
    Object.keys(alignmentArraySingleMap).forEach(key => {

        const alignObj = alignmentArraySingleMap[key];

        if (!alignObj.BaseAlign || !alignObj.SketchAlign) return;

        const baseIDs = alignObj.BaseAlign[0];
        const sketchIDs = alignObj.SketchAlign[0];

        let routeOrder = null;

        // 🔹 find route order from base layer
        drawnItems.eachLayer(function (blayer) {

            const id = blayer.feature.properties.id;

            if (baseIDs.includes(id)) {

                if (blayer.feature.properties.RouteSeqOrder !== undefined) {
                    routeOrder = blayer.feature.properties.RouteSeqOrder;
                }

            }

        });

        // 🔹 assign to sketch layer
        if (routeOrder !== null) {

            drawnSketchItems.eachLayer(function (slayer) {

                const sid = slayer.feature.properties.sid;

                if (sketchIDs.includes(sid)) {

                    slayer.feature.properties.isRoute = "Yes";
                    slayer.feature.properties.SketchRouteSeqOrder = routeOrder;

                }

            });

        }

    });

}



//Code for the drop down menu in Analyse panel.

function toggleShowMore() {
    const panel = document.getElementById('showMoreOptions');
    const arrow = document.getElementById('showMoreArrow');
    const isOpen = panel.style.maxHeight && panel.style.maxHeight !== '0px';

    if (isOpen) {
        panel.style.maxHeight = '0px';
        arrow.textContent = '▸';
    } else {
        panel.style.maxHeight = panel.scrollHeight + 'px';
        arrow.textContent = '▾';
    }
}


function toggleShowMoreGMDA() {
    const panel = document.getElementById('showMoreOptionsGMDA');
    const arrow = document.getElementById('showMoreArrowGMDA');
    const isOpen = panel.style.maxHeight && panel.style.maxHeight !== '0px';

    if (isOpen) {
        panel.style.maxHeight = '0px';
        arrow.textContent = '▸';
    } else {
        panel.style.maxHeight = panel.scrollHeight + 'px';
        arrow.textContent = '▾';
    }
}

//event listener for the Calculate GMDA for Buildings checkbox
document.addEventListener('DOMContentLoaded', function() {
    document.getElementById('chkBuildingsGMDA').addEventListener('change', function() {
    const isChecked = this.checked;
    document.getElementById('chkCanOrg').checked = isChecked;
    document.getElementById('chkCanAcc').checked = isChecked;
    document.getElementById('chkScaBias').checked = isChecked;
    document.getElementById('chkDistAcc').checked = isChecked;
    document.getElementById('chkRotBias').checked = isChecked;
    document.getElementById('chkAngAcc').checked = isChecked;
    });
});


function toggleShowMoreJuncGMDA() {
    const panel = document.getElementById('showMoreOptionsJunctionsGMDA');
    const arrow = document.getElementById('showMoreArrowJuncGMDA');
    const isOpen = panel.style.maxHeight && panel.style.maxHeight !== '0px';

    if (isOpen) {
        panel.style.maxHeight = '0px';
        arrow.textContent = '▸';
    } else {
        panel.style.maxHeight = panel.scrollHeight + 'px';
        arrow.textContent = '▾';
    }
}

//event listener for the Calculate GMDA for junctions checkbox
document.addEventListener('DOMContentLoaded', function() {
    document.getElementById('chkJunctionsGMDA').addEventListener('change', function() {
    const isChecked = this.checked;
    document.getElementById('chkJuncCanOrg').checked = isChecked;
    document.getElementById('chkJuncCanAcc').checked = isChecked;
    document.getElementById('chkJuncScaBias').checked = isChecked;
    document.getElementById('chkJuncDistAcc').checked = isChecked;
    document.getElementById('chkJuncRotBias').checked = isChecked;
    document.getElementById('chkJuncAngAcc').checked = isChecked;
    });
});


function toggleShowMoreBDR() {
    const panel = document.getElementById('showMoreOptionsBDR');
    const arrow = document.getElementById('showMoreArrowBDR');
    const isOpen = panel.style.maxHeight && panel.style.maxHeight !== '0px';

    if (isOpen) {
        panel.style.maxHeight = '0px';
        arrow.textContent = '▸';
    } else {
        panel.style.maxHeight = panel.scrollHeight + 'px';
        arrow.textContent = '▾';
    }
}

//event listenet for the Calculate BDR for buildings checkbox
document.addEventListener('DOMContentLoaded', function() {
    document.getElementById('chkLandmarksBDR').addEventListener('change', function() {
        const isChecked = this.checked;
        document.getElementById('chkr').checked = isChecked;
        document.getElementById('chkDI').checked = isChecked;
        document.getElementById('chkphi').checked = isChecked;
        document.getElementById('chktheta').checked = isChecked;
        document.getElementById('chkalpha1').checked = isChecked;
        document.getElementById('chkalpha2').checked = isChecked;
    });
});


function toggleShowMoreJuncsBDR() {
    const panel = document.getElementById('showMoreOptionsJuncsBDR');
    const arrow = document.getElementById('showMoreArrowJuncsBDR');
    const isOpen = panel.style.maxHeight && panel.style.maxHeight !== '0px';

    if (isOpen) {
        panel.style.maxHeight = '0px';
        arrow.textContent = '▸';
    } else {
        panel.style.maxHeight = panel.scrollHeight + 'px';
        arrow.textContent = '▾';
    }
}

//event listener for the Calculate BDR for juncstions checkbox
document.addEventListener('DOMContentLoaded', function() {
    document.getElementById('chkJunctionsBDR').addEventListener('change', function() {
        const isChecked = this.checked;
        document.getElementById('chkJuncsr').checked = isChecked;
        document.getElementById('chkJuncsDI').checked = isChecked;
        document.getElementById('chkJuncsphi').checked = isChecked;
        document.getElementById('chkJuncstheta').checked = isChecked;
        document.getElementById('chkJuncsalpha1').checked = isChecked;
        document.getElementById('chkJuncsalpha2').checked = isChecked;
    });
});