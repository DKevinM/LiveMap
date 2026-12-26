// Fixed-size live pollution roses (2026-12-26, Kevin: "add the live roses to the ACA and WCAS public maps too").
// Opt-in: a page sets APP_CONFIG.fixedRoses = true and loads this file after render.js / map.js.
// The shared roses (render.js drawRose) are sized in map units, 10*2^(zoom-8) px, so at zoom 6-7 they are
// 2-5 px and hide under the station circles. This copy of window.loadRoses draws each rose as a ring around the
// station at a fixed screen size (shrunk where stations crowd together), with hover detail and a click table.
// Data: data/rose_{PM25,NO2,SO2}.geojson, last 7 days of the live government feed (python/build_roses.py, hourly),
// times in UTC. Same idea as the PAZA-only rose block (drafts/paza_station_year/rose_hover_block.html).
(function () {
  if (!(window.APP_CONFIG && window.APP_CONFIG.fixedRoses)) return;
  const DIRS = ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"];
  const BINS = [
    { s: "_calm", c: "#9ecae1", t: "calm (under 2 km/h)" },
    { s: "_low",  c: "#91cf60", t: "light (2–10 km/h)" },
    { s: "_med",  c: "#fc8d59", t: "moderate (10–25 km/h)" },
    { s: "_high", c: "#a50026", t: "strong (over 25 km/h)" }
  ];
  const TYPES = {
    PM25: { lab: "PM<sub>2.5</sub>", u: "µg/m³", dp: 1 },
    NO2:  { lab: "NO<sub>2</sub>",  u: "ppb",   dp: 1 },
    SO2:  { lab: "SO<sub>2</sub>",  u: "ppb",   dp: 1 }
  };
  const LAYERS = [["rose_pm25", "PM25"], ["rose_no2", "NO2"], ["rose_so2", "SO2"]];
  const HOLE = 20;                                   // station circle is 18 px + 2 px edge
  const MINPET = 10;                                 // shortest petal when stations crowd together
  const petal = z => z <= 6 ? 18 : z === 7 ? 26 : z === 8 ? 32 : z === 9 ? 38 : 44;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const TZ = window.AB_TZ || "Etc/GMT+6";
  const fmtUTC = s => {                              // "2026-12-25 18:00" (UTC) -> "Dec 25, 12 p.m." local
    if (!s) return "";
    const d = new Date(s.replace(" ", "T") + ":00Z");
    if (isNaN(d)) return s;
    return d.toLocaleString("en-CA", { timeZone: TZ, month: "short", day: "numeric", hour: "numeric", hour12: true })
      .replace(/\b(a|p)\.?m\.?/i, (m, x) => x.toLowerCase() + ".m.");
  };
  let LIVE = null, LIVE_KEY = -1, GEN = 0, legend = null;

  function sector(ri, ro, a1, a2) {
    const P = (r, a) => (r * Math.cos(a)).toFixed(2) + " " + (r * Math.sin(a)).toFixed(2);
    return `M${P(ri, a1)} L${P(ro, a1)} A${ro} ${ro} 0 0 1 ${P(ro, a2)} L${P(ri, a2)} A${ri} ${ri} 0 0 0 ${P(ri, a1)} Z`;
  }

  function roseIcon(r, L0) {
    const step = 2 * Math.PI / 16;
    const tot = r.m.map((row, i) => row.reduce((a, v, j) => a + (r.n[i][j] ? Math.max(0, v) : 0), 0));
    const mx = Math.max(1e-9, ...tot);
    const R = HOLE + L0 + 2;
    let paths = `<circle r="${HOLE + L0}" fill="#fff" fill-opacity="0.6" stroke="#666" stroke-width="0.5" style="pointer-events:none"/>` +
      `<circle r="${HOLE}" fill="none" stroke="#666" stroke-width="0.5" style="pointer-events:none"/>`;
    DIRS.forEach((d, i) => {
      const a1 = i * step - step / 2 - Math.PI / 2 + 0.03, a2 = (i + 1) * step - step / 2 - Math.PI / 2 - 0.03;
      let rr = HOLE;
      BINS.forEach((b, j) => {
        const v = r.n[i][j] ? r.m[i][j] : 0;
        if (v <= 0) return;
        const r2 = rr + v / mx * L0;
        paths += `<path d="${sector(rr, r2, a1, a2)}" fill="${b.c}" stroke="#333" stroke-width="0.35" data-d="${i}" data-b="${j}"/>`;
        rr = r2;
      });
    });
    return L.divIcon({
      className: "rfx-icon",
      html: `<svg width="${2 * R}" height="${2 * R}" viewBox="${-R} ${-R} ${2 * R} ${2 * R}">${paths}</svg>`,
      iconSize: [2 * R, 2 * R], iconAnchor: [R, R]
    });
  }

  function baseTip(r) {
    const T = TYPES[r.pol], f = v => Number(v).toFixed(T.dp);
    return `<div class="rfx-tip"><b>${esc(r.station)}</b><br>${T.lab} rose, ${r.label} <small>(live, not yet validated)</small>` +
      `<br>Average ${f(r.mean)} ${T.u}; highest from the <b>${r.top}</b> (${f(r.top_v)} ${T.u})</div>`;
  }

  function table(r) {
    const T = TYPES[r.pol], f = v => Number(v).toFixed(T.dp);
    let h = `<div style="min-width:270px"><b>${esc(r.station)}</b> &ndash; ${T.lab} rose, ${r.label}<br>` +
      `<small>Live government-feed hourly data (not yet validated). Average ${T.lab} (${T.u}) for each wind direction and wind speed; small number = hours.</small>` +
      `<table class="rfx-tab"><tr><th>Wind from</th><th>Calm<br><small>&lt;2</small></th><th>Light<br><small>2–10</small></th>` +
      `<th>Moderate<br><small>10–25</small></th><th>Strong<br><small>&gt;25 km/h</small></th></tr>`;
    DIRS.forEach((d, i) => {
      h += `<tr><td><b>${d}</b></td>` + BINS.map((b, j) => {
        const n = r.n[i][j];
        return `<td>${n ? f(r.m[i][j]) + ` <small>${n}</small>` : "–"}</td>`;
      }).join("") + `</tr>`;
    });
    return h + `</table><div style="font-size:12px;margin-top:5px">Average ${f(r.mean)} ${T.u} over ${r.hours} hours; calm ${r.calm}% of the time.</div></div>`;
  }

  // data/rose_*.geojson -> { from, to, pols: { PM25: [ {station, lat, lon, m, n, mean, hours, calm, top, top_v} ] } }
  function getLive() {
    const key = Math.floor(Date.now() / 3600000);
    if (LIVE && LIVE_KEY === key) return LIVE;
    LIVE_KEY = key;
    LIVE = Promise.all(LAYERS.map(([, pol]) => fetch(`data/rose_${pol}.geojson?b=${key}`, { cache: "no-cache" })
        .then(r => r.ok ? r.json() : null).catch(() => null).then(g => [pol, g])))
      .then(res => {
        const out = { from: "", to: "", pols: {} };
        res.forEach(([pol, g]) => {
          out.pols[pol] = [];
          (g && g.features || []).forEach(f => {
            const p = f.properties;
            if (!p.n_total) return;
            const m = DIRS.map(d => BINS.map(b => +p[d + b.s] || 0)), n = DIRS.map(d => BINS.map(b => +p[d + b.s + "_n"] || 0));
            let ti = 0, tv = -Infinity;
            DIRS.forEach((d, i) => { if (p[d + "_n"] > 0 && p[d + "_mean"] > tv) { tv = p[d + "_mean"]; ti = i; } });
            const calmN = n.reduce((a, row) => a + row[0], 0);
            out.pols[pol].push({ station: p.station, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], m, n,
              mean: p.overall_mean, hours: p.n_total, calm: Math.round(calmN / p.n_total * 1000) / 10, top: DIRS[ti], top_v: tv });
            if (!out.from || p.start_date < out.from) out.from = p.start_date;
            if (!out.to || p.end_date > out.to) out.to = p.end_date;
          });
        });
        return out;
      })
      .catch(e => { console.error("live roses", e); LIVE = null; return null; });
    return LIVE;
  }

  function showLegend(on, live) {
    const map = window.map;
    if (!on) { if (legend) { map.removeControl(legend); legend = null; } return; }
    if (legend) map.removeControl(legend);
    legend = L.control({ position: "topleft" });
    legend.onAdd = () => {
      const d = L.DomUtil.create("div", "rfx-legend");
      d.innerHTML = `<b>Pollution roses</b> <small style="color:#666">live feed, not yet validated</small><br>` +
        `<small>Last 7 days${live && live.from ? ` (${fmtUTC(live.from)} – ${fmtUTC(live.to)})` : ""}</small><br>` +
        BINS.map(b => `<span style="display:inline-block;width:10px;height:10px;background:${b.c};margin-right:3px;vertical-align:middle"></span>${b.t.split(" (")[0]}`).join(" &nbsp;") +
        `<br><small style="color:#666">Petal = average level when the wind blows from that way, by wind speed. Hover a petal for the number; click for the table.</small>`;
      L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d);
      return d;
    };
    legend.addTo(map);
  }

  const anyRoseOn = () => LAYERS.some(([k]) => window.layers[k] && window.map.hasLayer(window.layers[k]));

  async function loadRosesFixed() {
    const map = window.map;
    if (!map || !window.layers) return;
    if (!map.getPane("rfxPane")) map.createPane("rfxPane").style.zIndex = 445;   // above PurpleAir (440), under station circles (450)
    const gen = ++GEN;
    const live = anyRoseOn() ? await getLive() : null;
    if (gen !== GEN) return;                       // a newer redraw started while this one waited
    LAYERS.forEach(([k]) => window.layers[k] && window.layers[k].clearLayers());
    showLegend(!!live && anyRoseOn(), live);
    if (!live) return;
    const z = map.getZoom(), full = petal(z);
    const label = `last 7 days (${fmtUTC(live.from)} – ${fmtUTC(live.to)})`;
    for (const [k, pol] of LAYERS) {
      const lyr = window.layers[k];
      if (!lyr || !map.hasLayer(lyr)) continue;
      const list = live.pols[pol] || [];
      const pts = list.map(s => map.latLngToLayerPoint([s.lat, s.lon]));
      list.forEach((s, idx) => {
        // shrink the petals where another station is close on screen, so neighbours overlap less
        let near = Infinity;
        pts.forEach((p, j) => { if (j !== idx) near = Math.min(near, pts[idx].distanceTo(p)); });
        const L0 = Math.max(MINPET, Math.min(full, Math.floor(near / 2 - HOLE - 1)));
        const r = Object.assign({ pol, label }, s);
        const base = baseTip(r);
        const mk = L.marker([s.lat, s.lon], { icon: roseIcon(r, L0), pane: "rfxPane", keyboard: false, bubblingMouseEvents: false })
          .bindTooltip(base, { sticky: true, direction: "top", offset: [0, -10] })
          .bindPopup(table(r), { maxWidth: 360 });
        mk.on("mouseover", e => {
          const t = e.originalEvent && e.originalEvent.target;
          if (!t || !t.dataset || t.dataset.d == null) { mk.setTooltipContent(base); return; }
          const i = +t.dataset.d, j = +t.dataset.b, n = r.n[i][j];
          mk.setTooltipContent(base.replace(/<\/div>$/, "") + `<hr style="margin:3px 0">Wind from <b>${DIRS[i]}</b>, ${BINS[j].t}:<br>` +
            `${Number(r.m[i][j]).toFixed(TYPES[pol].dp)} ${TYPES[pol].u} average over ${n} hour${n === 1 ? "" : "s"}</div>`);
        });
        mk.addTo(lyr);
      });
    }
  }

  const css = document.createElement("style");
  css.textContent = `
    .rfx-icon { pointer-events: none !important; background: none; border: 0; }
    .rfx-icon svg { overflow: visible; pointer-events: none; }
    .rfx-icon path { pointer-events: visiblePainted; cursor: pointer; }
    .rfx-icon path:hover { stroke: #000; stroke-width: 1.2; }
    .rfx-tip { font-size: 12px; line-height: 1.35; }
    .rfx-tab { border-collapse: collapse; font-size: 11.5px; text-align: center; margin-top: 6px; }
    .rfx-tab th, .rfx-tab td { border: 1px solid #ccc; padding: 2px 5px; }
    .rfx-tab th { background: #f0f0f0; }
    .rfx-tab td small { color: #777; }
    .rfx-legend { background: #fff; padding: 6px 8px; border-radius: 6px; box-shadow: 0 1px 4px rgba(0,0,0,.3);
                  font: 12px/1.35 sans-serif; max-width: 235px; }`;
  document.head.appendChild(css);

  (function start() {
    if (!window.map || !window.layers || typeof window.loadRoses !== "function") return setTimeout(start, 300);
    window.loadRoses = loadRosesFixed;             // render.js and map.js call (window.)loadRoses
    // map.js clears every rose layer when any one is turned off: redraw the ones still on
    window.map.on("overlayremove", e => {
      if (LAYERS.some(([k]) => e.layer === window.layers[k])) setTimeout(() => anyRoseOn() ? loadRosesFixed() : showLegend(false), 0);
    });
    window.map.on("zoomend", () => { if (anyRoseOn()) loadRosesFixed(); });
    if (anyRoseOn()) loadRosesFixed();
  })();
})();
