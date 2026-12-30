// =======================
// render.js
// =======================

window.shouldLoad = function(layerKey) {
  const cfg = window.APP_CONFIG || {};

  // Explicit disable wins
  if (cfg.disableLayers && cfg.disableLayers.includes(layerKey)) return false;

  // If overlays list exists, only allow those
  if (cfg.overlays && !cfg.overlays.includes(layerKey)) return false;

  return true;
}

window.roseVisible = false;

const excludedStations = [
  "Powers"
];

window.stationImages = {
  "Breton": "images/Breton.jpg",
  "Carrot Creek": "images/Carrot Creek.jpg",
  "Drayton Valley": "images/Drayton Valley.jpg",
  "Edson": "images/Edson.jpg",
  "Genesee": "images/Genesee.jpg",
  "Hinton-Drinnan": "images/Hinton-Drinnan.jpg",
  "Hinton-Hillcrest": "images/Hinton-Hillcrest.jpg",
  "Jasper": "images/Jasper.jpg",
  "Meadows": "images/Meadows.jpg",
  "Steeper": "images/Steeper.jpg",
  "Wagner": "images/Wagner.jpg"
};


let ACApoly = null;
let WCASpoly = null;



// Age of the readings behind an AQHI grid (Kevin 2026-12-22, after the Dec 21 Alberta outage left every grid showing
// the day before with no warning). Same 3 h rule as the station dots: older is drawn grey with a note.
//   current/blend grids: properties.timestamp = newest reading hour, Alberta time (UTC-6), no zone in the string
//   forecast grid: properties.forecast_valid_time (UTC); the readings behind it are 3 h before that
window.GRID_STALE_HOURS = 3;
window.gridDataAge = function(geojson) {
  const p = (geojson && geojson.features && geojson.features[0] && geojson.features[0].properties) || {};
  let t = NaN;
  if (p.timestamp) t = Date.parse(String(p.timestamp).trim().replace(" ", "T") + "-06:00");
  else if (p.forecast_valid_time) t = Date.parse(String(p.forecast_valid_time).trim().replace(" ", "T")) - 3 * 3600e3;
  if (!isFinite(t)) return { stale: false, hours: null, label: "" };
  const hours = (Date.now() - t) / 3600e3;
  const label = new Date(t).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
                                                     timeZone: window.AB_TZ || "Etc/GMT+6" }) + " MDT";
  return { stale: hours > window.GRID_STALE_HOURS, hours, label };
};

// Alberta 3-hour forecast "unavailable" (Kevin 2026-12-26). When the forecast run fails or Alberta's readings
// are too old, AB_AQHI_Forecast/run_cubist_forecast.sh publishes an empty grid with "unavailable": true instead of
// leaving the last forecast up. Then the layer draws nothing, and while the layer is switched on a short note says why.
window.setForecastUnavailable = function(groupName, geojson, layerGroup) {
  if (groupName !== "Alberta_FORECAST_3H" || !layerGroup) return;
  window._fcUnavailable = !!(geojson && geojson.unavailable);
  window._fcUnavailableSince = geojson && geojson.since_utc;
  const update = () => {
    const show = window._fcUnavailable && window.map && window.map.hasLayer(layerGroup);
    let el = document.getElementById("forecast-unavailable-note");
    if (!show) { if (el) el.remove(); return; }
    if (el) return;
    const mapDiv = document.getElementById("map");
    if (!mapDiv) return;
    const t = Date.parse(window._fcUnavailableSince || "");
    const since = isFinite(t) ? " since " + new Date(t).toLocaleString("en-CA", { month: "short", day: "numeric",
      hour: "numeric", minute: "2-digit", timeZone: window.AB_TZ || "Etc/GMT+6" }) + " MDT" : "";
    el = document.createElement("div");
    el.id = "forecast-unavailable-note";
    el.setAttribute("role", "status");
    el.style.cssText = "position:absolute;bottom:28px;left:50%;transform:translateX(-50%);z-index:1000;max-width:420px;" +
      "background:#fff8e1;border:1px solid #e0b84f;border-radius:6px;padding:6px 28px 6px 10px;font:13px sans-serif;" +
      "box-shadow:0 1px 4px rgba(0,0,0,.25)";
    el.innerHTML = "<b>3-hour AQHI forecast unavailable</b>" + since + ". It can't be made from current Alberta " +
      "readings right now, so none is shown. Current readings are not affected." +
      '<button type="button" aria-label="Dismiss" style="position:absolute;top:2px;right:6px;border:0;background:none;' +
      'font-size:16px;cursor:pointer">&times;</button>';
    el.querySelector("button").addEventListener("click", () => el.remove());
    ["click", "dblclick", "mousedown", "touchstart", "wheel", "pointerdown"].forEach(ev =>
      el.addEventListener(ev, e => e.stopPropagation()));
    mapDiv.appendChild(el);
  };
  if (!layerGroup._fcNoteHooked) {
    layerGroup.on("add remove", () => setTimeout(update, 0));
    layerGroup._fcNoteHooked = true;
  }
  update();
};

// Environment Canada backup (Kevin 2026-12-24, after the Dec 21-23 Alberta outage). Alberta's stations kept
// reporting to Environment Canada while Alberta's own feed was down. scripts/aqhi_failover/ec_ab_backup.py
// sets "active" only when Alberta's AQHI is over 3 h old; then these town readings are drawn as squares
// (not station circles, as each is a town-wide value) and the AQHI grids are built from them too
// (grid properties.source says so). Nothing shows while Alberta's feed is current.
window.EC_BACKUP_URL = "https://status.krmenvironmental.com/data/aqhi_ec_backup.json";
async function renderECBackupDots() {
  const j = await fetchFresh(window.EC_BACKUP_URL).then(r => r.json()).catch(() => null);   // every redraw
  if (!j || !j.active || !Array.isArray(j.points) || !window.layers?.stations) return;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  j.points.forEach(p => {
    const t = Date.parse(p.observed), v = Number(p.aqhi);
    if (!isFinite(t) || !isFinite(v) || (Date.now() - t) / 3600e3 > 3) return;
    const r = Math.max(1, Math.round(v));
    const txt = r > 10 ? "10+" : String(r);
    const when = new Date(t).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
                                                       timeZone: window.AB_TZ || "Etc/GMT+6" }) + " MDT";
    const html = `<strong>${esc(p.name)}</strong> (town AQHI)<br><small>${when}</small><br><br>
      AQHI: <b>${txt}</b>
      <div style="margin-top:6px;padding:4px 6px;background:#eef4fb;border-left:3px solid #3a6ea5;font-size:12px">
      <b>Source: Environment Canada.</b> Alberta's own feed is down, so Environment Canada's reading for this
      town stands in. It is one value for the whole town, not a single station. Grey circles are stations
      whose Alberta readings are old.</div>`;
    const icon = L.divIcon({
      className: "",
      html: `<div style="width:30px;height:30px;box-sizing:border-box;background:${window.getAQHIColor(r > 10 ? 11 : r)};
             border:2px solid #3a6ea5;border-radius:4px;display:flex;align-items:center;justify-content:center;
             font:bold 13px sans-serif;color:${r >= 7 ? "#fff" : "#000"}">${txt}</div>`,
      iconSize: [30, 30], iconAnchor: [15, 15]
    });
    window.layers.stations.addLayer(L.marker([p.lat, p.lon], { icon, pane: dotPane("stationPane", 450), riseOnHover: true })
      .bindPopup(html));
  });
}

