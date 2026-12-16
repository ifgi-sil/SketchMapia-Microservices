var GenBaseMap;
var ProcSketchMap;
var StreetGroup;
var BuildingGroup;
var extraFeaturesCount = 0;
var extraFeaturesIds = [];
var missingFeaturesCount = 0;
var missingFeaturesIds = [];
var roundaboutids = {};
var junctionmergeids = {};
var qualRelationsBaseMap = [];
var qualRelationsSketchMap = [];
var multiOmiMergeids = {};
var TemporaryAlignmentArray={};
var MMGeoJsonDataFiltered = {};
var SMGeoJsonDataFiltered = {};
var responseArray = {};
var qualresponseArray = {};
var genResultArray = {};
// Failures collected during one Run Analysis: [{sketchmap, reason}].
// Reset by runAnalysis; reported to the user in one alert at the end.
var analysisFailures = [];

// Turn whatever a failed step threw (a jqXHR from $.ajax, an Error, a
// string) into a sentence a user can act on.
function __describeError(err) {
    if (err && typeof err === 'object' && 'readyState' in err && 'status' in err) {
        if (err.status === 0) {
            return 'service not reachable (is it running?)';
        }
        var detail = '';
        try {
            var j = err.responseJSON;
            detail = (j && (j.error || j.detail || j.message)) || '';
        } catch (_) {}
        return 'service returned ' + err.status + ' ' + (err.statusText || '') +
               (detail ? ' - ' + detail : '');
    }
    if (err instanceof Error) return err.message;
    return String(err || 'unknown error');
}

// Prefix a failed service call with the service's name.
function __serviceError(service, err) {
    return new Error(service + ' ' + __describeError(err));
}

function __recordAnalysisFailure(sketchmap, stage, err) {
    var reason = (stage ? stage + ': ' : '') + __describeError(err);
    analysisFailures.push({ sketchmap: sketchmap, reason: reason });
    return reason;
}
var orderedGenResult = [];
var orderedCompResult = [];
var rows = [];
var cells = [];
var sketchMapRowIndex = {};
var numbOfSM;
var tempallOriginalSketchMaps;
var streetCountBeforeGen = 0;
var lmCountBeforeGen = 0;
var hostName
var intervalLookup = {};
var intervalLookupSM = {};
var junctionGeoJsonPerSketchmap = {};
// Base map junctions found by Junctions GMDA for each sketch map (each run
// uses that sketch map's generalized base map and has its own matched flags).
var junctionBaseGeoJsonPerSketchmap = {};








function uploadProject(){
     var fileList = document.getElementById('upload').files;
    for (var i = 0; i < fileList.length; i++) {
        renderGeoJsonFiles(fileList[i]);
    }
}

function renderGeoJsonFiles(file) {
    var fileName = file.name;
    var reader = new FileReader();
    reader.readAsDataURL(file);

    console.log(fileName, baseMaptitle);
    if (fileName.includes('alignment')){
    reader.onload = function () {
        $.getJSON(reader.result, function (data) {
          AlignmentArray = data;
        });
    }}

    if (fileName == baseMaptitle+'.geojson'){
    reader.onload = function () {
        $.getJSON(reader.result, function (data) {
         var bidArray = Object.values(data.features).map((item) => item.properties.id);
         var RouteSeqOrderArray = Object.values(data.features).map((item) => item.properties.RouteSeqOrder);
         // Math.max.apply(Math, []) returns -Infinity; guard against an
         // empty base map so bid/routeOrder don't become -Infinity and
         // propagate to feature ids on the next draw.
         routeOrder = RouteSeqOrderArray.length > 0 ? Math.max.apply(Math, RouteSeqOrderArray) : 0;
         bid = bidArray.length > 0 ? Math.max.apply(Math, bidArray) : 0;


           drawnItems = L.geoJSON(data);
           drawnItems.addTo(layerGroupBasemap);
           allOriginalSketchMaps[baseMaptitle] = drawnItems;
            styleLayers();

        });
    }}

    if (fileName != baseMaptitle + '.geojson' && !(fileName.includes('alignment')) ){
    reader.onload = function () {
        $.getJSON(reader.result, function (data) {
         sketchMaptitle = fileName.replace('.geojson','');
         drawnSketchItems =  L.geoJSON(data,{
          pointToLayer: function (feature, latlng) {
                return L.circleMarker(latlng);
          }
         });


          styleLayers();
          allOriginalSketchMaps[sketchMaptitle]=drawnSketchItems;
        });
    }}


}




async function downloadProject() {
download = true;
  // Which map is being saved, for the message if the user closes the pop-up.
  var savingMap = null;
  var note = document.getElementById("modalNote");
  try {

    // Sketch maps edited and then left (another thumbnail clicked) without
    // saving cannot be checked here, only the open one can. Ask first.
    var notOpenUnsaved = Object.keys(unsavedSketchMaps).filter(function (t) {
      return t !== sketchMaptitle && allOriginalSketchMaps[t];
    });
    if (notOpenUnsaved.length) {
      var goOn = confirm(
        "These sketch maps have unsaved changes and will be downloaded without being checked:\n\n" +
        notOpenUnsaved.join("\n") +
        "\n\nTo check them, open each one and click Save Sketchmap.\n" +
        "Click OK to download anyway, or Cancel to stop.");
      if (!goOn) return;
    }

    // Save (check) only maps with unsaved changes: the base map if it was
    // never saved or opened for editing since, and the open sketch map if it
    // was opened for editing since its last save. Saved maps are zipped as
    // they are, so the validation pop-up does not come back on every download.
    if (drawnItems && (baseMapUnsaved || !allOriginalSketchMaps[baseMaptitle])) {
      savingMap = "base map";
      if (note) {
        note.textContent = "The base map has unsaved changes. It is checked and saved before downloading.";
        note.style.display = "block";
      }
      await saveBMHandler();
    }
    if (sketchMaptitle && drawnSketchItems && unsavedSketchMaps[sketchMaptitle]) {
      savingMap = "sketch map " + sketchMaptitle;
      if (note) {
        note.textContent = "The sketch map " + sketchMaptitle + " has unsaved changes. It is checked and saved before downloading.";
        note.style.display = "block";
      }
      await saveSMHandler();
    }
    savingMap = null;
    if (note) note.style.display = "none";

    console.log("Creating ZIP...");

    var zip = new JSZip();

    var alignment = JSON.stringify(AlignmentArray);
    zip.file("alignment.json", alignment);

    // Save the open sketch map (with any unsaved edits), but only when one is
    // open: before any sketch map is opened both are empty, and storing them
    // used to add an empty "undefined" entry that broke every later download.
    if (sketchMaptitle && drawnSketchItems) {
      allOriginalSketchMaps[sketchMaptitle] = drawnSketchItems;
    }
    for (var key in allOriginalSketchMaps) {
      var mapLayer = allOriginalSketchMaps[key];
      // Every real map is a Leaflet layer; drop anything else (e.g. that
      // leftover "undefined" entry) so it cannot reach the analysis either.
      if (!mapLayer || typeof mapLayer.toGeoJSON !== 'function') {
        delete allOriginalSketchMaps[key];
        continue;
      }
      zip.file(
        key + ".geojson",
        JSON.stringify(mapLayer.toGeoJSON())
      );
    }

    const content = await zip.generateAsync({ type: "blob" });

    saveAs(content, "InputFiles.zip");

    console.log("Download finished");

  } catch (err) {

    if (note) note.style.display = "none";
    console.error("Download failed:", err);
    if (err === "User closed preview modal") {
      alert("Download cancelled: the " + savingMap + " was not saved.\n" +
            "Click Download Project again to see its issues again, or click Submit " +
            "with nothing ticked to save it as drawn.");
    }

  }
}

// ---------- 8-point MBR layers: the points GMDA / BDR are really computed on ----------
// one colour per group (a base landmark and the sketch landmark(s) aligned to it)
const MBR_PALETTE = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4',
                     '#42d4f4', '#f032e6', '#9a6324', '#469990', '#808000'];

// Draws the 8-point MBR of the used landmarks: a dashed rectangle through the 8 points
// plus the 8 points themselves (numbered 1-8, clockwise from the top-left corner).
// Base point k is compared with sketch point k in the formulas, so the numbers match.
function addMbrGeoJson(geojson, targetGroup) {
    // same colour for a base MBR and the sketch MBR(s) aligned to it, so they can be matched by colour
    const colorOf = f => MBR_PALETTE[(f.properties.group_id - 1) % MBR_PALETTE.length];
    L.geoJSON(geojson, {
        style: function (f) {
            return { color: colorOf(f), weight: 2, dashArray: '4 3', fill: false };
        },
        pointToLayer: function (f, latlng) {
            return L.circleMarker(latlng, { radius: 4, color: colorOf(f), weight: 2,
                                            fillColor: '#ffffff', fillOpacity: 1 });
        },
        onEachFeature: function (f, layer) {
            const p = f.properties;
            layer.bindTooltip(
                p.kind === 'mbr_point'
                    ? '<b>MBR point ' + p.index + ' / 8</b><br>' + p.ref + ' (group ' + p.group_id + ')'
                    : '<b>8-point MBR</b><br>' + p.ref + ' (group ' + p.group_id + ')',
                { direction: 'auto' }
            );
        }
    }).addTo(targetGroup);
}

// Redraws the 8-point MBR layers of the selected sketchmap,
// for GMDA and for BDR, on the base map and on the sketch map.
function renderMbrLayers(sketchmapName) {
    const sets = {
        gmda: { baseMbr: layerGroup_gmdaMbr, sketchMbr: layerGroup_gmdaMbr_sm },
        bdr:  { baseMbr: layerGroup_bdrMbr,  sketchMbr: layerGroup_bdrMbr_sm }
    };
    for (const m of Object.keys(sets)) {
        const g = sets[m];
        Object.values(g).forEach(group => group.clearLayers());
        const stored = mbrLayersPerSketchmap[m][sketchmapName];
        if (!stored) continue;
        if (stored.baseMbr)   addMbrGeoJson(stored.baseMbr, g.baseMbr);
        if (stored.sketchMbr) addMbrGeoJson(stored.sketchMbr, g.sketchMbr);
        // The groups are only filled, NOT switched on: tick "GMDA 8-point MBR" /
        // "BDR 8-point MBR" in the layer box of each map to show them. A group that
        // is already ticked shows the new content at once. (Adding the groups to the
        // maps here used to switch them on at every sketch map change.)
    }
}

// ---------------------------------------------------------------------------
// GMDA / BDR for ONE sketch map
//
// Each needs only that sketch map's generalized base map (allGenBaseMap) and
// processed sketch map (allProcessedSketchMaps), both stored by
// generalizedMapExtract. analyseMultiMap therefore runs them per sketch map,
// alongside completeness and QA, so every row is complete before the next
// sketch map starts. They never throw: a failure is recorded in
// analysisFailures and the rest of the row still fills.
// ---------------------------------------------------------------------------
function __junctionMarker(feature, latlng) {
    return L.circleMarker(latlng, {
        pane: 'junctionPane',   // created by ensureTopPanes in sketchmapeditor.js
        radius: feature.properties.matched ? 7 : 5,
        fillColor: feature.properties.matched ? '#00ff40' : '#059318',
        color: '#ffffff',
        weight: 1.5,
        fillOpacity: 1.0
    });
}

