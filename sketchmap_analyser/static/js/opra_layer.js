// ---------------------------------------------------------------------------
// OPRA angle layer
//
// Draws, at every place two streets meet end to end, the angle the OPRA
// qualifier classified: an arc from the direction of the second street's
// chord sweeping counter-clockwise to the reversed first street's chord,
// labelled with the angle and its bin (e.g. "82° left_of").
//
// Data comes from the accuracy service: the 'opra' entry of
// mmqcn/smqcn.constraint_collection carries modifiers.angles (see
// accuracy/qualifier/qualify_OPRA.py). analyzeQualitative stores it in
// opraLookup[sketchmap]; renderOPRA() draws the currently selected
// sketch map's angles on both maps.
//
// Sketch-map colours follow the backend's matching rule
// (qualitativeAnalyser.getCorrectrelations_opra): a sketch pair matches
// when the base map has the same pair with the same relation, or the
// reversed pair with the inverse relation (get_opra_inv_rel).
// ---------------------------------------------------------------------------
var opraLayer = L.layerGroup();      // base map
var opraLayerSM = L.layerGroup();    // sketch map
var opraLookup = {};                 // sketchmap -> {base: [...], sketch: [...]}

var OPRA_COLOURS = {
    base:    '#1565c0',  // base map relation
    missing: '#9e9e9e',  // base pair the sketch does not have
    match:   '#2e7d32',  // sketch relation equals the base one
    wrong:   '#c62828',  // sketch relation differs from the base one
    extra:   '#ef6c00'   // sketch pair the base map does not have
};

// Port of accuracy/microservice/inverses.py:get_opra_inv_rel, kept
// identical so the colours agree with the score.
function __opraInv(rel) {
    return {
        left_of: 'right_of', right_of: 'left_of',
        half_left: 'half_right', half_right: 'half_left',
        front_of: 'back_of', back_of: 'front_of'
    }[rel] || 'None';
}

function __opraAnglesFrom(qcn) {
    var entry = qcn && qcn.constraint_collection &&
        qcn.constraint_collection.find(function(c) { return c.relation_set === 'opra'; });
    return (entry && entry.modifiers && entry.modifiers.angles) || [];
}

// Called from analyzeQualitative with the raw service response.
function storeOPRA(sketchmap, response) {
    opraLookup[sketchmap] = {
        base: __opraAnglesFrom(response.mmqcn),
        sketch: __opraAnglesFrom(response.smqcn)
    };
}

function __ll(p) { return L.latLng(p[1], p[0]); }   // CRS.Simple: [x, y] -> lat=y

function __opraArc(p, startDeg, sweep, r) {
    var pts = [], n = Math.max(6, Math.ceil(sweep / 6));
    for (var i = 0; i <= n; i++) {
        var a = (startDeg + sweep * i / n) * Math.PI / 180;
        pts.push(L.latLng(p[1] + r * Math.sin(a), p[0] + r * Math.cos(a)));
    }
    return pts;
}

function __opraRay(p, deg, len) {
    var a = deg * Math.PI / 180;
    return [__ll(p), L.latLng(p[1] + len * Math.sin(a), p[0] + len * Math.cos(a))];
}

// Arc sizes are in screen pixels (CRS.Simple: 2^zoom pixels per map unit),
// so the layer reads the same at every zoom level; renderOPRA re-runs on
// zoom.
function __opraUnitsPerPx(group) {
    var m = group._map;
    return m ? 1 / Math.pow(2, m.getZoom()) : 1;
}