async function loadAQHIGroup(groupName) {
  const files = window.AQHI_GROUPS[groupName];
  const layerGroup = window.layers.aqhi[groupName];


  if (!files || !layerGroup) return;

  layerGroup.clearLayers();

  for (const file of files) {
    const url = `https://raw.githubusercontent.com/DKevinM/AB_datapull/main/data/output/${file}`;
    const res = await fetchFresh(url);
    const geojson = await res.json();
    const gridAge = window.gridDataAge(geojson);
    window.setForecastUnavailable(groupName, geojson, layerGroup);
    if (geojson && geojson.unavailable) continue;

    // Canvas + no simplification (2026-11-24, Kevin: "the grid for parkland county did not work"). The town
    // grids (Edmonton/Strathcona/Parkland) are 0.35 x 0.56 km cells; at the opening zoom each cell is under a
    // pixel and the default SVG renderer + smoothFactor drew nothing at all. Canvas with smoothFactor 0 paints
    // them at every zoom and draws Parkland's ~31,000 cells in under a second (SVG made one DOM node per cell).
    window._gridRenderer = window._gridRenderer || L.canvas({ padding: 0.5 });
    const layer = L.geoJSON(geojson, {
      interactive: true,
      renderer: window._gridRenderer,
      smoothFactor: 0,
      style: f => {
        const v =
          f.properties?.aqhi ??
          f.properties?.AQHI ??
          f.properties?.value ??
          f.properties?.gridcode ??
          f.properties?.aqhi_blend ??
          f.properties?.blend ??
          f.properties?.blended_aqhi;

        // "flagged" - set by aqhi_map_forecast.py's detect_outlier_stations()
        // when this cell's value came predominantly from a station whose
        // reading is way outside its neighbors (see that function's
        // docstring). The real interpolated value/color is left exactly
        // as-is - flagged only adds a dashed border, since a genuinely
        // localized event would look statistically identical to a sensor
        // fault and must not be hidden, only called out for a second look.
        return {
        fillColor: gridAge.stale
          ? "#bdbdbd"
          : isFinite(Number(v))
          ? window.getAQHIColor(Number(v) > 10 ? 11 : Number(v))
          : "#999",
          color: f.properties?.flagged ? "#000" : "none",
          weight: f.properties?.flagged ? 1.5 : 0,
          dashArray: f.properties?.flagged ? "3,2" : null,
          fillOpacity: 0.6
        };
      },
      onEachFeature: function(feature, lyr) {
        const p = feature.properties || {};
        const v =
          p.aqhi ??
          p.AQHI ??
          p.value ??
          p.gridcode ??
          p.aqhi_blend ??
          p.blend ??
          p.blended_aqhi ??
          p.AQHI_BLEND ??
          p.aqhiBlend;

          const valueText = isFinite(Number(v))
              ? (Number(v) > 10 ? "10+" : Math.round(Number(v)))
              : "—";
          const flagNote = p.flagged
            ? "<br><b>⚠ Suspect reading</b> — driven by a station well outside its neighbors; may be a sensor fault or a real localized event, not yet resolved."
            : "";
          const staleNote = gridAge.stale
            ? `<br><b>Old data:</b> Alberta readings from ${gridAge.label}, not current. Alberta's feed hasn't updated since.`
            : "";
          const srcNote = /Environment Canada/.test(p.source || "")
            ? `<br><b>Backup:</b> built from Environment Canada town readings (${gridAge.label}) while Alberta's feed is down.`
            : "";
          lyr.bindTooltip(`AQHI: ${valueText}${flagNote}${staleNote}${srcNote}`, {
          sticky: true
        });
      }
    });

    layerGroup.addLayer(layer);
  }
}




// Boundary layers (toggleable)
const ACABoundaryLayer  = L.layerGroup();
const WCASBoundaryLayer = L.layerGroup();

const baseURL = "https://raw.githubusercontent.com/DKevinM/AB_datapull/main/data/output";

const acaBoundaryReady = fetch("data/ACA.geojson")
  .then(r => r.json())
  .then(g => {
    ACApoly = g;
    ACABoundaryLayer.clearLayers();
    ACABoundaryLayer.addLayer(L.geoJSON(g, { style: { color: "#33a02c", weight: 2, fill: false } }));
  })
  .catch(e => console.error("ACA boundary load failed:", e));

const wcasBoundaryReady = fetch("data/WCAS.geojson")
  .then(r => r.json())
  .then(g => {
    WCASpoly = g;
    WCASBoundaryLayer.clearLayers();
    WCASBoundaryLayer.addLayer(L.geoJSON(g, { style: { color: "#1b9e77", weight: 2, fill: false } }));
  })
  .catch(e => console.error("WCAS boundary load failed:", e));


// point-in-polygon helper
function inside(poly, lat, lon) {
  if (!poly || !poly.features || !poly.features.length) return false;
  return turf.booleanPointInPolygon(turf.point([lon, lat]), poly.features[0]);
}



// One overlay, click-to-pick-a-time instead of four separate toggle
// layers. window._firesmokeHour persists the user's choice across
// re-renders (renderMap() re-runs on every data refresh / 20min page
// reload) so switching to "+12h" doesn't silently snap back to "Now".
// Smoke season (Kevin, 2026-10-01): the FireSmoke layer and the station-
// popup smoke forecast are ON Mar 1 - Oct 31 and OFF Nov 1 - end of Feb
// ("we should not have fires over the winter"), switching back on by itself
// every Mar 1. Alberta date (UTC-6 all year). Nothing is deleted and the
// AB_datapull FireSmoke / station smoke feeds keep running year-round.
window.inSmokeSeason = function () {
  const m = new Date(Date.now() - 6 * 3600 * 1000).getUTCMonth();   // 0 = Jan
  return m >= 2 && m <= 9;                                           // Mar..Oct
};

const FIRESMOKE_HOURS = [
  { key: "00h", label: "Now",  file: "firesmoke_00h.png" },
  { key: "06h", label: "+6h",  file: "firesmoke_06h.png" },
  { key: "12h", label: "+12h", file: "firesmoke_12h.png" },
  { key: "24h", label: "+24h", file: "firesmoke_24h.png" }
];
window._firesmokeHour = window._firesmokeHour || "00h";