function __junctionTooltip(feature, layer) {
    layer.bindTooltip(
        '<b>Junction:</b> ' + feature.properties.junc_id +
        '<br><b>Lines:</b> ' + feature.properties.line_ids.join(', ') +
        '<br><b>Matched:</b> ' + (feature.properties.matched ? 'Yes' : 'No'),
        { permanent: false, direction: 'auto' }
    );
}

// POST one sketch map's generalized base map + processed sketch map to a
// GMDA/BDR endpoint. Returns the response, or null (failure recorded).
async function __postGenPair(sketchmap, service, path, stage) {
    const genLayer = allGenBaseMap[sketchmap];
    const sketchLayer = allProcessedSketchMaps[sketchmap];
    if (!genLayer || !sketchLayer) return null;
    try {
        return await Promise.resolve($.ajax({
            headers: { "X-CSRFToken": $.cookie("csrftoken") },
            url: `${getServiceUrl(service)}${path}`,
            type: 'POST',
            data: {
                basemapdata: JSON.stringify(genLayer.toGeoJSON()),
                sketchmapdata: JSON.stringify(sketchLayer.toGeoJSON())
            }
        }));
    } catch (e) {
        console.error(stage + ' failed for', sketchmap, e);
        __recordAnalysisFailure(sketchmap, null, __serviceError(stage, e));
        return null;
    }
}

function __genResult(sketchmap) {
    if (!genResultArray[sketchmap]) genResultArray[sketchmap] = {};
    return genResultArray[sketchmap];
}

async function gmdaLandmarksForSketch(sketchmap) {
    const r = await __postGenPair(sketchmap, 'gmda', '/gmda/calculateGMDA/', 'Buildings GMDA');
    if (!r) return;
    const g = __genResult(sketchmap);
    g.CanOrg = r.CanOrg; g.CanAcc = r.CanAcc; g.ScaBias = r.ScaBias;
    g.DistAcc = r.DistAcc; g.RotBias = r.RotBias; g.AngAcc = r.AngAcc;
    g.nTL = r.nTL; g.nDL = r.nDL;
    // 8-point MBRs of the used landmarks, redrawn when the sketch map is switched
    mbrLayersPerSketchmap.gmda[sketchmap] = { baseMbr: r.basemapMBR, sketchMbr: r.sketchmapMBR };
}

async function gmdaJunctionsForSketch(sketchmap) {
    const r = await __postGenPair(sketchmap, 'gmda', '/gmda/calculateJunctionGMDA/', 'Junctions GMDA');
    if (!r) return;
    const g = __genResult(sketchmap);
    g.Junc_CanOrg = r.CanOrg; g.Junc_CanAcc = r.CanAcc; g.Junc_ScaBias = r.ScaBias;
    g.Junc_DistAcc = r.DistAcc; g.Junc_RotBias = r.RotBias; g.Junc_AngAcc = r.AngAcc;
    g.Junc_nTL = r.nTL; g.Junc_nDL = r.nDL;

    // Sketch map junctions, reloaded when the user switches sketch maps.
    if (r.sketchmapJunctions) {
        junctionGeoJsonPerSketchmap[sketchmap] = r.sketchmapJunctions;
    }
    // Base map junctions, kept per sketch map too: the base map shows only the
    // selected sketch map's set (renderBaseJunctions), not every set stacked.
    if (r.basemapJunctions && r.basemapJunctions.features.length > 0) {
        junctionBaseGeoJsonPerSketchmap[sketchmap] = r.basemapJunctions;
    }
}

// Base map Junctions layer: the selected sketch map's base junctions, or
// nothing in the multiple-sketch-maps overview / when it has none.
function renderBaseJunctions() {
    layerGroup_junctions.clearLayers();
    if (typeof sketchOverviewActive !== 'undefined' && sketchOverviewActive) return;
    if (typeof sketchMaptitle === 'undefined' || !sketchMaptitle) return;
    var data = junctionBaseGeoJsonPerSketchmap[sketchMaptitle];
    if (!data) return;
    L.geoJSON(data, {
        pointToLayer: __junctionMarker,
        onEachFeature: __junctionTooltip
    }).addTo(layerGroup_junctions);
}

async function bdrLandmarksForSketch(sketchmap) {
    const r = await __postGenPair(sketchmap, 'bdr', '/bdr/calculateLandmarksBDR/', 'Buildings BDR');
    if (!r) return;
    const g = __genResult(sketchmap);
    g.Land_r = r.r; g.Land_DI = r.DI; g.Land_phi = r.phi;
    g.Land_theta = r.theta; g.Land_alpha1 = r.alpha1; g.Land_alpha2 = r.alpha2;
    mbrLayersPerSketchmap.bdr[sketchmap] = { baseMbr: r.basemapMBR, sketchMbr: r.sketchmapMBR };
}

async function bdrJunctionsForSketch(sketchmap) {
    const r = await __postGenPair(sketchmap, 'bdr', '/bdr/calculateJunctionsBDR/', 'Junctions BDR');
    if (!r) return;
    const g = __genResult(sketchmap);
    g.Junc_r = r.r; g.Junc_DI = r.DI; g.Junc_phi = r.phi;
    g.Junc_theta = r.theta; g.Junc_alpha1 = r.alpha1; g.Junc_alpha2 = r.alpha2;
}

// The ticked GMDA/BDR measures for one sketch map, in parallel.
// extras: {buildingsGMDA, junctionsGMDA, landmarksBDR, junctionsBDR}
function runExtrasForSketch(sketchmap, extras) {
    extras = extras || {};
    const jobs = [];
    if (extras.buildingsGMDA) jobs.push(gmdaLandmarksForSketch(sketchmap));
    if (extras.junctionsGMDA) jobs.push(gmdaJunctionsForSketch(sketchmap));
    if (extras.landmarksBDR)  jobs.push(bdrLandmarksForSketch(sketchmap));
    if (extras.junctionsBDR)  jobs.push(bdrJunctionsForSketch(sketchmap));
    return Promise.all(jobs);
}

// Show the junction layers of the active sketch map: its base junctions on
// the base map and its sketch junctions on the sketch map.
function refreshJunctionLayers() {
    renderBaseJunctions();
    if (typeof baseMap !== 'undefined' && baseMap) layerGroup_junctions.addTo(baseMap);
    if (typeof sketchMap !== 'undefined' && sketchMap !== null) {
        layerGroup_junctions_sm.clearLayers();
        if (sketchMaptitle && junctionGeoJsonPerSketchmap[sketchMaptitle]) {
            L.geoJSON(junctionGeoJsonPerSketchmap[sketchMaptitle], {
                pointToLayer: __junctionMarker,
                onEachFeature: __junctionTooltip
            }).addTo(layerGroup_junctions_sm);
        }
        layerGroup_junctions_sm.addTo(sketchMap);
    }
}


async function prepareDataForQualifier(index,GenBaseMap){
MMGeoJsonData = GenBaseMap.toGeoJSON();
    var count = 0;
    MMGeoJsonDataFiltered = {};
    SMGeoJsonDataFiltered = {};
    MMGeoJsonDataFiltered.type = "FeatureCollection";
    MMGeoJsonDataFiltered.features = [];

    for (var i in MMGeoJsonData.features){

        var group = MMGeoJsonData.features[i].properties.group;

        if(group != true){
            MMGeoJsonDataFiltered.features[count]=MMGeoJsonData.features[i];
            count = count + 1;
        }
        if(MMGeoJsonData.features[i].properties.genType3 != undefined && MMGeoJsonData.features[i].properties.genType3.includes("Multi-MultiOmissionMerge")){
            MMGeoJsonData.features[i].properties.id = 'G' + MMGeoJsonData.features[i].properties.groupID;
            MMGeoJsonDataFiltered.features[count]=MMGeoJsonData.features[i];
            count = count + 1;

        }
    }


SMGeoJsonData = ProcSketchMap.toGeoJSON();
    var count = 0;
    var streetGroupIdÁrray = [];
    var buildingGroupIdArray = [];


    SMGeoJsonDataFiltered.type = "FeatureCollection";
    SMGeoJsonDataFiltered.features = [];
    for (var i in SMGeoJsonData.features){
        var group = SMGeoJsonData.features[i].properties.group;
        var alignBoolean = SMGeoJsonData.features[i].properties.aligned;
        if(group != true && alignBoolean == true){
            SMGeoJsonDataFiltered.features[count]= SMGeoJsonData.features[i];
            count = count + 1;
        }
        else{
           if(group == true){
           if(SMGeoJsonData.features[i].properties.genType3 != undefined && SMGeoJsonData.features[i].properties.genType3.includes("Multi-MultiOmissionMerge")){
            SMGeoJsonData.features[i].properties.id = 'G' + SMGeoJsonData.features[i].properties.groupID;
            SMGeoJsonDataFiltered.features[count]=SMGeoJsonData.features[i];
            count = count + 1;
            }
            if(SMGeoJsonData.features[i].properties.otype == "Line"){
                streetGroupIdÁrray.push(SMGeoJsonData.features[i].properties.groupID);
            }
            if(SMGeoJsonData.features[i].properties.otype == "Polygon"){
                buildingGroupIdArray.push(SMGeoJsonData.features[i].properties.groupID);
            }
           }
        }

        if(alignBoolean == false){
             extraFeaturesCount = extraFeaturesCount + 1;
             extraFeaturesIds[index].push(SMGeoJsonData.features[i].properties.sid);
        }
    }
    // fileName = sketchFileName.split(".");
    // fileName = fName[0];
    StreetGroup = new Set(streetGroupIdÁrray);
    BuildingGroup = new Set(buildingGroupIdArray);


    return {metricdata: MMGeoJsonDataFiltered, sketchdata : SMGeoJsonDataFiltered}
}

function removeMissingFeatures(featureCollection) {

    return {
        type: "FeatureCollection",
        features: featureCollection.features.filter(feature => {

            const props = feature.properties;

            // remove unaligned
            if (props.aligned === false) return false;

            // remove explicitly missing
            if (props.missing === true) return false;

            // remove grouped raw elements
            if (props.group === true) return false;

            return true;
        })
    };
}


var GenHoverArray = [];

function Genhoverfunction(sketchLayer, GenBaseMap){
    sketchLayer.eachLayer(function(slayer){
    slayer.on('mouseover', function() {
       let hoveredID;
     hoveredID = slayer.feature.properties.id;
       if (sketchMap.hasLayer(linearOrdering)) {
                const projectionSM = intervalLookupSM[sketchMaptitle]?.[hoveredID];
                if (projectionSM) {
                    projectionLayerSM.clearLayers();
                    projectionLayerSM.addData(projectionSM);
                    projectionLayerSM.addTo(sketchMap);
                }
            }
        if(slayer.feature.properties.group != true){
        GenHoverArray.push(slayer.feature.properties.id);
        GenchangestyleOnHover(GenHoverArray,slayer.feature.properties.group,GenBaseMap,sketchLayer);
        }
        else
        {
        GenHoverArray.push(slayer.feature.properties.groupID);
        GenchangestyleOnHover(GenHoverArray,slayer.feature.properties.group,GenBaseMap,sketchLayer);
        }
    });
    slayer.on('mouseout', function() {
    GenHoverArray=[];
    GenStyleLayers(GenBaseMap);
    projectionLayerSM.clearLayers();
    });
    });

    GenBaseMap.eachLayer(function (glayer){
    glayer.on('mouseover', function(){
     let hoveredID;
     hoveredID = glayer.feature.properties.id;

       if (baseMap.hasLayer(linearOrdering)) {
                const projection = intervalLookup[sketchMaptitle]?.[hoveredID];
                if (projection) {
                    projectionLayer.clearLayers();
                    projectionLayer.addData(projection);
                    projectionLayer.addTo(baseMap);
                }
            }
    });
    glayer.on('mouseout', function() {
            projectionLayer.clearLayers();

        });


    });

    }