function __opraDraw(group, items, idName) {
    // Several pairs meet at one junction: nest their arcs.
    var perPoint = {}, labels = {}, u = __opraUnitsPerPx(group);
    items.forEach(function(it) {
        var f = it.f, key = f.point[0].toFixed(2) + ',' + f.point[1].toFixed(2);
        var k = perPoint[key] = (perPoint[key] === undefined ? 0 : perPoint[key] + 1);
        var r = (14 + 11 * k) * u, col = OPRA_COLOURS[it.status];
        var dash = it.status === 'missing' ? '4 4' : null;

        var arc = L.polyline(__opraArc(f.point, f.start_deg, f.angle, r),
                             { color: col, weight: 2.5, dashArray: dash, noArrows: true });
        var rays = [
            L.polyline(__opraRay(f.point, f.start_deg, r + 6 * u), { color: col, weight: 1, opacity: 0.7, noArrows: true }),
            L.polyline(__opraRay(f.point, f.start_deg + f.angle, r + 6 * u), { color: col, weight: 1, opacity: 0.7, noArrows: true })
        ];
        // Chords OPRA actually compares (start-to-end of each street);
        // shown while hovering the arc.
        var chords = L.layerGroup([
            L.polyline([__ll(f.chord1[0]), __ll(f.chord1[1])], { color: col, weight: 1.5, dashArray: '6 4', noArrows: true }),
            L.polyline([__ll(f.chord2[0]), __ll(f.chord2[1])], { color: col, weight: 1.5, dashArray: '6 4', noArrows: true })
        ]);

        // One label box per junction, filled in below: one line per arc,
        // inner arc first, in the arc's colour.
        (labels[key] = labels[key] || { point: f.point, r: 0, lines: [] });
        labels[key].r = r;
        labels[key].lines.push('<div style="color:' + col + '">' + (k + 1) + ': ' +
                               Math.round(f.angle) + '° ' + f.relation + '</div>');

        var tip = 'Arc ' + (k + 1) + ' — streets ' + idName(f['obj 1']) + ' / ' + idName(f['obj 2']) + ': ' +
                  f.angle + '° <b>' + f.relation + '</b>';
        if (it.note) tip += '<br>' + it.note;
        tip += '<br><i>dashed lines: the start-to-end chords OPRA compares</i>';
        arc.bindTooltip(tip, { sticky: true });
        arc.on('mouseover', function() { chords.addTo(group); });
        arc.on('mouseout', function() { group.removeLayer(chords); });

        group.addLayer(arc);
        rays.forEach(function(l) { group.addLayer(l); });
    });

    // Label box up and to the right of the outermost arc.
    Object.keys(labels).forEach(function(key) {
        var lb = labels[key], off = lb.r + 4 * u;
        group.addLayer(L.marker(L.latLng(lb.point[1] + off, lb.point[0] + off), {
            interactive: false,
            icon: L.divIcon({
                className: 'opra-label',
                iconSize: null,
                html: '<div style="background:rgba(255,255,255,0.88);font:11px/1.25 sans-serif;' +
                      'padding:1px 3px;border-radius:3px;white-space:nowrap;' +
                      'display:inline-block;transform:translateY(-100%)">' +
                      lb.lines.join('') + '</div>'
            })
        }));
    });
}

function renderOPRA() {
    opraLayer.clearLayers();
    opraLayerSM.clearLayers();
    // Multiple-sketch-maps overview: no sketch map selected, draw nothing.
    if (typeof sketchOverviewActive !== 'undefined' && sketchOverviewActive) return;
    var d =(typeof sketchMaptitle !== 'undefined') ? opraLookup[sketchMaptitle] : null;
    if (!d) return;

    // Base relations, by the direct and the reversed pair (as the backend).
    var baseRel = {};
    d.base.forEach(function(f) {
        baseRel[f['obj 1'] + '|' + f['obj 2']] = f.relation;
        baseRel[f['obj 2'] + '|' + f['obj 1']] = __opraInv(f.relation);
    });
    var sketchPairs = {};
    d.sketch.forEach(function(f) {
        sketchPairs[f['obj 1'] + '|' + f['obj 2']] = 1;
        sketchPairs[f['obj 2'] + '|' + f['obj 1']] = 1;
    });

    // QA ids are the numeric part of the aligned sketch feature's sid
    // ("9" = S9) on both maps; show the generalized ids (g.12) the map
    // labels use instead, via project.js's resolveGenId.
    var lookups = (typeof buildGenIdLookups === 'function' && typeof AlignmentArray !== 'undefined')
        ? buildGenIdLookups(AlignmentArray[sketchMaptitle]) : null;
    var idName = function(id) {
        return lookups ? resolveGenId(id, lookups) : String(id);
    };

    __opraDraw(opraLayer, d.base.map(function(f) {
        var inSketch = sketchPairs[f['obj 1'] + '|' + f['obj 2']];
        return { f: f, status: inSketch ? 'base' : 'missing',
                 note: inSketch ? '' : 'these streets do not meet in the sketch map' };
    }), idName);

    __opraDraw(opraLayerSM, d.sketch.map(function(f) {
        var expected = baseRel[f['obj 1'] + '|' + f['obj 2']];
        if (expected === undefined) {
            return { f: f, status: 'extra', note: 'these streets do not meet in the base map' };
        }
        if (expected === f.relation) return { f: f, status: 'match', note: 'same as the base map' };
        return { f: f, status: 'wrong', note: 'base map: ' + expected };
    }), idName);
}

// Redraw at the new scale whenever a map showing the layer zooms, and when
// the layer is switched on (its map's zoom is only known then).
[opraLayer, opraLayerSM].forEach(function(group) {
    group.on('add', function() {
        var m = group._map;
        if (m && !m.__opraZoomBound) {
            m.on('zoomend', function() { renderOPRA(); });
            m.__opraZoomBound = true;
        }
        renderOPRA();
    });
});