function loadFireSmokeCombined() {
    if (!window.inSmokeSeason()) return;   // off-season: no layer, no PNG fetch
    const layer = window.layers.firesmoke;
    layer.clearLayers();

    const smokeBounds = [
      [42.0, -130.0],
      [65.0, -90.0]
    ];

    const current = FIRESMOKE_HOURS.find(h => h.key === window._firesmokeHour) || FIRESMOKE_HOURS[0];

    const smoke = L.imageOverlay(
      // cache-bust: raw.githubusercontent.com image src, not a fetch() call,
      // so the timestamp param has to be appended directly - see fetchFresh
      // in data.js for why this is needed at all.
      `${baseURL}/${current.file}?t=${Date.now()}`,
      smokeBounds,
      {
        opacity: 0.55,
        interactive: true
      }
    );

    // Bound straight to the DOM <img> rather than smoke.on("click", ...):
    // Leaflet's own container-level click delegation didn't reliably
    // reach this element/pane combo in testing. A plain DOM listener on
    // the element itself fires every time - but the <img> doesn't exist
    // until Leaflet actually adds this layer to the map (it's lazily
    // created in onAdd), which for a layer sitting inside a not-yet-
    // toggled-on layerGroup doesn't happen until the FireSmoke checkbox
    // is switched on. So attach via the "add" event (fires right after
    // onAdd, once the <img> is guaranteed to exist) rather than reading
    // getElement() immediately after addLayer(), which is too early.
    smoke.on("add", function () {
      const imgEl = smoke.getElement();
      if (!imgEl || imgEl._firesmokeClickBound) return;
      imgEl._firesmokeClickBound = true;

      imgEl.addEventListener("click", function (domEvt) {
        // Without this, the click bubbles up to the map's own click
        // handler (click_engine.js), which calls clearSelection() and
        // closes the popup we're about to open.
        domEvt.stopPropagation();

        const mapRect = window.map.getContainer().getBoundingClientRect();
        const point = L.point(domEvt.clientX - mapRect.left, domEvt.clientY - mapRect.top);
        const latlng = window.map.containerPointToLatLng(point);

        const popupDiv = document.createElement("div");
        popupDiv.className = "firesmoke-time-popup";

        const title = document.createElement("div");
        title.style.fontWeight = "600";
        title.style.marginBottom = "6px";
        title.textContent = "FireSmoke forecast time";
        popupDiv.appendChild(title);

        FIRESMOKE_HOURS.forEach(h => {
          const btn = document.createElement("button");
          btn.textContent = h.label;
          btn.style.margin = "2px";
          btn.style.padding = "4px 10px";
          btn.style.cursor = "pointer";
          if (h.key === window._firesmokeHour) {
            btn.style.fontWeight = "700";
            btn.style.background = "#444";
            btn.style.color = "#fff";
          }
          btn.onclick = function () {
            window._firesmokeHour = h.key;
            loadFireSmokeCombined();
            window.map.closePopup();
          };
          popupDiv.appendChild(btn);
        });

        L.popup({ closeButton: true })
          .setLatLng(latlng)
          .setContent(popupDiv)
          .openOn(window.map);
      });
    });

    layer.addLayer(smoke);

    const hourLabelEl = document.getElementById("smoke-legend-hour");
    if (hourLabelEl) hourLabelEl.textContent = `Showing: ${current.label} — click on map to change`;

    console.log("Loaded FireSmoke PNG:", current.file);
}




// clear layers (so re-render doesn’t duplicate)
function clearAllLayers() {
  if (window.layers?.stations) window.layers.stations.clearLayers();
  if (window.layers?.purpleair) window.layers.purpleair.clearLayers();
  if (window.layers?.eaqhi) window.layers.eaqhi.clearLayers();

  if (window.layers?.aqhi) {
    Object.values(window.layers.aqhi).forEach(layer => {
      if (layer?.clearLayers) layer.clearLayers();
    });
  }
}



// Per-station PM2.5 smoke forecast (now/6h/12h/24h), extracted from the
// same BlueSky/firesmoke.ca grid the FireSmoke raster layer already
// uses - see AB_datapull/scripts/extract_station_smoke_forecast.py.
// Loaded once at startup and read from the station popup builder below;
// refreshes every 2h same as the FireSmoke layer itself, so no need to
// re-fetch per popup open.
window.stationSmokeForecast = {};
fetchFresh(`${baseURL}/station_smoke_forecast.json`)
  .then(r => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  })
  .then(data => {
    window.stationSmokeForecast = data.stations || {};
  })
  .catch(err => console.error("Station smoke forecast load failed:", err));

// Clickable dots get their own pane above overlayPane (400). The AQHI grid
// polygons load into overlayPane after the dots, so in the same pane the
// grid sat on top and took every click inside its area (2026-11-11: not one
// station on index.html could be clicked). Below markerPane (600), so the
// number labels still draw on top. Stations 450, sensors/estimates 440.
function dotPane(name, z) {
  if (!window.map.getPane(name)) window.map.createPane(name).style.zIndex = z;
  return name;
}

// Diamond for E-BAMs and "Sensor" stations (Kevin 2026-11-25): same size as the Bettair diamonds - bigger than a
// PurpleAir dot, smaller than a station circle. css/style.css .ebam-icon. dashed = estimate (eAQHI layer).
window.ebamIcon = function (fill, aq, dashed) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(fill || "");
  const darkFill = m && (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) < 120;
  return L.divIcon({
    className: "ebam-icon" + (dashed ? " est" : ""), iconSize: [32, 32], iconAnchor: [16, 16], popupAnchor: [0, -14],
    html: `<div class="bd" style="background:${fill}"></div><div class="bn" style="color:${darkFill ? "#fff" : "#000"}">${aq == null ? "–" : aq > 10 ? "10+" : Math.round(aq)}</div>`
  });
};