function GenchangestyleOnHover(Array,BooleanGroup,GenBaseMap,sketchLayer){
    console.log('check for proc layer',sketchLayer);
    if (!sketchLayer){
        sketchLayer = allOriginalSketchMaps[currentsketchMap];
    }

    Array=Array.flat();
    if (BooleanGroup != true){
     GenBaseMap.eachLayer(function(glayer){
     for (i in Array){
        if (glayer.feature.properties.id==Array[i]){
                glayer.setStyle({
            color: 'blue'   //or whatever style you wish to use;
        });
        }
    }

     });
     sketchLayer.eachLayer(function(slayer){
     for (i in Array){
        if (  slayer.feature.properties.sid == Array[i] ||
    slayer.feature.properties.id == Array[i]){
            slayer.setStyle({
            color: 'blue'   //or whatever style you wish to use;
        });
        }
    }
   });
   }
   else {

     GenBaseMap.eachLayer(function(glayer){
     for (i in Array){
        if (glayer.feature.properties.groupID==Array[i]){
                glayer.setStyle({
            color: 'blue'   //or whatever style you wish to use;
        });
        }
    }

     });
     sketchLayer.eachLayer(function(slayer){
     for (i in Array){
        if (slayer.feature.properties.groupID==Array[i]){
            slayer.setStyle({
            color: 'blue'   //or whatever style you wish to use;
        });
        }
    }
   });


   }

    }







// qaGroups: optional array naming the QA groups the user ticked, e.g.
//   ['buildings', 'streets', 'streetbuilding'].
// It is forwarded to analyzeQualitative which POSTs it to the accuracy
// service; the server skips any sub-measure whose group isn't listed.
// If omitted or empty, the server treats it as "all groups selected" so
// legacy callers keep working.
// extras: optional {buildingsGMDA, junctionsGMDA, landmarksBDR, junctionsBDR};
// the ticked ones run per sketch map, alongside completeness and QA.
async function analyseMultiMap (comp,acc,qaGroups,extras) {
if (BooleanEditSketchMode){
         saveSketchMap();
}
qaGroups = qaGroups || [];
extras = extras || {};
if (extras.junctionsGMDA) {
    // Base map junctions are collected from every sketch map during the run.
    layerGroup_junctions.clearLayers();
    junctionGeoJsonPerSketchmap = {};
    junctionBaseGeoJsonPerSketchmap = {};
}
    responseArray = {};
    genResultArray = {};
    mbrLayersPerSketchmap = { gmda: {}, bdr: {} };   // no MBRs left from an earlier run
    qualresponseArray = {};



    //Clear the Result table and add number of rows and columns in the table as per the number of uploaded sketch maps
    $("#OrderingofMaps tbody tr").remove();
    drawnItems = allOriginalSketchMaps[baseMaptitle] ;

    //Empty the variable tempallOriginalSketchMaps
    tempallOriginalSketchMaps = JSON.parse(JSON.stringify({}));


   //Load all the sketchmaps into temporary variable, leaving out the ones
   // the user agreed to skip (no annotated or no aligned features) and any
   // stored without features.
    var skipMaps = extras.skip || [];
    for ( var i in Object.keys(allOriginalSketchMaps)){
        var smName = Object.keys(allOriginalSketchMaps)[i];
        var smLayer = allOriginalSketchMaps[smName];
        if (smName == baseMaptitle || skipMaps.indexOf(smName) !== -1) continue;
        if (!smLayer || typeof smLayer.getLayers !== 'function' || smLayer.getLayers().length === 0) continue;
        tempallOriginalSketchMaps[smName] = smLayer;
    }

    // One result row per sketch map analysed. numbOfSM keeps its old meaning
    // (thumbnail-strip children, i.e. sketch maps + 3) for the loops that
    // use numbOfSM - 3, so they cover exactly the analysed sketch maps.
    numbOfSM = Object.keys(tempallOriginalSketchMaps).length + 3;
    var resultTable = document.getElementById("resultRows");
    for (var i = 0; i<numbOfSM-3;i++){
        rows[i] = resultTable.insertRow(i);
        cells[i] = new Array(28)
        for (var j=0;j<28;j++){
            cells[i][j]=rows[i].insertCell(j);
        }
   }


    for (var i in Object.keys(tempallOriginalSketchMaps)){
        var index = i;
        missingFeaturesIds[index]=[];
        extraFeaturesIds[index]=[];
        streetCountBeforeGen = 0;
        lmCountBeforeGen = 0;
        currentsketchMap = Object.keys(tempallOriginalSketchMaps)[i];
        sketchMapRowIndex[currentsketchMap] = index;

            GenBaseMap = null;
        ProcSketchMap = null;
        MMGeoJsonDataFiltered = {};
        SMGeoJsonDataFiltered = {};
        delete responseArray[currentsketchMap];
        delete qualresponseArray[currentsketchMap];
        delete genResultArray[currentsketchMap];
        qualRelationsBaseMap[index] = null;
        qualRelationsSketchMap[index] = null;
        drawnItems.eachLayer(function(blayer){
            if (blayer.feature.properties.group){
                        delete blayer.feature.properties.group;
                        delete blayer.feature.properties.groupID;
            }
                if (blayer.feature.properties.missing){
                delete blayer.feature.properties.missing;
            }
            $.each(AlignmentArray[currentsketchMap], function(j, item) {
                if(AlignmentArray[currentsketchMap][j].genType == "Abstraction to show existence"){
                    if((AlignmentArray[currentsketchMap][j].BaseAlign[0]).includes(blayer.feature.properties.id)){
                         blayer.feature.properties.group = true ;
                         blayer.feature.properties.groupID = j;
                    }
                }
            });
        });

        restoreBaseAlignment(AlignmentArray[currentsketchMap]);
        const analysisSketchItems = allOriginalSketchMaps[currentsketchMap];

        console.log("ANALYZING:",currentsketchMap,"drawnSketchItems now points to:",currentsketchMap);

        missingFeaturesCount = 0;
        extraFeaturesCount = 0;
        drawnItems.eachLayer(function(blayer){
            if (blayer.feature.properties.otype == "Line"){
                streetCountBeforeGen = streetCountBeforeGen + 1;
            }

            if (blayer.feature.properties.otype == "Polygon"){
                lmCountBeforeGen = lmCountBeforeGen + 1;
            }

            if (!blayer.feature.properties.aligned ){
                blayer.feature.properties.missing = true;
                missingFeaturesCount = missingFeaturesCount + 1;
                missingFeaturesIds[index].push(blayer.feature.properties.id);
            }
            else{
                delete blayer.feature.properties.missing;
            }
        });






        analysisSketchItems.eachLayer(function(slayer){
                if (slayer.feature.properties.group){
                        delete slayer.feature.properties.group;
                        delete slayer.feature.properties.groupID;
                    }
                $.each(AlignmentArray[currentsketchMap], function(j, item) {
                    if(AlignmentArray[currentsketchMap][j].genType == "Abstraction to show existence"){
                        if((AlignmentArray[currentsketchMap][j].SketchAlign[0]).includes(slayer.feature.properties.sid)){
                             slayer.feature.properties.group = true ;
                             slayer.feature.properties.groupID = j;
                        }
                }
                });
            });




// Construct the base URL dynamically
baseUrl = getServiceUrl('generalizations');

 $('#loading-spinner').show();

try {
    const resp = await Promise.resolve($.ajax({
      headers: { "X-CSRFToken": $.cookie("csrftoken") },
      url:  `${baseUrl}/generalizations/requestFME/`,
      type: 'POST',
      data: {
        csrfmiddlewaretoken: $.cookie("csrftoken"),
        basedata: JSON.stringify(drawnItems.toGeoJSON()),
        sketchdata: JSON.stringify(analysisSketchItems.toGeoJSON()),
        aligndata: JSON.stringify(AlignmentArray[currentsketchMap]),
        sketchmapName: JSON.stringify(currentsketchMap)
      }
    })).catch(function (e) { throw __serviceError('Generalization', e); });

    const fixedIndex = index;

    showSummaryPanel();
    const GenBasemapjson = await generalizedMapExtract(
      fixedIndex,
      currentsketchMap,
      { [currentsketchMap]: AlignmentArray[currentsketchMap] },
      resp
    );

    const processeddata = await prepareDataForQualifier(fixedIndex, GenBasemapjson.generalizedbasemap);


    let responseData = {};

    const completenessPromise = comp
      ? analyzeCompleteness(fixedIndex, currentsketchMap, processeddata.sketchdata, processeddata.metricdata)
      : Promise.resolve({});



    const qualitativePromise = acc
      ? analyzeQualitative(fixedIndex, currentsketchMap, removeMissingFeatures(processeddata.sketchdata), removeMissingFeatures(processeddata.metricdata), qaGroups)
      : Promise.resolve({});

    // GMDA/BDR for this sketch map, alongside completeness and QA. It never
    // rejects; it is awaited even if completeness/QA fail, so nothing writes
    // to this sketch map's results after the error handling below.
    const extrasPromise = runExtrasForSketch(currentsketchMap, extras);

    let completenessResponse, qualitativeResponse;
    try {
      [completenessResponse, qualitativeResponse] = await Promise.all([
        completenessPromise,
        qualitativePromise
      ]);
    } finally {
      await extrasPromise;
    }

    Object.assign(responseData, completenessResponse, qualitativeResponse);

    TemporaryAlignmentArray = JSON.parse(JSON.stringify(AlignmentArray));
    setResults_in_output_div(fixedIndex, responseData);
    // Fill this row's GMDA/BDR columns now, not after all sketch maps.
    populateGMDAResults();
    populateBDRResults();
    if (extras.junctionsGMDA) refreshJunctionLayers();
    // GMDA / BDR 8-point MBR layers of the sketch map on screen (filled, not switched on)
    // Skipped in the overview; selecting the sketch map draws them.
    if ((extras.buildingsGMDA || extras.landmarksBDR) && typeof sketchMaptitle !== 'undefined' && sketchMaptitle
            && !sketchOverviewActive) {
        renderMbrLayers(sketchMaptitle);
    }

  } catch (error) {
    console.error("Error during analysis:", error);
    var reason = __recordAnalysisFailure(currentsketchMap, null, error);
    delete responseArray[currentsketchMap];
    delete qualresponseArray[currentsketchMap];
    delete genResultArray[currentsketchMap];
    // Drop a generalized map left over from an earlier run, so GMDA/BDR
    // don't report stale numbers for a sketch map that just failed.
    delete allGenBaseMap[currentsketchMap];
    if (cells[index]) {
        cells[index][0].innerHTML = currentsketchMap;
        for (var c = 1; c <= 3; c++) {
            cells[index][c].innerHTML = "ERROR";
            cells[index][c].title = reason;   // hover to see why
            cells[index][c].style.cursor = "help";
        }
        }
  } finally {
    $('#loading-spinner').hide();
  }
}

// The loop above left the base map's 'aligned' flags on the last analysed
// sketch map. Put back the alignment of the sketch map that is selected,
// so later restyling (hover, clicks, show/hide missing) shows its features.
if (typeof sketchMaptitle !== 'undefined' && sketchMaptitle && AlignmentArray[sketchMaptitle]) {
    restoreBaseAlignment(AlignmentArray[sketchMaptitle]);
    if (!sketchOverviewActive) styleLayers();   // the overview keeps the base map neutral
}

}

function getServiceUrl(serviceName) {
    const hostName = window.location.hostname;
    const protocol = window.location.protocol;

    // If local dev, use direct ports from Docker
    if (hostName === 'localhost' || hostName === '127.0.0.1') {
        const portMap = {
            generalizations: 8001,
            completeness: 8002,
            qualitativerelations: 8003,
            validation:8004,
            gmda:8005,
            bdr:8006
        };
        return `${protocol}//${hostName}:${portMap[serviceName]}`;
    }

    // On cloud: use Apache reverse proxy paths
    return `${protocol}//${hostName}`;
}

function attachProcessedHover(procLayer){

    procLayer.eachLayer(function(slayer){

        slayer.on('mouseover', function(){

            let hoverarray = [];

            if (slayer.feature.properties.groupID){
                hoverarray.push(
                    slayer.feature.properties.groupID
                );
            }
            else{
                hoverarray.push(
                    slayer.feature.properties.id
                );
            }

            GenchangestyleOnHover(
                hoverarray,
                slayer.feature.properties.group === true,
                allGenBaseMap[sketchMaptitle],
                procLayer
            );
        });

        slayer.on('mouseout', function(){
            GenStyleLayers(allGenBaseMap[sketchMaptitle]);
            styleProcessedLayer(procLayer);

        });

    });
}

function generalizedMapExtract(index,currentsketchMap,alignmentArraySingleMap,resp){
 var amalgamation = 0;
 var collapse = 0 ;
 var omissionmerge = 0;
 var junctionmergecount = 0;
 var roundaboutcount = 0;
 var multibuildingscountMissing = 0;
 var weightedGenSum = 0;

 multiOmiMergeids[currentsketchMap] = [];
 roundaboutids[currentsketchMap] = [];
 junctionmergeids[currentsketchMap] = [];



                var randomnum = 110111;
                var wholeMapProc = JSON.parse(resp);
                var sketchMapProc=[];
                var baseMapProc=[];
                var multiOmiMergeCount = 0;
                var abstExiStreetscount = 0
                var abstExiBuildingsscount = 0;


  for (var i in Object.values(alignmentArraySingleMap)[0]){

  if (Object.values(alignmentArraySingleMap)[0][i].genType == "Amalgamation"){
   amalgamation = amalgamation + 1 ;
  }
  if (Object.values(alignmentArraySingleMap)[0][i].genType == "OmissionMerge"){
   omissionmerge = omissionmerge + 1 ;
  }
  if (Object.values(alignmentArraySingleMap)[0][i].genType == "Collapse"){
   collapse = collapse + 1 ;
  }
  }
                 $.each(wholeMapProc.features, function(i, item) {

                   weightedGenSum += Number(item.properties.gen_weight) || 0;

                   if(item.properties.Missingmultibuilding != null ) {
                    multibuildingscountMissing = item.properties.Missingmultibuilding;
                 }


                 if(item.properties.RoundAboutCount != null ) {
                    roundaboutcount = item.properties.RoundAboutCount;
                 }

                 if(item.properties.JunctionMergeCount != null ) {
                    junctionmergecount = item.properties.JunctionMergeCount;
                 }

                 if(item.properties.genType2 != null && item.properties.genType2.includes("JunctionMerge")){
                    junctionmergeids[currentsketchMap].push(item.properties.id);

                 }

                 if (item.properties.genType3 != null && item.properties.genType3.includes("Multi-MultiOmissionMerge") && item.properties.mapType != "Sketch"){
                    multiOmiMergeCount = multiOmiMergeCount + 1 ;
                    multiOmiMergeids[currentsketchMap].push(item.properties.id)
                 }
                 if(item.properties.genType1 != null && item.properties.genType1.includes("RoundAbout")){
                    roundaboutids[currentsketchMap].push(item.properties.id);
                 }

                  if (item.properties.genType != null && item.properties.genType.includes("Abstraction to show existence streets")){
                    abstExiStreetscount = abstExiStreetscount + 1 ;
                 }

                 if (item.properties.genType != null && item.properties.genType.includes("Abstraction to show existence buildings")){
                    abstExiBuildingsscount = abstExiBuildingsscount + 1 ;
                 }

                 if(item.properties.mapType == "Sketch"){
                    if (item.properties.groupID) {
                        const groupidNumeric = String(item.properties.groupID).replace(/\D/g, ''); // Extract numeric part
                        item.properties.id = groupidNumeric ? 'G' + groupidNumeric : ''; // Prefix 'g' to the numeric value
                    } else {
                        if (typeof item.properties.id != 'undefined')
                        item.properties.id = item.properties.id.toString();
                    }
                    if(item.properties.otype == "CircleMarker"){
                        item.properties.feat_type="Landmark";
                        }
                    sketchMapProc.push(item);
                 }
                 else{
                  if (item.properties.missing){
                  item.properties.id = randomnum;
                  }
                   if (item.properties.SketchAlign){
                    const sketchAlignValue = Object.values(item.properties.SketchAlign);

                    // Check for 'groupid' property first
                    if (item.properties.groupID) {
                        const groupidNumeric = String(item.properties.groupID).replace(/\D/g, ''); // Extract numeric part
                        item.properties.id = groupidNumeric ? 'G' + groupidNumeric : ''; // Prefix 'g' to the numeric value
                    } else {
                        // Fallback to use the first numeric value in SketchAlign
                        const numericPart = sketchAlignValue.toString().replace(/\D/g, '');
                        item.properties.id = numericPart ? String(numericPart) : '';
                    }
                //    if((JSON.parse(item.properties.SketchAlign)).toString() === item.properties.SketchAlign){
                //         item.properties.id=item.properties.SketchAlign
                //    }
                //    else{
                //         item.properties.id = Object.values(JSON.parse(item.properties.SketchAlign))[0][0].replace(/\D/g,'');
                //     }
                 }
                  baseMapProc.push(item);
                  randomnum = randomnum + 1;
                 }
                 });

               ProcSketchMap = L.geoJSON(sketchMapProc,{
                pointToLayer: function(feature, latlng){
                return L.circleMarker(latlng);
                }
                });

                styleProcessedLayer(ProcSketchMap);


                allProcessedSketchMaps[currentsketchMap] = ProcSketchMap;
                attachProcessedHover(ProcSketchMap);

                if (GenBaseMap != null) {
                    layerGroupBasemapGen.removeLayer(GenBaseMap);
                }

                GenBaseMap = L.geoJSON(baseMapProc);
                allGenBaseMap[currentsketchMap] = GenBaseMap;
                GenStyleLayers(GenBaseMap);
                Genhoverfunction(allOriginalSketchMaps[currentsketchMap],GenBaseMap);

                // On-route overlay: show only features with on_route === true
                // that were actually sketched (missing ones are hidden),
                // highlighted so the current adjacency classification is easy
                // to inspect against the base map.
                var onRouteLayer = L.geoJSON(baseMapProc, {
                    pane: 'onRoutePane',   // kept above all other layers
                    // Display only: the mouse passes through to the Generalized
                    // Map features below, whose hover drives Linear Ordering.
                    interactive: false,
                    filter: function (feature) {
                        var p = feature.properties || {};
                        return p.on_route === true && !p.missing;
                    },
                    style: function (feature) {
                        return (feature.geometry && feature.geometry.type === 'LineString')
                            ? { color: '#e6194b', weight: 4, opacity: 0.9 }
                            : { color: '#e6194b', weight: 2, fillColor: '#e6194b',
                                fillOpacity: 0.35 };
                    },
                    pointToLayer: function (feature, latlng) {
                        return L.circleMarker(latlng, {
                            pane: 'onRoutePane',
                            interactive: false,
                            radius: 6, color: '#e6194b', fillColor: '#e6194b',
                            fillOpacity: 0.6
                        });
                    }
                });
                allOnRouteLayer[currentsketchMap] = onRouteLayer;

                // Street-position overlay: colour streets by end vs middle so
                // the connectivity-based classification can be eyeballed.
                var streetPosLayer = L.geoJSON(baseMapProc, {
                    interactive: false,   // display only, like the On-route layer
                    filter: function (feature) {
                        return feature.geometry && feature.geometry.type === 'LineString'
                            && !(feature.properties || {}).missing;
                    },
                    style: function (feature) {
                        var pos = (feature.properties || {}).street_position;
                        if (pos === 'middle') {
                            return { color: '#3f8edc', weight: 4, opacity: 0.9 };   // blue
                        }
                        return { color: '#f58231', weight: 4, opacity: 0.9,         // orange
                                 dashArray: '4 4' };                                // dashed = end
                    }
                });
                allStreetPosLayer[currentsketchMap] = streetPosLayer;

                // Not in the multiple-sketch-maps overview: the base map stays
                // neutral there, and these are drawn when the sketch map is selected.
                if (currentsketchMap == sketchMaptitle && !sketchOverviewActive) {
                    layerGroupBasemapGen.clearLayers();   // e.g. this sketch map's map from an earlier run
                    allGenBaseMap[sketchMaptitle].addTo(layerGroupBasemapGen);
                    layerGroupOnRoute.clearLayers();
                    layerGroupStreetPos.clearLayers();
                    allOnRouteLayer[sketchMaptitle].addTo(layerGroupOnRoute);
                    allStreetPosLayer[sketchMaptitle].addTo(layerGroupStreetPos);
                }

                if (currentsketchMap == sketchMaptitle) {
                    sketchProcessedLayer.clearLayers();
                    sketchProcessedLayer.addLayer(
                    allProcessedSketchMaps[sketchMaptitle]
                );

            }

            genResultArray[currentsketchMap] = {};
            genResultArray[currentsketchMap].om = omissionmerge;
            genResultArray[currentsketchMap].abstExiStreets = abstExiStreetscount;
            genResultArray[currentsketchMap].amalgamation = amalgamation;
            genResultArray[currentsketchMap].junctionmerge = junctionmergecount;
            genResultArray[currentsketchMap].roundabout = roundaboutcount;
            genResultArray[currentsketchMap].collapse = collapse;
            genResultArray[currentsketchMap].om_multi = multiOmiMergeCount;
            genResultArray[currentsketchMap].absExiBuildings = abstExiBuildingsscount;
            genResultArray[currentsketchMap].totalGenStreets = parseInt(omissionmerge) + parseInt(multiOmiMergeCount)+ + parseInt(junctionmergecount) + parseInt(roundaboutcount) + parseInt(abstExiStreetscount);
            genResultArray[currentsketchMap].totalGenBuildings = parseInt(amalgamation) + parseInt(collapse) + parseInt(abstExiBuildingsscount);
            genResultArray[currentsketchMap].overallGen =  genResultArray[currentsketchMap].totalGenStreets +  genResultArray[currentsketchMap].totalGenBuildings ;
            genResultArray[currentsketchMap].overallGenWeighted = weightedGenSum;
             return {generalizedbasemap : GenBaseMap, generalizationresult : genResultArray}

 }