// Popup for a station read straight from the airshed's MDS (not yet in
// Alberta's feed, e.g. Wabamun, 2026-10-06): the latest complete hour's
// readings plus the AQHI - just the immediate data, no history or gauge.
// build_eAQHI.py supplies latest_hour (hourly means of the MDS half-hours).
function latestHourPopup(st) {
  const v = st.latest_hour.values || {};
  const end = new Date(st.latest_hour.hour_end_utc);
  const tz = { timeZone: window.AB_TZ };
  const hm = d => d.toLocaleTimeString("en-CA", Object.assign({ hour: "numeric", minute: "2-digit" }, tz));
  const start = new Date(end.getTime() - 3600 * 1000);
  const day = end.toLocaleDateString("en-CA", Object.assign({ month: "short", day: "numeric" }, tz));
  const compass = d => ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"][Math.round(d / 22.5) % 16];
  const rows = [
    ["PM2.5", "PM25", "µg/m³"], ["Ozone (O3)", "O3", "ppb"], ["Nitrogen dioxide (NO2)", "NO2", "ppb"],
    ["Nitric oxide (NO)", "NO", "ppb"], ["Oxides of nitrogen (NOx)", "NOX", "ppb"], ["Sulphur dioxide (SO2)", "SO2", "ppb"],
    ["Temperature", "ET", "°C"], ["Relative humidity", "RH", "%"], ["Wind speed", "WS", "km/h"],
  ].map(([label, k, u]) => `<tr><td>${label}</td><td style="text-align:right"><b>${v[k] != null ? v[k] : "—"}</b> ${v[k] != null ? u : ""}</td></tr>`).join("");
  const wind = v.WD != null ? `<tr><td>Wind direction</td><td style="text-align:right"><b>${compass(v.WD)}</b> (${Math.round(v.WD)}°)</td></tr>` : "";
  const aqhi = st.AQHI > 10 ? "10+" : Math.round(st.AQHI);
  return `
    <b>${st.station}</b><br>
    AQHI: <b>${aqhi}</b><br>
    <small>Hour ${hm(start)} – ${hm(end)}, ${day}</small>
    <table style="margin-top:4px;border-collapse:collapse;font-size:12px">${rows}${wind}</table>
    <i style="font-size:11px">WCAS station, not yet in Alberta's feed. Hourly averages from the station's own data system (raw, not yet QA'd).</i>
  `;
}

function loadEstimatedAQHI() {
  fetchFresh("https://raw.githubusercontent.com/DKevinM/AB_datapull/main/data/eAQHI_map.json")
    .then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then(data => {
      window.layers.eaqhi.clearLayers();
      // MDS-only stations with a latest hour, for the click panel's
      // "nearest stations" table (js/click_engine.js).
      window.AppData = window.AppData || {};
      window.AppData.mdsLatestStations = data.filter(st => st.latest_hour &&
        !window.APP_CONFIG?.excludeStations?.includes(st.station));
      data.forEach(st => {
        // A real station reading from the airshed's own MDS telemetry
        // (station missing from, or not yet in, the government feed - e.g.
        // Wabamun, 2026-10-06) goes on the Stations layer, which is on by
        // default, instead of the off-by-default "eAQHI (PurpleAir)" layer.
        const isMdsDirectStation = st.AQHI_type === "mds_direct";
        if (isMdsDirectStation && window.APP_CONFIG?.excludeStations?.includes(st.station)) return;
        const targetLayer = isMdsDirectStation ? window.layers.stations : window.layers.eaqhi;
        const color = window.getAQHIColor(st.AQHI);
        // E-BAM stand-in estimate: dashed diamond; none at all once it is off the maps (7-day rule, 2026-11-25)
        const isEbamEst = window.isEBAM(st.station);
        if (isEbamEst && window.ebamStatus?.stations?.[st.station]?.on_map === false) return;
        const marker = isEbamEst
          ? L.marker([st.lat, st.lon], { icon: window.ebamIcon(color, st.AQHI, true), pane: dotPane("sensorPane", 440), keyboard: false })
          : L.circleMarker([st.lat, st.lon], {
          radius: 18,
          fillColor: color,
          color: "#000",
          weight: 1,
          fillOpacity: 0.85,
          dashArray: "4,3",
          // Latest-hour stations (Wabamun): clicking the dot opens only its
          // own popup, not the map's nearest-stations panel / gauge / history.
          bubblingMouseEvents: !st.latest_hour,
          // Above the AQHI grid so the click reaches the dot (see dotPane).
          pane: st.latest_hour ? dotPane("stationPane", 450) : dotPane("sensorPane", 440)
        });



        const isPM25Only = st.AQHI_type === "estimated_pm25_only";
        const isMdsDirect = st.AQHI_type === "mds_direct";
        const gasLines = isPM25Only ? "" : `
          O3 (3h): ${st.o3_3h} ppb<br>
          NO2 (3h): ${st.no2_3h} ppb<br>`;
        const pm25Label = st.pm25_source === "MDS" ? "MDS" : "PurpleAir";
        const sensorLine = st.purpleair_sensor_count
          ? `Sensors used: ${st.purpleair_sensor_count}<br>`
          : "";
        const estimateNote = isPM25Only
          ? "Station appears offline — PM2.5-only estimate from nearby PurpleAir"
          : isMdsDirect
            ? (st.pm25_source === "MDS"
                ? "Missing from the government feed — real reading from the airshed's own MDS telemetry"
                : "Missing from the government feed — MDS telemetry for gases, PM2.5 estimated from nearby PurpleAir")
            : "No PM2.5 sensor at this station — estimated from nearby PurpleAir";
        marker.bindPopup(st.latest_hour ? latestHourPopup(st) : `
          <b>${st.station}</b><br>
          ${isMdsDirect && st.pm25_source === "MDS" ? "AQHI" : "Estimated AQHI"}: <b>${st.AQHI > 10 ? "10+" : Math.round(st.AQHI)}</b><br>
          PM2.5 (${pm25Label}): ${st.pm25_est} µg/m³<br>${gasLines}
          ${sensorLine}
          <i>${estimateNote}</i>
        `);
        marker.addTo(targetLayer);
        
        // add AQHI number label (the E-BAM diamond carries its own number)
        if (isEbamEst) return;
        const label = L.marker([st.lat, st.lon], {
          icon: L.divIcon({
            className: "aqhi-label",
            html: (st.AQHI > 10 ? "10+" : Math.round(st.AQHI)),
            iconSize: [30, 30],
            iconAnchor: [15, 15]
          }),
          interactive: false
        });
        
        label.addTo(targetLayer);
        
      });
      console.log("Loaded estimated AQHI:", data.length);
    })
    .catch(err => console.error("eAQHI load error", err));
}



  
  function drawRose(latlng, p, layer, pollutant) {
  
    const map = window.map;
  
    const dirs = ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"];
  
    const bins = [
      { suffix: "_calm", color: "#9ecae1" },   // medium light blue
      { suffix: "_low",  color: "#91cf60" },   // green
      { suffix: "_med",  color: "#fc8d59" },   // orange
      { suffix: "_high", color: "#a50026" }    // deep red
    ];
  
    let unit = "";
    if (pollutant === "PM25") unit = " µg/m³";
    if (pollutant === "NO2")  unit = " ppb";
    if (pollutant === "SO2")   unit = " ppb";

    
    let total = Number(p.grand_total);
    
    if (!Number.isFinite(total) || total <= 0) {
      total = 0;
      dirs.forEach(d => {
        bins.forEach(bin => {
          total += Number(p[d + bin.suffix] || 0);
        });
      });
      if (total === 0) total = 1;
    }

    
    // Radius in METERS (not degrees)
    const zoomScale = Math.pow(2, map.getZoom() - 8);
    const R = 10 * zoomScale;

  

    // find max mean concentration for scaling
    let maxVal = 0;
    dirs.forEach(d => {
      bins.forEach(bin => {
        const v = Number(p[`${d}${bin.suffix}`] || 0);
        if (v > maxVal) maxVal = v;
      });
    });
    if (maxVal === 0) maxVal = 1;

    

    dirs.forEach((d, i) => {
    
      const sectorCount = dirs.length;
      const step = 360 / sectorCount;
      const half = step / 2;
    
      const angle1 = (i * step - half - 90) * Math.PI/180;
      const angle2 = ((i+1) * step - half - 90) * Math.PI/180;
    
      const center = map.project(latlng);
    
      let cumulativeRadius = 0;
    

      bins.forEach(bin => {
      
        const val = Number(p[`${d}${bin.suffix}`] || 0);
        if (val <= 0) return;
      
        const r = (val / maxVal) * R;
      
        const innerRadius = cumulativeRadius;
        const outerRadius = cumulativeRadius + r;
      
        const p1 = map.unproject([
          center.x + innerRadius * Math.cos(angle1),
          center.y + innerRadius * Math.sin(angle1)
        ]);
      
        const p2 = map.unproject([
          center.x + outerRadius * Math.cos(angle1),
          center.y + outerRadius * Math.sin(angle1)
        ]);
      
        const p3 = map.unproject([
          center.x + outerRadius * Math.cos(angle2),
          center.y + outerRadius * Math.sin(angle2)
        ]);
      
        const p4 = map.unproject([
          center.x + innerRadius * Math.cos(angle2),
          center.y + innerRadius * Math.sin(angle2)
        ]);
      
        const wedge = L.polygon([p1, p2, p3, p4], {
          color: "#333",
          weight: 0.4,
          fillColor: bin.color,
          fillOpacity: 0.75
        });
      
        const pollutantLabel =
          pollutant === "PM25" ? "PM₂.₅" :
          pollutant === "NO2"  ? "NO₂"  :
          pollutant === "SO2"  ? "SO₂"  : pollutant;
      
        const speedText = {
          "_calm": "Calm (<2 km/h)",
          "_low":  "Low (2–10 km/h)",
          "_med":  "Medium (10–25 km/h)",
          "_high": "High (>25 km/h)"
        };
      
        wedge.bindTooltip(
          `${pollutantLabel}<br>
           ${d} – ${speedText[bin.suffix]}<br>
           ${val.toFixed(1)} ${unit}`
        );
      
        wedge.addTo(layer);
      
        cumulativeRadius += r;
      
      });

    });
  }