function styleProcessedLayer(procLayer) {

    if (!procLayer) return;

    procLayer.eachLayer(function(slayer){

        if (slayer.feature.properties.selected){
            slayer.setStyle({
                weight: 12
            });
        }

        if (
            !slayer.feature.properties.selected &&
            !slayer.feature.properties.aligned &&
            !slayer.feature.properties.isRoute
        ){
            slayer.setStyle({
                opacity: 0.7,
                weight: 5,
                color: "#e8913a",
                fillColor: "#e8913a",
                dashArray: [5,5]
            });
        }

        if (
            !slayer.feature.properties.selected &&
            slayer.feature.properties.aligned &&
            !slayer.feature.properties.isRoute
        ){
            slayer.setStyle({
                opacity: 0.7,
                weight: 5,
                color: "#e8913a",
                fillColor: "#e8913a",
                dashArray: null
            });
        }

        if (
            !slayer.feature.properties.selected &&
            !slayer.feature.properties.aligned &&
            slayer.feature.properties.isRoute == "Yes"
        ){
            slayer.setStyle({
                opacity: 0.7,
                weight: 5,
                color: "red",
                fillColor: "red",
                dashArray: [5,5]
            });
        }

        if (
            !slayer.feature.properties.selected &&
            slayer.feature.properties.aligned &&
            slayer.feature.properties.isRoute == "Yes"
        ){
            slayer.setStyle({
                opacity: 0.7,
                weight: 5,
                color: "red",
                fillColor: "red",
                dashArray: null
            });
        }
    });
}


async function analyzeCompleteness(index, currentsketchMap, processedSketch, processedMetric) {

    return new Promise((resolve, reject) => {
        // Use service URL builder function to build the base URL
        baseUrl = getServiceUrl('completeness');
        $.ajax({
            headers: { "X-CSRFToken": $.cookie("csrftoken") },
            url: `${baseUrl}/completeness/analyzeCompleteness/`,
            type: 'POST',
            data: {
                sketchFileName: currentsketchMap,
                metricFileName: "basemapFor" + currentsketchMap,
                sketchdata: JSON.stringify(processedSketch),
                metricdata: JSON.stringify(processedMetric)
            },
            success: function(response) {
                responseArray[currentsketchMap] = response;
                resolve(response); // ✅ Resolving the response
            },
            error: function(jqXHR, textStatus, errorThrown) {
                console.error('Error in completeness analysis:', errorThrown);
                reject(__serviceError('Completeness', jqXHR));
            }
        });
    });
}

// Linear Ordering lines shown on hover. Own pane (ensureTopPanes) keeps them
// above every other layer; not interactive, so a line drawn over the hovered
// feature does not count as the mouse leaving it (which would clear the line).
const projectionLayer = L.geoJSON(null, {
  pane: 'linearOrderingPane',
  interactive: false,
  style: {
    color: "#0ced10",
    weight: 8
  }
});

const projectionLayerSM = L.geoJSON(null, {
  pane: 'linearOrderingPane',
  interactive: false,
  style: {
    color: "#0ced10",
    weight: 8
  }
});
async function analyzeQualitative(index, currentsketchMap, processedSketch, processedMetric, qaGroups) {
    return new Promise((resolve, reject) => {
        // Use service URL builder function to build the base URL
        baseUrl = getServiceUrl('qualitativerelations');
        $.ajax({
            headers: { "X-CSRFToken": $.cookie("csrftoken") },
            url:  `${baseUrl}/accuracy/analyzeQualitative/`,
            type: 'POST',
            data: {
                sketchFileName: currentsketchMap,
                metricFileName: "basemapFor" + currentsketchMap,
                sketchdata: JSON.stringify(processedSketch),
                metricdata: JSON.stringify(processedMetric),
                // Comma-separated list of selected QA groups (see analyseMultiMap).
                // Empty string -> server defaults to running every group.
                qa_groups: (qaGroups || []).join(',')
            },
            success: function(response) {
                const linearOrderingEntry = response.mmqcn.constraint_collection.find(c => c.relation_set === "linearOrdering");
                const intervalFeatures = linearOrderingEntry?.modifiers?.interval_features || [];

                if (!intervalLookup[currentsketchMap]) {
                        intervalLookup[currentsketchMap] = {};
                }
                if (!intervalLookupSM[currentsketchMap]) {
                        intervalLookupSM[currentsketchMap] = {};
                }

                intervalFeatures.forEach(f => {
                    intervalLookup[currentsketchMap][f.properties.id] = f;
                });

                const linearOrderingEntrySM = response.smqcn.constraint_collection.find(c => c.relation_set === "linearOrdering");
                const intervalFeaturesSM = linearOrderingEntrySM?.modifiers?.interval_features || [];
                intervalFeaturesSM.forEach(f => {
                    intervalLookupSM[currentsketchMap][f.properties.id] = f;
                });
                qualresponseArray[currentsketchMap] = response.qualitative_results;
                if (typeof storeOPRA === 'function') storeOPRA(currentsketchMap, response);
                qualRelationsBaseMap[index] = response.mmqcn;
                qualRelationsSketchMap[index] = response.smqcn;
                resolve(response.qualitative_results);
                $('#loading-spinner').show();
            },
            error: function(jqXHR, textStatus, errorThrown) {
                console.error('Error in qualitative analysis:', errorThrown);
                reject(__serviceError('Qualitative accuracy', jqXHR));
            },
        });
    });
}


function GenStyleLayers(generalizedmap) {
    if (BooleanMissingFeature) {
        generalizedmap.eachLayer(function (glayer) {
            if (!glayer.feature.properties.selected && glayer.feature.properties.missing == true && !glayer.feature.properties.isRoute) {
                glayer.setStyle({ opacity: 0, weight: 0, color: "#e8913a", dashArray: [5, 5] });

                // Fixed: Extract element safely first, then assign opacity
                const tooltipEl = glayer.getTooltip()?.getElement();
                if (tooltipEl) tooltipEl.style.opacity = '0';
            }
            if (!glayer.feature.properties.selected && !glayer.feature.properties.missing && !glayer.feature.properties.isRoute) {
                glayer.setStyle({ opacity: 0.7, weight: 5, color: "#e8913a", dashArray: null });
            }
            if (!glayer.feature.properties.selected && glayer.feature.properties.missing == true && glayer.feature.properties.isRoute == "Yes") {
                glayer.setStyle({ opacity: 0, weight: 0, color: "red", dashArray: [5, 5] });

                // Fixed
                const tooltipEl = glayer.getTooltip()?.getElement();
                if (tooltipEl) tooltipEl.style.opacity = '0';
            }
            if (!glayer.feature.properties.selected && !glayer.feature.properties.missing && glayer.feature.properties.isRoute == "Yes") {
                glayer.setStyle({ opacity: 0.7, weight: 5, color: "red", dashArray: null });
            }
        });
    } else {
        generalizedmap.eachLayer(function (glayer) {
            if (!glayer.feature.properties.selected && glayer.feature.properties.missing == true && !glayer.feature.properties.isRoute) {
                glayer.setStyle({ opacity: 0.7, weight: 5, color: "#e8913a", dashArray: [5, 5] });

                // Fixed
                const tooltipEl = glayer.getTooltip()?.getElement();
                if (tooltipEl) tooltipEl.style.opacity = '1';
            }
            if (!glayer.feature.properties.selected && !glayer.feature.properties.missing && !glayer.feature.properties.isRoute) {
                glayer.setStyle({ opacity: 0.7, weight: 5, color: "#e8913a", dashArray: null });
            }
            if (!glayer.feature.properties.selected && glayer.feature.properties.missing == true && glayer.feature.properties.isRoute == "Yes") {
                glayer.setStyle({ opacity: 0.7, weight: 5, color: "red", dashArray: [5, 5] });

                // Fixed
                const tooltipEl = glayer.getTooltip()?.getElement();
                if (tooltipEl) tooltipEl.style.opacity = '1';
            }
            if (!glayer.feature.properties.selected && !glayer.feature.properties.missing && glayer.feature.properties.isRoute == "Yes") {
                glayer.setStyle({ opacity: 0.7, weight: 5, color: "red", dashArray: null });
            }
        });
    }
}




function compWeightedOn(){
    var el = document.getElementById('chkCompWeighted');
    return !!(el && el.checked);
}
function genWeightedOn(){
    var el = document.getElementById('chkGenWeighted');
    return !!(el && el.checked);
}

// Completeness as a percentage with 2 decimals, or "--" when there is
// nothing to compare against (0/0: e.g. a base map without streets).
function __completenessPct(num, den) {
    return den > 0 ? (num / den * 100).toFixed(2) : "--";
}

// Weighted completeness from the completeness service. It returns 0.0 for
// 0/0, so the total weight (the denominator) decides: 0 -> "--".
// `missing` is what to show when the service sent no weighted value.
function __weightedCompleteness(value, totalWeight, missing) {
    if (value == null) return missing;
    if (totalWeight === 0) return "--";
    return value;
}

function setResults_in_output_div(index,resp){
       var cw = compWeightedOn();
       var gw = genWeightedOn();
       var gen = genResultArray[resp.sketchMapID];
       var streetComp = __completenessPct(resp.totalSketchedStreets + gen.abstExiStreets, resp.toal_mm_streets + gen.abstExiStreets);
       var lmComp = __completenessPct(resp.totalSketchedLandmarks + gen.absExiBuildings, resp.total_mm_landmarks + gen.absExiBuildings);
       cells[index][0].innerHTML = resp.sketchMapID;
       cells[index][2].innerHTML = gen.overallGen + (gw ? " (W: " + gen.overallGenWeighted + ")" : "");
       cells[index][1].innerHTML = streetComp + "   " + lmComp + (cw ? " (W: " + __weightedCompleteness(resp.streetWeightedCompleteness, resp.totalStreetWeight, "-") + "  " + __weightedCompleteness(resp.landmarkWeightedCompleteness, resp.totalLandmarkWeight, "-") + ")" : "");
       cells[index][3].innerHTML = resp.precision + "    " + resp.recall;

}

function findCommonElements3(arr1, arr2) {
    return arr1.some(item => arr2.includes(item))
}


$( "#exportAsCSV" ).on( "click", function() {
var GeneralizationCSV = [];
var QualRelationsBaseMapCSV = [];
var QualRelationsSketchMapCSV = [];
var CompletenessSummaryCSV = [];
var GeneralizationSummaryCSV = [];
var QASummaryCSV = [];
var OverallSummaryCsv = [];
var GMDASummaryCSV = [];
var BDRSummaryCSV = [];


//COMPLETENESS


if (Object.keys(responseArray)!=0){
for (var i in Object.keys(responseArray)){
        var sketchmap = Object.keys(responseArray)[i];
        var OverallCompleteness = (parseInt(responseArray[sketchmap].totalSketchedStreets) + parseInt(responseArray[sketchmap].totalSketchedLandmarks))/(parseInt(responseArray[sketchmap].toal_mm_streets) + parseInt(responseArray[sketchmap].total_mm_landmarks))
        CompletenessSummaryCSV.push(sketchmap);
        CompletenessSummaryCSV.push("Completeness");
        CompletenessSummaryCSV.push("Spatial Features , Features in Original Metric map, Features in Generalized Metric map (Excluding Groups) , Drawn Features in Sketch map (Excluding Group), Completeness");
        // The service sends 0.0 for 0/0; show "--" when the base count is 0.
        CompletenessSummaryCSV.push("Street segments(excluding group alignments)" + "," + streetCountBeforeGen + "," + responseArray[sketchmap].toal_mm_streets + "," + responseArray[sketchmap].totalSketchedStreets + ',' + (responseArray[sketchmap].toal_mm_streets > 0 ? responseArray[sketchmap].streetCompleteness : "--") );
        CompletenessSummaryCSV.push("Landmarks(excluding group alignments)" + "," + lmCountBeforeGen + "," + responseArray[sketchmap].total_mm_landmarks + "," + responseArray[sketchmap].totalSketchedLandmarks + ',' + (responseArray[sketchmap].total_mm_landmarks > 0 ? responseArray[sketchmap].landmarkCompleteness : "--"));
        CompletenessSummaryCSV.push("No. of group alignments in Streets" + "," + genResultArray[sketchmap].abstExiStreets);
        CompletenessSummaryCSV.push("No. of groups alignments in Landmarks" + "," + genResultArray[sketchmap].absExiBuildings);
        CompletenessSummaryCSV.push("Street segments(including group alignments)" + "," + streetCountBeforeGen + "," + (responseArray[sketchmap].toal_mm_streets +genResultArray[sketchmap].abstExiStreets)  + "," + (responseArray[sketchmap].totalSketchedStreets+genResultArray[sketchmap].abstExiStreets) + ',' + __completenessPct(responseArray[sketchmap].totalSketchedStreets+genResultArray[sketchmap].abstExiStreets, responseArray[sketchmap].toal_mm_streets +genResultArray[sketchmap].abstExiStreets));
        CompletenessSummaryCSV.push("Landmarks(including group alignments)" + "," + lmCountBeforeGen + "," + (responseArray[sketchmap].total_mm_landmarks+ genResultArray[sketchmap].absExiBuildings) + "," + (responseArray[sketchmap].totalSketchedLandmarks+ genResultArray[sketchmap].absExiBuildings) + ',' + __completenessPct(responseArray[sketchmap].totalSketchedLandmarks+ genResultArray[sketchmap].absExiBuildings, responseArray[sketchmap].total_mm_landmarks+ genResultArray[sketchmap].absExiBuildings));
        CompletenessSummaryCSV.push("Missing Features,\"" + missingFeaturesIds[i].join(",") + "\"");
        CompletenessSummaryCSV.push("ExtraFeatures" + "," + extraFeaturesIds[i]);
        var streetcomp = (responseArray[sketchmap].totalSketchedStreets+genResultArray[sketchmap].abstExiStreets)/(responseArray[sketchmap].toal_mm_streets +genResultArray[sketchmap].abstExiStreets)*100;
        var buildingcomp = (responseArray[sketchmap].totalSketchedLandmarks+ genResultArray[sketchmap].absExiBuildings)/(responseArray[sketchmap].total_mm_landmarks+ genResultArray[sketchmap].absExiBuildings)*100
        CompletenessSummaryCSV.push("AverageCompleteness" + "," + (streetcomp + buildingcomp)/2);
        var totalFeaturecountinBasemap = (responseArray[sketchmap].toal_mm_streets +genResultArray[sketchmap].abstExiStreets)+(responseArray[sketchmap].total_mm_landmarks+ genResultArray[sketchmap].absExiBuildings)
        var totalFeaturecountinSketchmap = (responseArray[sketchmap].totalSketchedStreets+genResultArray[sketchmap].abstExiStreets) + (responseArray[sketchmap].totalSketchedLandmarks+ genResultArray[sketchmap].absExiBuildings)
        CompletenessSummaryCSV.push("OverallCompleteness" + "," + __completenessPct(totalFeaturecountinSketchmap, totalFeaturecountinBasemap) );
        CompletenessSummaryCSV.push("   ");
}
}

//GENERALIZATION
/*for (var i in Object.keys(genResultArray)){
        var sketchmap = Object.keys(genResultArray)[i];
        GeneralizationSummaryCSV.push(sketchmap);
        GeneralizationSummaryCSV.push("Generalization");
        GeneralizationSummaryCSV.push("Generalization in Streets , Count");
        GeneralizationSummaryCSV.push("Omission Merge" + "," + genResultArray[sketchmap].om);
        GeneralizationSummaryCSV.push("Omission Merge (many-many)" + ',' + genResultArray[sketchmap].om_multi);
        GeneralizationSummaryCSV.push("Abstraction to show existence" + ',' + genResultArray[sketchmap].abstExiStreets);
        GeneralizationSummaryCSV.push("Junction Merge" + "," + genResultArray[sketchmap].junctionmerge);
        GeneralizationSummaryCSV.push("Roundabout Collapse" + "," + genResultArray[sketchmap].roundabout);
        GeneralizationSummaryCSV.push("Total" + ',' + genResultArray[sketchmap].totalGenStreets );
        GeneralizationSummaryCSV.push("   ");
        GeneralizationSummaryCSV.push("Generalization in Buildings , Count");
        GeneralizationSummaryCSV.push("Amalgamation" + ',' + genResultArray[sketchmap].amalgamation);
        GeneralizationSummaryCSV.push("Collapse" + ',' + genResultArray[sketchmap].collapse);
        GeneralizationSummaryCSV.push("Abstraction to show existence" + ',' + genResultArray[sketchmap].absExiBuildings);
        GeneralizationSummaryCSV.push("Total" + ',' + genResultArray[sketchmap].totalGenBuildings);
        GeneralizationSummaryCSV.push("   ");
        GeneralizationSummaryCSV.push("Overall Generalization" + ',' + genResultArray[sketchmap].overallGen);
        GeneralizationSummaryCSV.push("    ");
        GeneralizationSummaryCSV.push("   ");
}*/


//QUALITATIVE ACCURACY

// Each relation_set belongs to one of three domain groups. The per-sketchmap
// relations file is rewritten so these show up under a group header.
// Relation-set names as the QA service returns them ("RCC8" while RCC11 is
// switched off; "DE9IM : line_polygon" from qualify_DE9IM_linepolygon). The
// older names stay listed in case those qualifiers are switched back.
var __qaGroups = [
    ["Buildings-only",   ["RCC8", "rcc11", "RCC11"]],
    ["Streets-only",     ["streetTopology", "opra"]],
    ["Street-building",  ["DE9IM : line_polygon", "de9im", "leftRight", "linearOrdering"]]
];

function __writeGroupedRelations(csvArr, collection, lookups) {
    // Index the collection by its relation_set key.
    var byName = {};
    for (var x in collection) {
        var cc = collection[x];
        if (cc && cc.relation_set) byName[cc.relation_set] = cc;
    }
    __qaGroups.forEach(function(group) {
        var groupLabel = group[0];
        var relSets = group[1];
        var hits = relSets.filter(function(rs){ return byName[rs]; });
        if (hits.length === 0) return;
        csvArr.push("== " + groupLabel + " ==, , ");
        hits.forEach(function(rs) {
            var cc = byName[rs];
            csvArr.push(" " + "," + cc.relation_set + "," + " ");
            for (var y in cc.constraints) {
                var c = cc.constraints[y];
                csvArr.push(
                    resolveGenId(c["obj 1"], lookups) + "," +
                    resolveGenId(c["obj 2"], lookups) + "," +
                    c["relation"]
                );
            }
        });
    });
    // Append anything whose relation_set wasn't in __qaGroups (defensive).
    var listed = {};
    __qaGroups.forEach(function(g){ g[1].forEach(function(n){ listed[n] = 1; }); });
    var unlisted = Object.keys(byName).filter(function(n){ return !listed[n]; });
    if (unlisted.length > 0) {
        csvArr.push("== Other ==, , ");
        unlisted.forEach(function(rs) {
            var cc = byName[rs];
            csvArr.push(" " + "," + cc.relation_set + "," + " ");
            for (var y in cc.constraints) {
                var c = cc.constraints[y];
                csvArr.push(
                    resolveGenId(c["obj 1"], lookups) + "," +
                    resolveGenId(c["obj 2"], lookups) + "," +
                    c["relation"]
                );
            }
        });
    }
}

if (Object.keys(qualresponseArray)!=0){
     for (var i = 0; i < numbOfSM - 3; i++){
    QualRelationsBaseMapCSV[i]   = ["Object 1 , Object 2, Relations"];
    QualRelationsSketchMapCSV[i] = ["Object 1, Object 2, Relations"];

    const sketchmap = Object.keys(qualresponseArray)[i];
    const lookups   = buildGenIdLookups(TemporaryAlignmentArray[sketchmap]);

    if (qualRelationsBaseMap[i]){
        __writeGroupedRelations(QualRelationsBaseMapCSV[i],   qualRelationsBaseMap[i].constraint_collection,   lookups);
        __writeGroupedRelations(QualRelationsSketchMapCSV[i], qualRelationsSketchMap[i].constraint_collection, lookups);
    }
}


// Build one summary block per sketchmap, grouped into three sections:
//   Buildings-only  -> RCC11
//   Streets-only    -> Street Topology + OPRA
//   Street-building -> DE9IM + Left/Right + Linear Ordering
// A measure that was skipped on the server comes back as null for its
// numeric fields; render it as a blank cell with a trailing " (skipped)".
function __qaCell(v) {
    return (v === null || v === undefined) ? "" : v;
}
function __qaRow(label, resp, keys) {
    var vals = keys.map(function(k){ return __qaCell(resp[k]); });
    var isSkipped = keys.every(function(k){ return resp[k] === null || resp[k] === undefined; });
    var suffix = isSkipped ? " (skipped)" : "";
    return label + suffix + "," + vals.join(",");
}

for (var i in Object.keys(qualresponseArray)){
        var sketchmap = Object.keys(qualresponseArray)[i];
        var r = qualresponseArray[sketchmap];
        QASummaryCSV.push(sketchmap);
        QASummaryCSV.push("Correctness");
        QASummaryCSV.push("Qualitative Spatial Aspects , Relations in Base map , Relations in Sketch Map , Correct Relations, Wrong Relations, Missing Relations, Accuracy Rate (%)");

        QASummaryCSV.push("-- Buildings-only --");
        QASummaryCSV.push(__qaRow("Topological Relations between Landmarks and Regions", r,
            ["totalRCC11Relations_mm","totalRCC11Relations","correctRCC11Relations","wrongMatchedRCC11rels","missingRCC11rels","correctnessAccuracy_rcc11"]));

        QASummaryCSV.push("-- Streets-only --");
        QASummaryCSV.push(__qaRow("Connectivity of street segments", r,
            ["total_streetTop_rels_mm","total_streetTop_rels_sm","matched_streetTop_rels","wrong_matched_streetTop_rels","missing_streetTop_rels","correctnessAccuracy_streetTop"]));
        QASummaryCSV.push(__qaRow("Relative Orientation of Connected Street-segments", r,
            ["total_opra_rels_mm","total_opra_rels_sm","matched_opra_rels","wrong_matched_opra_rels","missing_opra_rels","correctnessAccuracy_opra"]));

        QASummaryCSV.push("-- Street-building --");
        QASummaryCSV.push(__qaRow("Topological Relations between street-segments and regions/landmarks", r,
            ["total_DE9IM_rels_mm","total_DE9IM_rels_sm","matched_DE9IM_rels","wrong_matched_DE9IM_rels","missing_DE9IM_rels","correctnessAccuracy_DE9IM"]));
        QASummaryCSV.push(__qaRow("Linear Ordering of Landmarks along Street Segments", r,
            ["total_lO_rels_mm","total_LO_rels_sm","matched_LO_rels","wrong_matched_LO_rels","missing_LO_rels","correctnessAccuracy_LO"]));
        QASummaryCSV.push(__qaRow("Left-Right Relations of Landmarks wrt. Street-segments", r,
            ["total_LR_rels_mm","total_LR_rels_sm","matched_LR_rels","wrong_matched_LR_rels","missing_LR_rels","correctnessAccuracy_LR"]));

        QASummaryCSV.push("    ");
}

}





for (var i in Object.keys(tempallOriginalSketchMaps)){

    // ... (missing/extra lines unchanged)
}


GeneralizationCSV.push("Sketch Map , BaseId , SketchId , GenId , Generalization Type");

 for (var i in Object.keys(tempallOriginalSketchMaps)){

  var sketchmap = Object.keys(tempallOriginalSketchMaps)[i];
    const lookups = buildGenIdLookups(TemporaryAlignmentArray[sketchmap]);

    if (TemporaryAlignmentArray[sketchmap]){
        // ... (your existing genType adjustments, unchanged)

        Object.keys(TemporaryAlignmentArray[sketchmap]).forEach(function(key) {
            if (key === "checkAlignnum") return;
            // ... (your existing genType mutation block, unchanged)

            const entry  = TemporaryAlignmentArray[sketchmap][key];
            const baseIds = entry.BaseAlign[0] || [];
            const sorted  = Array.from(new Set(baseIds.map(Number))).sort((a,b) => a - b);
            const genId   = 'g.' + sorted.join('.');

            GeneralizationCSV.push(
                (sketchmap ?? "") + ',' +
                (baseIds?.toString()?.replaceAll(",", " ") ?? "") + ',' +
                (entry?.SketchAlign?.[0]?.toString()?.replaceAll(",", " ") ?? "") + ',' +
                (genId ?? "") + ',' +
                (entry?.genType?.toString() ?? "")
            );
        });
    }

       GeneralizationCSV.push(sketchmap + ',' + "Features missing in sketch map,\"" + missingFeaturesIds[i].join(",") + "\"");
        GeneralizationCSV.push(sketchmap + ',' + "Features drawn extra in sketch map, " + extraFeaturesIds[i].toString());
        GeneralizationCSV.push("   ");

     }



  var _cw = compWeightedOn();
  var _gw = genWeightedOn();
  OverallSummaryCsv.push(
    "Base Map,Sketch Maps,Generalization," + (_gw ? "Generalization_Weighted," : "") + "Completeness_Streets(%),Completeness_Buildings(%)," + (_cw ? "Completeness_Streets_Weighted(%),Completeness_Buildings_Weighted(%),Completeness_Overall_Weighted(%)," : "") + "QualitativeAccuracy_Recall,QualitativeAccuracy_Precision,Generalization_OmissionMerge,Generalization_OmissionMerge(many-many),Generalization_Street_AbstractionToShowExistence,Generalization_JuctionMerge,Generalization_RoundaboutCollapse,Generalization_Amalgamation,Generalization_Collapse,Generalization_Building_AbstractionToShowExistence,QualitativeAccuracy_BuildingTopology(RCC8),QualitativeAccuracy_StreetBuildingTopology(DE9IM),QualitativeAccuracy_StreetsOrientation(OPRA),QualitativeAccuracy_StreetsConnectedness,QualitativeAccuracy_BuildingRoute_LeftRight,QualitativeAccuracy_BuildingRoute_LinearOrdering,GMDA_Buildings_CanOrg,GMDA_Buildings_CanAcc, GMDA_Buildings_ScaBias,GMDA_Buildings_DistAcc,GMDA_Buildings_RotBias,GMDA_Buildings_AngAcc,GMDA_Junctions_CanOrg,GMDA_Junctions_CanAcc, GMDA_Junctions_ScaBias,GMDA_Junctions_DistAcc,GMDA_Junctions_RotBias,GMDA_Junctions_AngAcc,Buildings_Correlation,Buildings_DistortionIndex,Buildings_ScaleFactor,Buildings_Rotation,Buildings_X-Shift,Buildings_Y-Shift,Junctions_Correlation,Junctions_DistortionIndex,Junctions_ScaleFactor,Junctions_Rotation,Junctions_X-Shift,Junctions_Y-Shift"
);

for (var i in Object.keys(genResultArray)) {


    var sketchmap = Object.keys(genResultArray)[i];
    var comp = responseArray[sketchmap];
    var qa = qualresponseArray[sketchmap];

    // Safety checks
    if (!comp) continue;

    // Strings: 2-decimal percentages, or "--" for 0/0.
    var streetCompleteness = __completenessPct(
        comp.totalSketchedStreets + genResultArray[sketchmap].abstExiStreets,
        comp.toal_mm_streets + genResultArray[sketchmap].abstExiStreets);

    var landmarkCompleteness = __completenessPct(
        comp.totalSketchedLandmarks + genResultArray[sketchmap].absExiBuildings,
        comp.total_mm_landmarks + genResultArray[sketchmap].absExiBuildings);

var recall = qa ? qa.recall : "";
var precision = qa ? qa.precision : "";

    OverallSummaryCsv.push(
        baseMaptitle + "," +
        sketchmap + "," +
        genResultArray[sketchmap].overallGen + "," +
        (_gw ? (genResultArray[sketchmap].overallGenWeighted + ",") : "") +
        streetCompleteness + "," +
        landmarkCompleteness + "," +
        (_cw ? (__weightedCompleteness(comp.streetWeightedCompleteness, comp.totalStreetWeight, "") + "," + __weightedCompleteness(comp.landmarkWeightedCompleteness, comp.totalLandmarkWeight, "") + "," + (comp.overallWeightedCompleteness != null ? comp.overallWeightedCompleteness : "") + ",") : "") +
        recall + "," +
        precision+ "," +
        genResultArray[sketchmap].om + "," +
        genResultArray[sketchmap].om_multi + "," +
        genResultArray[sketchmap].abstExiStreets + "," +
        genResultArray[sketchmap].junctionmerge+ "," +
        genResultArray[sketchmap].roundabout +','+
        genResultArray[sketchmap].amalgamation + ','+
        genResultArray[sketchmap].collapse+ ','+
        genResultArray[sketchmap].absExiBuildings + "," +
        qualresponseArray[sketchmap].correctnessAccuracy_rcc11  + "," +
        qualresponseArray[sketchmap].correctnessAccuracy_DE9IM + "," +
        qualresponseArray[sketchmap].correctnessAccuracy_opra + "," +
        qualresponseArray[sketchmap].correctnessAccuracy_streetTop+ "," +
        qualresponseArray[sketchmap].correctnessAccuracy_LR +','+
       qualresponseArray[sketchmap].correctnessAccuracy_LO +','+
        (genResultArray[sketchmap].CanOrg  !== undefined ? genResultArray[sketchmap].CanOrg : "") + ","+
        (genResultArray[sketchmap].CanAcc  !== undefined ? genResultArray[sketchmap].CanAcc : "") + ","+
        (genResultArray[sketchmap].ScaBias !== undefined ? genResultArray[sketchmap].ScaBias : "") + ","+
        (genResultArray[sketchmap].DistAcc !== undefined ? genResultArray[sketchmap].DistAcc : "") + ","+
        (genResultArray[sketchmap].RotBias !== undefined ? genResultArray[sketchmap].RotBias : "") + ","+
        (genResultArray[sketchmap].AngAcc  !== undefined ? genResultArray[sketchmap].AngAcc : "") + ","+
        (genResultArray[sketchmap].Junc_CanOrg   !== undefined ? genResultArray[sketchmap].Junc_CanOrg : "") + ","+
        (genResultArray[sketchmap].Junc_CanAcc   !== undefined ? genResultArray[sketchmap].Junc_CanAcc : "") + ","+
        (genResultArray[sketchmap].Junc_ScaBias  !== undefined ? genResultArray[sketchmap].Junc_ScaBias : "") + ","+
        (genResultArray[sketchmap].Junc_DistAcc  !== undefined ? genResultArray[sketchmap].Junc_DistAcc : "") + ","+
        (genResultArray[sketchmap].Junc_RotBias  !== undefined ? genResultArray[sketchmap].Junc_RotBias : "") + ","+
        (genResultArray[sketchmap].Junc_AngAcc   !== undefined ? genResultArray[sketchmap].Junc_AngAcc : "") + "," + 
        (genResultArray[sketchmap].Land_r !== undefined ? genResultArray[sketchmap].Land_r : "") + "," +
        (genResultArray[sketchmap].Land_DI !== undefined ? genResultArray[sketchmap].Land_DI : "") + "," +
        (genResultArray[sketchmap].Land_phi !== undefined ? genResultArray[sketchmap].Land_phi : "") + "," +
        (genResultArray[sketchmap].Land_theta !== undefined ? genResultArray[sketchmap].Land_theta : "") + "," +
        (genResultArray[sketchmap].Land_alpha1 !== undefined ? genResultArray[sketchmap].Land_alpha1 : "") + "," +
        (genResultArray[sketchmap].Land_alpha2 !== undefined ? genResultArray[sketchmap].Land_alpha2 : "") + "," +
        (genResultArray[sketchmap].Junc_r !== undefined ? genResultArray[sketchmap].Junc_r : "") + "," +
        (genResultArray[sketchmap].Junc_DI !== undefined ? genResultArray[sketchmap].Junc_DI : "") + "," +
        (genResultArray[sketchmap].Junc_phi !== undefined ? genResultArray[sketchmap].Junc_phi : "") + "," +
        (genResultArray[sketchmap].Junc_theta !== undefined ? genResultArray[sketchmap].Junc_theta : "") + "," +
        (genResultArray[sketchmap].Junc_alpha1 !== undefined ? genResultArray[sketchmap].Junc_alpha1 : "") + "," +
        (genResultArray[sketchmap].Junc_alpha2 !== undefined ? genResultArray[sketchmap].Junc_alpha2 : "")
    );
}


// GMDA Summary CSV Building #

GMDASummaryCSV.push(
    "Sketch Map,Buildings_nTL,Buildings_nDL,Buildings_CanOrg,Buildings_CanAcc,Buildings_ScaBias,Buildings_DistAcc,Buildings_RotBias,Buildings_AngAcc,Junctions_nTL,Junctions_nDL,Junctions_CanOrg,Junctions_CanAcc,Junctions_ScaBias,Junctions_DistAcc,Junctions_RotBias,Junctions_AngAcc"
);

for (var i in Object.keys(genResultArray)) {
    var sketchmap = Object.keys(genResultArray)[i];
    var g = genResultArray[sketchmap];

    GMDASummaryCSV.push(
        sketchmap + "," +
        (g.nTL !== undefined ? g.nTL : "") + "," +
        (g.nDL !== undefined ? g.nDL : "") + "," + 
        (g.CanOrg !== undefined ? g.CanOrg: "") + "," +
        (g.CanAcc !== undefined ? g.CanAcc: "") + "," +
        (g.ScaBias !== undefined ? g.ScaBias: "") + "," +
        (g.DistAcc !== undefined ? g.DistAcc: "") + "," +
        (g.RotBias !== undefined ? g.RotBias: "") + "," +
        (g.AngAcc !== undefined ? g.AngAcc: "") + "," +
        (g.Junc_nTL !== undefined ? g.Junc_nTL : "") + "," +
        (g.Junc_nDL !== undefined ? g.Junc_nDL : "") + "," +
        (g.Junc_CanOrg !== undefined ? g.Junc_CanOrg: "") + "," +
        (g.Junc_CanAcc !== undefined ? g.Junc_CanAcc: "") + "," +
        (g.Junc_ScaBias !== undefined ? g.Junc_ScaBias: "") + "," +
        (g.Junc_DistAcc !== undefined ? g.Junc_DistAcc: "") + "," +
        (g.Junc_RotBias !== undefined ? g.Junc_RotBias: "") + "," +
        (g.Junc_AngAcc !== undefined ? g.Junc_AngAcc: "")
    );
}

// BDR Summary CSV 
BDRSummaryCSV.push(
    "Sketch Map,Buildings_Correlation,Buildings_DistortionIndex,Buildings_ScaleFactor,Buildings_Rotation,Buildings_X-Shift,Buildings_Y-Shift,Junctions_Correlation,Junctions_DistortionIndex,Junctions_ScaleFactor,Junctions_Rotation,Junctions_X-Shift,Junctions_Y-Shift"
);

for (var i in Object.keys(genResultArray)) {
    var sketchmap = Object.keys(genResultArray)[i];
    var g = genResultArray[sketchmap];

    BDRSummaryCSV.push(
        sketchmap + "," +
        (g.Land_r !== undefined ? g.Land_r : "") + "," +
        (g.Land_DI !== undefined ? g.Land_DI : "") + "," +
        (g.Land_phi !== undefined ? g.Land_phi : "") + "," +
        (g.Land_theta !== undefined ? g.Land_theta : "") + "," +
        (g.Land_alpha1 !== undefined ? g.Land_alpha1 : "") + "," +
        (g.Land_alpha2 !== undefined ? g.Land_alpha2 : "") + "," +
        (g.Junc_r !== undefined ? g.Junc_r : "") + "," +
        (g.Junc_DI !== undefined ? g.Junc_DI : "") + "," +
        (g.Junc_phi !== undefined ? g.Junc_phi : "") + "," +
        (g.Junc_theta !== undefined ? g.Junc_theta : "") + "," +
        (g.Junc_alpha1 !== undefined ? g.Junc_alpha1 : "") + "," +
        (g.Junc_alpha2 !== undefined ? g.Junc_alpha2 : "")
    );
}

    var zip = new JSZip();
        zip.file("CompletenessDetailedOutput.csv", CompletenessSummaryCSV.join("\n"));
        /*zip.file("GeneralizationSummary.csv", GeneralizationSummaryCSV.join("\n"));*/
        zip.file("ResultSummary.csv", OverallSummaryCsv.join("\n"));
        zip.file("GeneralizationDetailedOutput.csv",GeneralizationCSV.join("\n"));
        zip.file("GMDADetailedOutput.csv", GMDASummaryCSV.join("\n"));
        zip.file("BDRDetailedOutput.csv", BDRSummaryCSV.join("\n"));

if (Object.keys(qualresponseArray)!=0){
        for (var i = 0;i<numbOfSM-3;i++){
                zip.folder("QualitativeRelations").file("BaseMapFor" + Object.keys(qualresponseArray)[i] + ".csv",QualRelationsBaseMapCSV[i].join("\n"));
                zip.folder("QualitativeRelations").file(Object.keys(qualresponseArray)[i] + ".csv",QualRelationsSketchMapCSV[i].join("\n"));
        }

                zip.file("QADetailedOutput.csv", QASummaryCSV.join("\n"));
}
        const genFolder = zip.folder("GeneralizedMaps");

// Generalized basemaps
for (var i in Object.keys(allGenBaseMap)) {
    const mapName = Object.keys(allGenBaseMap)[i];

    genFolder.file(
        mapName + "_basemap.geojson",
        JSON.stringify(allGenBaseMap[mapName].toGeoJSON())
    );
}

// Processed sketch maps
for (var i in Object.keys(allProcessedSketchMaps)) {
    const mapName = Object.keys(allProcessedSketchMaps)[i];

    genFolder.file(
        mapName + "_sketch.geojson",
        JSON.stringify(allProcessedSketchMaps[mapName].toGeoJSON())
    );
}
        zip.generateAsync({type:"blob"})
        .then(function(content) {
        saveAs(content, "Results.zip");
      });

});