window.renderMap = async function () {
  window.layers.aqhi = window.layers.aqhi || {};

  Object.keys(window.AQHI_GROUPS).forEach(group => {
    if (!window.layers.aqhi[group]) {
      window.layers.aqhi[group] = L.layerGroup();
    }
  });

  
  const map = window.map;   

  await Promise.all([
    window.AppData.ready,
    acaBoundaryReady,
    wcasBoundaryReady
  ]);
  
  clearAllLayers();
  
  loadEstimatedAQHI();  
  
  loadFireSmokeCombined();
      
  
  // render PurpleAir
  if (window.renderPurpleAir) {
    await window.renderPurpleAir();
  }

  // town eAQHI diamonds (pages with "towns" in APP_CONFIG.overlays)
  if (window.renderTowns) {
    await window.renderTowns();
  }
  
  
  // ENSURE LAYERS ARE ATTACHED ONCE
  if (!window._layersAttached) {
  
    // ALWAYS show Alberta
    window.layers.stations.addTo(map);
    window.layers.purpleair.addTo(map);
    window.layers.aca_boundary = ACABoundaryLayer;
    window.layers.wcas_boundary = WCASBoundaryLayer;

    if (window.APP_CONFIG?.defaultAQHI?.length) {
      for (const key of window.APP_CONFIG.defaultAQHI) {
    
        if (!window.AQHI_GROUPS[key]) continue;
    
        if (!window.layers.aqhi[key]) {
          window.layers.aqhi[key] = L.layerGroup();
        }
    
        await loadAQHIGroup(key);
    
        map.addLayer(window.layers.aqhi[key]);
  
        if (window._layerControl && window._layerControl._layers) {
          Object.values(window._layerControl._layers).forEach(l => {
            if (l.name === "AQHI Grid AB Stations") l.layer = window.layers.aqhi["Alberta"];
            else if (l.name === "AQHI Grid AB Stations+Sensors") l.layer = window.layers.aqhi["Alberta_BLEND"];
            else if (l.name === "AQHI Grid Forecast (3h)") l.layer = window.layers.aqhi["Alberta_FORECAST_3H"];
            else if (l.name === "AQHI Grid ACA Stations") l.layer = window.layers.aqhi["ACA_Boundary_2022"];
            else if (l.name === "AQHI Grid ACA Stations+Sensors") l.layer = window.layers.aqhi["ACA_Boundary_2022_BLEND"];
            else if (l.name === "AQHI Grid Edmonton Stations") l.layer = window.layers.aqhi["Edmonton"];
            else if (l.name === "AQHI Grid Edmonton Stations+Sensors") l.layer = window.layers.aqhi["Edmonton_BLEND"];
            else if (l.name === "AQHI Grid Parkland Stations") l.layer = window.layers.aqhi["Parkland_County"];
            else if (l.name === "AQHI Grid Parkland Stations+Sensors") l.layer = window.layers.aqhi["Parkland_County_BLEND"];
            else if (l.name === "AQHI Grid Strathcona Stations") l.layer = window.layers.aqhi["Strathcona"];
            else if (l.name === "AQHI Grid Strathcona Stations+Sensors") l.layer = window.layers.aqhi["Strathcona_BLEND"];
            else if (l.name === "AQHI Grid WCAS Stations") l.layer = window.layers.aqhi["WCAS_2024"];
            else if (l.name === "AQHI Grid WCAS Stations+Sensors") l.layer = window.layers.aqhi["WCAS_2024_BLEND"];
            else if (l.name === "AQHI Grid Yellowhead Stations") l.layer = window.layers.aqhi["Yellowhead"];
            else if (l.name === "AQHI Grid Yellowhead Stations+Sensors") l.layer = window.layers.aqhi["Yellowhead_BLEND"];
          });
        }
      }
    }
    
    
    // OPTIONAL overlays based on config
    const airshed = window.APP_CONFIG?.airshed;
    
    if (airshed === "ACA") {
      if (window.APP_CONFIG?.showACABoundary) {
        ACABoundaryLayer.addTo(map);
      }
    }
    
    if (airshed === "WCAS") {
      if (window.APP_CONFIG?.showWCASBoundary) {
        WCASBoundaryLayer.addTo(map);
      }
    }
  
    // ---- Roses: PM2.5 only ----
     
  
    window._layersAttached = true;
  }

  

    if (!map) {
      console.error("renderMap: window.map missing");
      return;
    }
  
    if (!window.AppData?.stations) {
      console.error("renderMap: AppData missing stations/purpleair");
      return;
    }

    

  // -----------------------
  // STATIONS
  // -----------------------

  window.AppData.stations.forEach(st => {

    const name = st.stationName || st.StationName || "";    
    if (
      excludedStations.includes(name) ||
      window.APP_CONFIG?.excludeStations?.includes(name)
    ) return;
    
    const stationName = st.stationName;
    const rows = st.rows;
  
    if (!rows || !rows.length) return;
  
  
    const lat = st.lat;
    const lon = st.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
  
 
    // AQHI value for color
    const aqhiRow = rows.find(r => r.ParameterName === "AQHI");
    // 2026-10-25: a government AQHI over 3 h old is drawn grey, except at our own ACA/WCAS stations,
    // which switch to our MDS-based AQHI (st.aqhi_override, see data.js) while it is under 3 h old.
    const ov = st.aqhi_override;
    const govStale = !!st.aqhi_stale;
    let aqhiVal = aqhiRow ? Number(aqhiRow.Value) : NaN;
    let color;
    if (ov && Number.isFinite(ov.aqhi)) {
      aqhiVal = ov.aqhi;
      color = window.getAQHIColor(aqhiVal);
    } else if (govStale && Number.isFinite(aqhiVal)) {
      color = "#bdbdbd";
    } else {
      color = Number.isFinite(aqhiVal) ? window.getAQHIColor(aqhiVal) : "#888888";
    }
    const fmtLocal = t => t.toLocaleString("en-CA", { timeZone: window.AB_TZ, hour: "numeric", minute: "2-digit", weekday: "short" });
    const staleNoteHTML = ov
      ? `<div style="margin:4px 0;padding:4px 6px;background:#eef6ff;border-left:3px solid #0099cb;font-size:12px">AQHI ${ov.aqhi > 10 ? "10+" : Math.round(ov.aqhi)} from our own station data at ${fmtLocal(ov.time)}. The government feed is delayed${aqhiRow ? ` (last update ${fmtLocal(new Date(aqhiRow.ReadingDate))})` : ""}.${ov.how ? `<br><span style="color:#555">Sources: ${ov.how}</span>` : ""}</div>`
      // only when there IS an old government number to grey out - a blank AQHI row (Enoch/Jasper since their
      // analyzers were shut down 2026-10-29) is just "no AQHI", not a stale one (Kevin 2026-11-16)
      : (govStale && aqhiRow && aqhiRow.Value !== null && isFinite(aqhiRow.Value) && Number(aqhiRow.Value) >= 1)
        ?`<div style="margin:4px 0;padding:4px 6px;background:#f3f3f3;border-left:3px solid #999;font-size:12px">Shown in grey: the government AQHI last updated ${fmtLocal(new Date(aqhiRow.ReadingDate))}, over 3 hours ago.</div>`
        : "";
  
    // timestamp: latest ReadingDate across rows that HAVE a value (rows[0] is NOT reliable). AEPA posts
    // the next hour as blank rows before the numbers arrive; counting those put the heading an hour
    // ahead of the readings under it (2026-11-24). Falls back to blank rows for an all-blank station.
    let latest = null, latestAny = null;
    rows.forEach(r => {
      const t = new Date(r.ReadingDate);
      if (isNaN(t)) return;
      if (!latestAny || t > latestAny) latestAny = t;
      if (r.Value !== null && r.Value !== "" && isFinite(r.Value) && (!latest || t > latest)) latest = t;
    });
    latest = latest || latestAny;
  
    const displayTime = latest ? window.formatHourRange(latest) : "";
  
    // Keep the popup dynamic, but order key params first (everything else after)
    const ordered = [
      "AQHI",
      "Outdoor Temperature",
      "Relative Humidity",
      "Wind Speed",
      "Wind Direction",
      "Precipitation",
      "Nitrogen Dioxide",
      "Total Oxides of Nitrogen",
      "Nitric Oxide",
      "Ozone",
      "Fine Particulate Matter",
      "Sulphur Dioxide",
      "Hydrogen Sulphide",
      "Total Reduced Sulphur",
      "Carbon Monoxide",
      "Total Hydrocarbons",
      "Methane",
      "Non-methane Hydrocarbons"
    ];
  
    const byParam = {};
    rows.forEach(r => { byParam[r.ParameterName] = r; });
  
    const used = new Set();
  
    const linesFirst = ordered
      .filter(p => {
        const r = byParam[p];
        return r &&
          r.Value !== null &&
          r.Value !== undefined &&
          !isNaN(Number(r.Value)) &&
          Number(r.Value) !== -10;
      })      
      .map(p => {
        used.add(p);
        const r = byParam[p];
        const u = r.Units ? `${r.Units}` : "";
        const label = r.Shortform || r.ParameterName;
    
        let val = r.Value;
    
        if (r.ParameterName === "AQHI") {
          const num = Number(val);
          if (val === null || val === undefined || val === "" || isNaN(num) || num === 0) {
            val = "-";
          } else {
            val = num > 10 ? "10+" : Math.round(num);
          }
        } else {
          // fixes float artifacts like 46.699999999999996 from
          // upstream unit-conversion arithmetic - round to 1 decimal
          // rather than displaying the raw stored value
          const num = Number(val);
          if (!isNaN(num)) val = Math.round(num * 10) / 10;
        }

        return { label, val, u };
      });

      const linesRest = rows
        .filter(r =>
          !used.has(r.ParameterName) &&
          r.Value !== null &&
          r.Value !== undefined &&
          !isNaN(Number(r.Value)) &&
          Number(r.Value) !== -10
        )
        
        .map(r => {
          const u = r.Units ? `${r.Units}` : "";
          const label = r.Shortform || r.ParameterName;
      
          let val = r.Value;
      
          if (r.ParameterName === "AQHI") {
            const num = Number(val);
            if (val === null || val === undefined || val === "" || isNaN(num) || num === 0) {
              val = "-";
            } else {
              val = num > 10 ? "10+" : Math.round(num);
            }
          } else {
            // fixes float artifacts like 46.699999999999996 from
            // upstream unit-conversion arithmetic - round to 1 decimal
            // rather than displaying the raw stored value
            const num = Number(val);
            if (!isNaN(num)) val = Math.round(num * 10) / 10;
          }

          return { label, val, u };
        });


    const imgPath = window.stationImages[stationName];
    
    const imageHTML = imgPath
      ? `<br><img src="${imgPath}" 
               style="width:100%;max-width:260px;border-radius:6px;margin-top:6px;">`
      : "";

    // enableStationHistory: false hides only this station link (AB_Overview,
    // 2026-10-01); the PurpleAir history link still follows enableHistory.
    // showGaugesLink: false drops the "View gauges" link (public WCAS + ACA maps, Kevin 2026-12-30)
    const showHistory = window.APP_CONFIG?.enableHistory === true &&
      window.APP_CONFIG?.enableStationHistory !== false;
    const historyLink = showHistory
      ? `<a href="https://dkevinm.github.io/AB_datapull/web/station_compare.html?station=${encodeURIComponent(stationName)}" target="_blank">
           View historical data
         </a><br>`
      : "";
    
    
    // Optional per-page addition (currently PAZA.html only, via the
    // showDNAChart config flag) - a placeholder div for the AQHI "DNA"
    // driver chart. Every other page leaves showDNAChart unset, so
    // dnaChartHTML is "" and popupHTML is byte-for-byte unchanged there.
    const dnaChartId = `dna-chart-${stationName.replace(/[^a-zA-Z0-9]/g, "_")}`;
    const dnaChartHTML = window.APP_CONFIG?.showDNAChart
      ? `<hr><div id="${dnaChartId}"></div>`
      : "";

    const allLines = [...linesFirst, ...linesRest];

    // Plain-text list on every page except PAZA, unchanged from before -
    // PAZA gets a real two-column table since the wider popup (added for
    // the DNA chart) left the old label:value list looking sparse/ragged.
    const paramListHTML = window.APP_CONFIG?.showDNAChart
      ? `<table style="border-collapse:collapse;width:100%;font-size:12px;">
           ${allLines.map(l => `
             <tr>
               <td style="padding:1px 8px 1px 0;text-align:left;white-space:nowrap;">${l.label}</td>
               <td style="padding:1px 0;text-align:right;white-space:nowrap;">${l.val}${l.u}</td>
             </tr>`).join("")}
         </table>`
      : allLines.map(l => `${l.label}: ${l.val}${l.u}`).join("<br>");

    // Health Canada's standard AQHI messaging - same bands as the color
    // coding above (getAQHIColor), not a per-page thing to reword.
    const healthMsg = Number.isFinite(aqhiVal)
      ? window.getAQHIHealthMessage(aqhiVal > 10 ? "10+" : aqhiVal)
      : null;
    const healthMsgHTML = healthMsg
      ? `<div style="margin-top:6px;padding:6px 8px;background:#f5f5f5;border-radius:4px;font-size:11px;line-height:1.4;">
           <strong>${healthMsg.risk}</strong><br>
           <span style="color:#555;">General population:</span> ${healthMsg.general}<br>
           <span style="color:#555;">At-risk population:</span> ${healthMsg.atRisk}
         </div>`
      : "";

    // Smoke forecast for this station specifically, not the province-
    // wide raster - see window.stationSmokeForecast above.
    // Smoke season only (Mar 1 - Oct 31) - see window.inSmokeSeason.
    const smokeFx = window.inSmokeSeason() ? window.stationSmokeForecast?.[stationName] : null;
    const smokeFxHTML = smokeFx
      ? `<div style="margin-top:6px;font-size:11px;">
           <strong>Smoke forecast (PM2.5, &micro;g/m&sup3;)</strong>
           <table style="width:100%;border-collapse:collapse;margin-top:2px;">
             <tr>
               ${["now","6h","12h","24h"].map(h => `<th style="font-weight:600;padding:1px 4px;">${h === "now" ? "Now" : "+" + h}</th>`).join("")}
             </tr>
             <tr>
               ${["now","6h","12h","24h"].map(h => `<td style="text-align:center;padding:1px 4px;">${smokeFx[h] != null ? smokeFx[h] : "—"}</td>`).join("")}
             </tr>
           </table>
         </div>`
      : "";

    // E-BAMs (portable PM2.5 monitors) are diamonds, not circles (Kevin 2026-11-25). They measure PM2.5 only,
    // so the government feed has no AQHI for them; the diamond shows an AQHI from PM2.5 alone, the same rule as
    // the PurpleAir dots. One with no current reading is grey, and comes off the map after 7 days (data.js).
    const isEbam = window.isEBAM(stationName);
    // "Sensor" stations on the government feed (Leduc/Cochrane/Olds Sensor) are diamonds too, Kevin 2026-11-25;
    // they keep their own AQHI and the usual grey-when-stale colour.
    const isDiamond = isEbam || window.isSensorStation(stationName);
    const ebamPm = isEbam ? rows.find(r => r.ParameterName === "Fine Particulate Matter" && r.Value !== null && r.Value !== "" && isFinite(r.Value)) : null;
    const ebamAq = ebamPm ? window.paPmOnlyAQHI(Math.max(Number(ebamPm.Value), 0.1)) : null;
    const ebamLast = isEbam ? window.ebamStatus?.stations?.[stationName]?.last_value_utc : null;
    const ebamNoteHTML = !isEbam ? "" : ebamPm
      ? `<div style="margin-top:6px;font-size:11px;color:#555;">E-BAM: a portable PM2.5 monitor (dust only, no gases). The number in the diamond is an AQHI from PM2.5 alone${ebamPm.stale ? "; grey because the reading is over 3 hours old" : ""}.</div>`
      : `<div style="margin:4px 0;padding:4px 6px;background:#f3f3f3;border-left:3px solid #999;font-size:12px">E-BAM (portable PM2.5 monitor): <b>no reading${ebamLast ? " since " + fmtLocal(new Date(ebamLast)) : " in the last day"}</b>. It comes off the map after 7 days without a reading.</div>`;

    const popupHTML = `
      <strong>${stationName}</strong><br>
      <small>${displayTime}</small><br>
      <small>Hourly average</small><br><br>
      ${staleNoteHTML}
      ${paramListHTML}
      ${ebamNoteHTML}
      ${rows.some(r => r.ours) ? `<div style="font-size:11px;color:#555;margin-top:2px;">Weather/precipitation from station data (not on the government feed)</div>` : ""}
      ${healthMsgHTML}
      ${smokeFxHTML}
      ${imageHTML}
      <hr>
      ${historyLink}
      ${window.APP_CONFIG?.showGaugesLink === false ? "" : `<a href="gauges.html?station=${encodeURIComponent(stationName)}" target="_blank">
        View gauges</a>`}
      ${dnaChartHTML}
    `;

    // Wider popup only where the DNA chart needs the room - every other
    // page gets Leaflet's default sizing, unchanged.
    const popupOptions = window.APP_CONFIG?.showDNAChart
      ? { maxWidth: 260, minWidth: 240 }
      : {};

    const marker = isDiamond
      ? L.marker([lat, lon], {
          icon: isEbam
            ? window.ebamIcon(ebamAq == null ? "#9e9e9e" : (ebamPm.stale ? "#bdbdbd" : window.getAQHIColor(ebamAq)), ebamAq)
            : window.ebamIcon(Number.isFinite(aqhiVal) && aqhiVal >= 1 ? color : "#9e9e9e", Number.isFinite(aqhiVal) && aqhiVal >= 1 ? aqhiVal : null),
          pane: dotPane("stationPane", 450), keyboard: false, riseOnHover: true
        }).bindPopup(popupHTML, popupOptions)
      : L.circleMarker([lat, lon], {
      radius: 18,
      fillColor: color,
      color: "#222",
      weight: 2,
      fillOpacity: 0.85,
      pane: dotPane("stationPane", 450)   // above the AQHI grid (see dotPane)
    }).bindPopup(popupHTML, popupOptions);

    // Plotly needs a real DOM element, which only exists once Leaflet
    // actually opens this popup - popupopen is the right hook, not
    // build time (the div isn't in the document until then).
    if (!isEbam && window.APP_CONFIG?.showDNAChart && typeof window.renderDNAChartInto === "function") {
      marker.on("popupopen", function () {
        window.renderDNAChartInto(dnaChartId, rows, aqhiVal);
      });
    }

    // choose which layer the marker belongs to
    // ALWAYS add to Alberta layer
    window.layers.stations.addLayer(marker);
    
    
    
    // add AQHI number inside circle
    if (!isDiamond && Number.isFinite(aqhiVal)) {
    
      const label = L.marker([lat, lon], {
        icon: L.divIcon({
          className: "aqhi-label",
          html: (!isFinite(aqhiVal) || aqhiVal === 0
            ? "-"
            : (aqhiVal > 10 ? "10+" : Math.round(aqhiVal))
          ),
          iconSize: [30, 30],
          iconAnchor: [15, 15]
        }),
        interactive: false
      });
    
      window.layers.stations.addLayer(label);
      
    }  

  });

  // Environment Canada town squares, only while Alberta's feed is down (see renderECBackupDots)
  await renderECBackupDots();


  // ---- ROSES ----
  if (
    map.hasLayer(window.layers.rose_pm25) ||
    map.hasLayer(window.layers.rose_no2) ||
    map.hasLayer(window.layers.rose_so2)
  ) {
    await loadRoses();
  } else {
    window.layers.rose_pm25.clearLayers();
    window.layers.rose_no2.clearLayers();
    window.layers.rose_so2.clearLayers();
  }
  
  console.log("Map rendered.");
};



  function buildRoseTable(p, pollutant) {
  
    let unit = "";
    if (pollutant === "PM25") unit = "µg/m³";
    if (pollutant === "NO2")  unit = "ppb";
    if (pollutant === "SO2")   unit = "ppb";
  
    const dirs = ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"];

    const bins = ["calm","low","med","high"];
  
    let html = `
      <div style="min-width:260px">
        <strong>${p.station || "Station"}</strong><br>
        <small>${p.period || "Last 7 Days"} – ${p.pollutant || pollutant}</small>
        <br><br>
        <table style="
          border-collapse: collapse;
          width:100%;
          font-size:12px;
          text-align:center;
        ">
          <tr style="background:#f0f0f0;">
            <th style="border:1px solid #ccc;padding:4px;">Dir</th>
            <th style="border:1px solid #ccc;padding:4px;">Calm</th>
            <th style="border:1px solid #ccc;padding:4px;">Low</th>
            <th style="border:1px solid #ccc;padding:4px;">Med</th>
            <th style="border:1px solid #ccc;padding:4px;">High</th>
          </tr>
    `;
  
    dirs.forEach(d => {
      html += `<tr>`;
      html += `<td style="border:1px solid #ccc;padding:4px;"><b>${d}</b></td>`;
  
      bins.forEach(b => {
        const val = Number(p[`${d}_${b}`] || 0);
        html += `<td style="border:1px solid #ccc;padding:4px;">
                  ${val.toFixed(1)}
                 </td>`;
      });
  
      html += `</tr>`;
    });
  
    html += `</table><br>`;
  
    html += `
      <div style="font-size:12px">
        <b>Summary:</b><br>
        Period: ${p.start_date} → ${p.end_date}<br>
        Overall Mean: ${Number(p.overall_mean || 0).toFixed(1)} ${unit}<br>
        Predominant Direction: <b>${p.dominant_dir || "--"}</b>
        (${Number(p.dominant_value || 0).toFixed(1)} ${unit},
        ${Number(p.dominant_percent || 0).toFixed(1)}%)<br>
        Calm Conditions: ${Number(p.calm_percent || 0).toFixed(1)}%<br>
        Total Samples: ${p.n_total || 0}
      </div>
    </div>
    `;
  
    return html;
  }






  // roses
  window.loadRoses = async function () {

    const map = window.map;

    console.log("Loading roses...");
  
    const types = [
      { key: "PM25", layer: window.layers.rose_pm25 },
      { key: "NO2",  layer: window.layers.rose_no2  },
      { key: "SO2",  layer: window.layers.rose_so2  }
    ];
    
  
    // Clear all rose layers upfront
    types.forEach(t => {
      if (map.hasLayer(t.layer)) {
        t.layer.clearLayers();
      }
    });
    // Fetch all GeoJSON files in parallel
    const results = await Promise.all(
      types.map(t =>
        fetch(`data/rose_${t.key}.geojson`)
          .then(r => {
            if (!r.ok) throw new Error(`HTTP ${r.status} loading rose_${t.key}.geojson`);
            return r.json();
          })
          .then(geo => ({ t, geo }))
          .catch(err => { console.error(`Failed to load rose_${t.key}.geojson:`, err); return null; })
      )
    );
    results.forEach(item => {
      if (!item) return;
      const { t, geo } = item;    
  
  
      geo.features.forEach(f => {

        const bounds = map.getBounds();
        const lat = f.geometry.coordinates[1];
        const lon = f.geometry.coordinates[0];
        
        if (!bounds.contains([lat, lon])) return;
        
    

  
        const latlng = L.latLng(
          f.geometry.coordinates[1],
          f.geometry.coordinates[0]
        );
  
        // draw wedges
        drawRose(latlng, f.properties, t.layer, t.key);
  
        // add center marker for popup
        const centerMarker = L.circleMarker(latlng, {
          radius: 4,
          fillColor: "#000",
          color: "#000",
          weight: 1,
          fillOpacity: 1
        });
  
        centerMarker.bindPopup(
          buildRoseTable(f.properties, t.key)
        );
  
        centerMarker.addTo(t.layer);
      });
    });  
  
    console.log("Roses done.");
  }