// Build gen_id lookups for one sketchmap's alignment.
// gen_id = "g." + sorted unique base IDs joined by "."
// Example: BaseAlign [5, 3] -> "g.3.5"
function buildGenIdLookups(alignmentForMap) {
    const baseIdToGenId  = {};
    const sketchIdToGenId = {};
    const groupIdToGenId = {};   // maps alignment key -> gen_id, for "G<key>" ids

    if (!alignmentForMap) return { baseIdToGenId, sketchIdToGenId, groupIdToGenId };

    Object.keys(alignmentForMap).forEach(key => {
        if (key === 'checkAlignnum') return;
        const entry = alignmentForMap[key];
        if (!entry || !entry.BaseAlign || !entry.BaseAlign[0]) return;

        const baseIds   = entry.BaseAlign[0];
        const sketchIds = (entry.SketchAlign && entry.SketchAlign[0]) || [];

        const sorted = Array.from(new Set(baseIds.map(Number))).sort((a,b) => a - b);
        const genId  = 'g.' + sorted.join('.');

        baseIds.forEach(bid => { baseIdToGenId[String(bid)] = genId; });
        sketchIds.forEach(sid => { sketchIdToGenId[String(sid)] = genId; });
        groupIdToGenId[String(key)] = genId;
    });

    return { baseIdToGenId, sketchIdToGenId, groupIdToGenId };
}


function resolveGenId(rawId, lookups) {
    if (rawId == null || rawId === '') return rawId;
    const s = String(rawId).trim();

    // 'G<key>' group id (e.g. "G5")
    if (s.length > 1 && s[0] === 'G') {
        const groupKey = s.substring(1);
        if (lookups.groupIdToGenId[groupKey]) return lookups.groupIdToGenId[groupKey];
    }

    // Exact sid (e.g. "S13") — covers cases where the full sid is used
    if (lookups.sketchIdToGenId[s]) return lookups.sketchIdToGenId[s];

    // Numeric input: in the QA relations, "13" actually means sid "S13"
    // because prepareDataForQualifier rewrites IDs to the numeric part of the sid.
    if (/^\d+$/.test(s)) {
        const sidForm = 'S' + s;
        if (lookups.sketchIdToGenId[sidForm]) return lookups.sketchIdToGenId[sidForm];
        if (lookups.baseIdToGenId[s])         return lookups.baseIdToGenId[s];
        return 'g.' + s;
    }

    if (lookups.baseIdToGenId[s]) return lookups.baseIdToGenId[s];
    return s;
}

// Populate and toggle the GMDA summary panel from genResultArray

function populateGMDAResults() {

    const keys = Object.keys(genResultArray || {});
    keys.forEach(function(sketchmap) {
        const rowIndex = sketchMapRowIndex[sketchmap];
        if (rowIndex === undefined || !cells[rowIndex]) return;

        const g = genResultArray[sketchmap] || {};

        // Buildings GMDA -> columns 4-9 (only written if actually computed)
        if (g.CanOrg !== undefined) {
            cells[rowIndex][4].innerHTML = g.CanOrg;
            cells[rowIndex][5].innerHTML = g.CanAcc;
            cells[rowIndex][6].innerHTML = g.ScaBias;
            cells[rowIndex][7].innerHTML = g.DistAcc;
            cells[rowIndex][8].innerHTML = g.RotBias;
            cells[rowIndex][9].innerHTML = g.AngAcc;
        }

        // Junctions GMDA -> columns 10-15 (only written if actually computed)
        if (g.Junc_CanOrg !== undefined) {
            cells[rowIndex][10].innerHTML = g.Junc_CanOrg;
            cells[rowIndex][11].innerHTML = g.Junc_CanAcc;
            cells[rowIndex][12].innerHTML = g.Junc_ScaBias;
            cells[rowIndex][13].innerHTML = g.Junc_DistAcc;
            cells[rowIndex][14].innerHTML = g.Junc_RotBias;
            cells[rowIndex][15].innerHTML = g.Junc_AngAcc;
        }
    });
}


// Populate Buildings/Junctions BDR columns in the main results table
function populateBDRResults() {
    const keys = Object.keys(genResultArray || {});
    keys.forEach(function(sketchmap) {
        const rowIndex = sketchMapRowIndex[sketchmap];
        if (rowIndex === undefined || !cells[rowIndex]) return;

        const g = genResultArray[sketchmap] || {};

        if (g.Land_r !== undefined) {
            cells[rowIndex][16].innerHTML = g.Land_r;
            cells[rowIndex][17].innerHTML = g.Land_DI;
            cells[rowIndex][18].innerHTML = g.Land_phi;
            cells[rowIndex][19].innerHTML = g.Land_theta;
            cells[rowIndex][20].innerHTML = g.Land_alpha1;
            cells[rowIndex][21].innerHTML = g.Land_alpha2;
        }

        if (g.Junc_r !== undefined) {
            cells[rowIndex][22].innerHTML = g.Junc_r;
            cells[rowIndex][23].innerHTML = g.Junc_DI;
            cells[rowIndex][24].innerHTML = g.Junc_phi;
            cells[rowIndex][25].innerHTML = g.Junc_theta;
            cells[rowIndex][26].innerHTML = g.Junc_alpha1;
            cells[rowIndex][27].innerHTML = g.Junc_alpha2;
        }
    });
}



function showSummaryPanel() {
    $('#summary_result_div').prop("style",
        "height:80vh; width:95vw; max-width:1600px; overflow:auto; visibility:visible; position:absolute; z-index:10000000; background-color:white");
}