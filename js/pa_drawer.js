// PurpleAir drawer, shared (2026-12-31, Kevin: "the purpleair in the wcas public link is not the same as the paza - can it
// be made that way for both the public and the members link"). Same drawer as the PAZA map's (PAZA.html PAZA_PA block,
// source drafts/paza_station_year/pa_block.html): a click on a PurpleAir sensor INSIDE the zone opens a drawer under the
// map with what the popup showed (now), the 2026 PM2.5 trend (1 hour / 24 hours), 2026 numbers, monthly averages and
// "Compare with the closest station" (PM2.5 from the network's 2026 record: validated, then live). Sensors outside the
// zone keep the plain popup. Data: <base>index.json + <base><sensor>.json, built by
// drafts/paza_station_year/build_pa_year.py --net=<net> (cron hourly). Page setup, before this file:
//   window.PA_DRAWER = { base: "https://status.krmenvironmental.com/livemap/data/station_year/wcas/pa/",
//                        record: "WCAS station", series: name => window.syStationSeries(name) };
// Optional: clock (default "Alberta standard time (MST)"), short ({long name: short name}), stationNote (one line under the
// comparison, e.g. that the station data are not validated).
(function () {
  const CSS = "\n  #pa-d { position: fixed; left: 0; right: 0; bottom: 0; height: 52vh; z-index: 2500; transform: translateY(105%);\n    transition: transform .32s cubic-bezier(.2,.8,.2,1); background: #0f141b; color: #e8edf3; border-top: 1px solid #2a3340;\n    border-radius: 16px 16px 0 0; box-shadow: 0 -12px 32px rgba(0,0,0,.45); display: flex; flex-direction: column;\n    font: 15px/1.4 system-ui, -apple-system, \"Segoe UI\", Roboto, sans-serif; }\n  body.pa-open #pa-d { transform: none; }\n  #pa-d .hd { display: flex; align-items: flex-start; gap: 14px; padding: 12px 18px 8px; }\n  #pa-d .pa-title { min-width: 0; flex: 1; }\n  #pa-d h3 { margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -.2px; }\n  #pa-sub { color: #9aa4b2; font-size: 13px; margin-top: 2px; }\n  #pa-now { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; align-items: stretch; }\n  #pa-now .chip { background: #151b23; border: 1px solid #2a3340; border-radius: 10px; padding: 5px 10px; font-size: 13px; color: #c9d1db; }\n  #pa-now .chip b { color: #fff; font-size: 17px; }\n  #pa-now .aq { color: #111; font-weight: 800; border: 0; }\n  #pa-avg { display: flex; gap: 2px; margin-left: auto; background: #151b23; border: 1px solid #2a3340; border-radius: 999px; padding: 3px; flex: 0 0 auto; }\n  #pa-avg button { background: none; border: 0; color: #e8edf3; font: 600 14px/1 system-ui, sans-serif; padding: 6px 10px; border-radius: 999px; cursor: pointer; }\n  #pa-avg button[aria-pressed=\"true\"] { background: #5aa9ff; color: #06121f; }\n  #pa-x { background: none; border: 0; color: #9aa4b2; font-size: 30px; line-height: 1; cursor: pointer; padding: 0 4px; }\n  #pa-x:hover { color: #fff; }\n  #pa-d .bd { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 14px; padding: 0 18px 14px; }\n  #pa-chart { min-height: 0; height: 100%; }\n  #pa-side { overflow-y: auto; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; align-content: start; padding-right: 2px; }\n  #pa-side .c { background: #151b23; border: 1px solid #2a3340; border-radius: 12px; padding: 9px 12px; }\n  #pa-side .c.w { grid-column: 1 / -1; }\n  #pa-side .k { color: #9aa4b2; font-size: 11.5px; text-transform: uppercase; letter-spacing: .06em; font-weight: 700; }\n  #pa-side .big { font-size: 26px; font-weight: 800; line-height: 1.15; font-variant-numeric: tabular-nums; }\n  #pa-side .big small { font-size: 13px; font-weight: 600; color: #9aa4b2; }\n  #pa-side .t { color: #c9d1db; font-size: 13px; }\n  #pa-season { display: flex; align-items: flex-end; gap: 2px; height: 40px; margin-top: 6px; }\n  #pa-season i { flex: 1; background: #5aa9ff; border-radius: 2px 2px 0 0; min-height: 2px; opacity: .8; }\n  #pa-season i.pk { background: #ffb454; opacity: 1; }\n  #pa-side .mo { display: flex; gap: 2px; color: #6b7685; font-size: 10px; } #pa-side .mo span { flex: 1; text-align: center; }\n  #pa-cmp { width: 100%; background: #ffb454; color: #1a1206; border: 0; border-radius: 10px; padding: 9px 12px; font: 700 14.5px/1.25 system-ui, sans-serif;\n    cursor: pointer; text-align: left; }\n  #pa-cmp small { display: block; font-weight: 600; opacity: .8; font-size: 12.5px; }\n  #pa-cmp.on { background: #2a3340; color: #ffb454; }\n  #pa-cmpsel { margin-top: 6px; width: 100%; background: #151b23; color: #e8edf3; border: 1px solid #2a3340; border-radius: 8px; padding: 5px; font: 13px system-ui, sans-serif; }\n  #pa-cmpres { margin-top: 8px; }\n  #pa-cmpres table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 12.5px; font-variant-numeric: tabular-nums; }\n  #pa-cmpres th { color: #9aa4b2; font-weight: 600; text-align: left; padding: 2px 4px; border-bottom: 1px solid #2a3340; }\n  #pa-cmpres td { padding: 3px 4px; color: #c9d1db; }\n  @media (max-width: 760px) {\n    #pa-d { height: 72vh; }\n    body.pa-open #clear-btn, body.pa-open #search-box, body.pa-open #howto-btn { display: none !important; }\n    #pa-d .hd { flex-wrap: wrap; gap: 8px; position: relative; padding-right: 44px; }\n    #pa-d .hd > .pa-title { flex: 1 1 100%; }\n    #pa-d h3 { font-size: 18px; } #pa-sub { font-size: 12px; }\n    #pa-x { position: absolute; right: 10px; top: 6px; }\n    #pa-avg { margin-left: 0; }\n    #pa-d .bd { grid-template-columns: minmax(0, 1fr); grid-template-rows: 280px auto; overflow-y: auto; }\n    #pa-side { overflow: visible; }\n  }\n";
  const DOM = "<div id=\"pa-d\" role=\"dialog\" aria-label=\"PurpleAir sensor 2026\" aria-hidden=\"true\">\n  <div class=\"hd\">\n    <div class=\"pa-title\"><h3 id=\"pa-name\"></h3><div id=\"pa-sub\"></div><div id=\"pa-now\"></div></div>\n    <div id=\"pa-avg\" role=\"group\" aria-label=\"Averaging\"><button type=\"button\" data-a=\"1\">1 hour</button><button type=\"button\" data-a=\"24\">24 hours</button></div>\n    <button id=\"pa-x\" type=\"button\" aria-label=\"Close\">&times;</button>\n  </div>\n  <div class=\"bd\"><div id=\"pa-chart\"></div><div id=\"pa-side\"></div></div>\n</div>";

  const CFG = window.PA_DRAWER || {};
  if (!CFG.base) return;
  const BASE = CFG.base;
  const IDX_URL = BASE + "index.json";
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const SHORT = CFG.short || {};
  const nice = n => SHORT[n] || n;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = n => String(n).padStart(2, "0");
  const tsStr = ms => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
  const when = ms => { const d = new Date(ms); return `${MON[d.getUTCMonth()]} ${d.getUTCDate()}, ${pad(d.getUTCHours())}:00`; };
  const day = ms => { const d = new Date(ms); return `${MON[d.getUTCMonth()]} ${d.getUTCDate()}`; };
  const f1 = v => v == null || !isFinite(v) ? "–" : (Math.round(v * 10) / 10).toFixed(1);
  // QA-reviewed months (2027-01-01, Kevin: "yes use the reviewed hours for those months going forward please"): the
  // builder puts info.qa = [{month, k0, k1, dec, edits}] on sensors whose month was checked in the monthly PurpleAir
  // review; those hours are the reviewed ones, the other months are the automatic ones. qaText -> "Sep–Nov".
  const qaText = qa => {
    const g = [];
    (qa || []).forEach(q => { const m = +q.month.slice(5) - 1, last = g[g.length - 1]; if (last && last[1] === m - 1) last[1] = m; else g.push([m, m]); });
    return g.map(([a, b]) => a === b ? MON[a] : `${MON[a]}–${MON[b]}`).join(", ");
  };
  const PM_1H = 80, PM_24H = 29;            // Alberta 1-hour AAAQG, 24-hour AAAQO (µg/m³)
  // styles + drawer, added to the page here (shared file; PAZA.html has its own page-local copy of this drawer)
  const styleEl = document.createElement("style"); styleEl.textContent = CSS; document.head.appendChild(styleEl);
  const wrap = document.createElement("div"); wrap.innerHTML = DOM;
  const d = wrap.firstElementChild;
  (document.body ? Promise.resolve() : new Promise(r => document.addEventListener("DOMContentLoaded", r))).then(() => document.body.appendChild(d));
  const $ = id => d.querySelector("#" + id);

  let index = null, cur = null;
  const idxP = fetch(IDX_URL, { cache: "no-cache" }).then(r => r.ok ? r.json() : null).then(j => (index = j)).catch(() => null);
  const files = {};
  const loadPA = i => files[i] = files[i] || fetch(`${BASE}${i}.json?b=${encodeURIComponent(index.built)}`)
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch(e => { delete files[i]; throw e; });

  function daily(a) {
    const out = [];
    for (let k = 0; k * 24 < a.length; k++) {
      const s = a.slice(k * 24, k * 24 + 24).filter(v => v != null);
      out.push(s.length >= 18 ? s.reduce((p, q) => p + q, 0) / s.length : null);
    }
    return out;
  }
  const mean = a => { const s = a.filter(v => v != null); return s.length ? s.reduce((p, q) => p + q, 0) / s.length : null; };

  function close() { document.body.classList.remove("pa-open"); d.setAttribute("aria-hidden", "true"); cur = null; }
  $("pa-x").onclick = close;
  document.addEventListener("keydown", e => { if (e.key === "Escape" && document.body.classList.contains("pa-open")) close(); });

  async function open(idx, nowHtml) {
    await idxP;
    const info = index && index.sensors[idx];
    if (!info) return false;
    if (typeof window.closeStory === "function" && document.body.classList.contains("sp-panel-open")) window.closeStory();
    if (typeof window.syClose === "function") window.syClose();
    document.body.classList.remove("pz-open");                 // the passive drawer uses the same spot
    window.map.closePopup();
    cur = { idx, info, avg: (cur && cur.avg) || "24", cmp: null, st: info.near[0] && info.near[0].name };
    $("pa-name").textContent = info.name;
    $("pa-sub").textContent = `PurpleAir sensor ${idx} · PM2.5, corrected the same way as the map · ` + (info.qa
      ? `${qaText(info.qa)}: hours checked in our monthly review · other months: live sensor data, not validated`
      : "live sensor data, not validated");
    $("pa-now").innerHTML = nowHtml;
    if (window.Plotly) Plotly.purge($("pa-chart"));
    $("pa-chart").innerHTML = `<p style="color:#9aa4b2">Loading 2026…</p>`; $("pa-side").innerHTML = "";
    document.body.classList.add("pa-open"); d.setAttribute("aria-hidden", "false");
    try { cur.pa = await loadPA(idx); } catch (e) { $("pa-chart").innerHTML = `<p>Couldn't load this sensor's 2026 record. Try again in a minute.</p>`; return true; }
    draw();
    return true;
  }

  function seg() {
    d.querySelectorAll("#pa-avg button").forEach(b => {
      b.setAttribute("aria-pressed", b.dataset.a === cur.avg);
      b.onclick = () => { cur.avg = b.dataset.a; draw(); };
    });
  }

  function draw() {
    if (!cur || !cur.pa) return;
    seg();
    const pa = cur.pa, t0 = Date.parse(pa.h0 + ":00Z"), a = pa.pm, D = daily(a);
    const S = cur.cmp && cur.cmp.sd;
    const sa = S ? alignStation(S, a.length) : null;
    // ---- chart ----
    const traces = [], L = {
      paper_bgcolor: "#0f141b", plot_bgcolor: "#0f141b", font: { color: "#c9d1db", size: 12, family: "system-ui, sans-serif" },
      margin: { l: 52, r: 14, t: 34, b: 34 }, hovermode: "x unified", showlegend: true,
      legend: { orientation: "h", x: 0, y: 1.02, yanchor: "bottom", xanchor: "left", font: { size: 12 } },
      xaxis: { type: "date", gridcolor: "#222b36", hoverformat: cur.avg === "24" ? "%a %b %d" : "%a %b %d, %H:%M" },
      yaxis: { title: { text: "PM2.5 µg/m³" }, gridcolor: "#222b36", zeroline: false, rangemode: "tozero" }, shapes: [], annotations: []
    };
    const xs = cur.avg === "24" ? D.map((_, k) => new Date(Date.UTC(2026, 0, 1) + k * 864e5).toISOString().slice(0, 10)) : a.map((_, k) => tsStr(t0 + k * 36e5));
    const ys = cur.avg === "24" ? D.map(v => v == null ? null : Math.round(v * 10) / 10) : a;
    traces.push({ type: "scattergl", mode: "lines", x: xs, y: ys, name: cur.info.name + " (PurpleAir)", line: { color: "#b48cff", width: 1.4 },
      connectgaps: false, hovertemplate: "%{y} µg/m³<extra></extra>" });
    if (sa) {
      const sy = cur.avg === "24" ? daily(sa).map(v => v == null ? null : Math.round(v * 10) / 10) : sa;
      traces.push({ type: "scattergl", mode: "lines", x: xs, y: sy, name: nice(cur.cmp.name) + " station", line: { color: "#ffb454", width: 1.4 },
        connectgaps: false, hovertemplate: "%{y} µg/m³<extra></extra>" });
      if (S.liveFrom) {
        const x0 = tsStr(S.liveFrom);
        L.shapes.push({ type: "rect", xref: "x", yref: "paper", x0, x1: xs[xs.length - 1], y0: 0, y1: 1, layer: "below", fillcolor: "rgba(224,161,0,0.12)", line: { width: 0 } });
        L.annotations.push({ xref: "paper", x: 1, xanchor: "right", yref: "paper", y: 1, yanchor: "top", showarrow: false, text: "Shaded: station live, not yet validated ", font: { size: 11, color: "#e0a100" } });
      }
    }
    const qa = cur.info.qa || [], hx = k => tsStr(t0 + (k - 1) * 36e5);    // hour index -> start of that hour
    qa.forEach(q => {                                      // reviewed months: light green band; a month the sensor failed is labelled
      L.shapes.push({ type: "rect", xref: "x", yref: "paper", x0: hx(q.k0), x1: hx(q.k1), y0: 0, y1: 1, layer: "below", fillcolor: "rgba(80,200,120,0.10)", line: { width: 0 } });
      if (q.dec === "invalid") L.annotations.push({ xref: "x", x: hx((q.k0 + q.k1) / 2), yref: "paper", y: 0.8, showarrow: false,
        text: "Failed<br>review", font: { size: 11, color: "#5fd08a" } });
    });
    qa.reduce((g, q) => (g.length && g[g.length - 1].k1 === q.k0 ? g[g.length - 1].k1 = q.k1 : g.push({ k0: q.k0, k1: q.k1 }), g), [])
      .forEach(g => L.annotations.push({ xref: "x", x: hx((g.k0 + g.k1) / 2), yref: "paper", y: 1, yanchor: "top", showarrow: false,
        text: "Reviewed", font: { size: 11, color: "#5fd08a" } }));
    const lim = cur.avg === "24" ? [PM_24H, "24-hour AAAQO"] : [PM_1H, "1-hour AAAQG"];
    const ymax = Math.max(0, ...traces.flatMap(t => t.y.filter(v => v != null)));
    if (ymax >= lim[0] * 0.4) {
      L.shapes.push({ type: "line", xref: "paper", x0: 0, x1: 1, y0: lim[0], y1: lim[0], line: { color: "#ff6b6b", width: 1.5, dash: "dash" } });
      L.annotations.push({ xref: "paper", x: 0.005, xanchor: "left", y: lim[0], yanchor: "bottom", showarrow: false, text: `Alberta ${lim[1]}: ${lim[0]} µg/m³`, font: { color: "#ff6b6b", size: 11 } });
    }
    const end = t0 + (a.length - 1) * 36e5;
    L.xaxis.range = cur.avg === "24" ? ["2026-01-01", tsStr(end)] : [tsStr(end - 30 * 864e5), tsStr(end)];
    L.xaxis.rangeselector = { x: 1, xanchor: "right", y: 1.02, yanchor: "bottom", bgcolor: "#151b23", activecolor: "#5aa9ff", font: { color: "#e8edf3" },
      buttons: [{ count: 7, label: "1 week", step: "day", stepmode: "backward" }, { count: 1, label: "1 month", step: "month", stepmode: "backward" },
        { count: 3, label: "3 months", step: "month", stepmode: "backward" }, { step: "all", label: "All" }] };
    L.legend.y = -0.12; L.legend.yanchor = "top"; L.margin.b = 52;
    const el = $("pa-chart");
    Plotly.purge(el); el.innerHTML = "";          // a fresh plot each time (react after innerHTML = "" drew nothing)
    Plotly.newPlot(el, traces, L, { responsive: true, displaylogo: false, modeBarButtonsToRemove: ["lasso2d", "select2d"] });

    // ---- numbers ----
    const have = a.map((v, k) => [v, k]).filter(x => x[0] != null);
    const first = have.length ? have[0][1] : 0;
    const span = a.length - first;
    const top = have.reduce((m, x) => x[0] > m[0] ? x : m, [-1, 0]);
    const dd = D.map((v, k) => [v, k]).filter(x => x[0] != null);
    const topD = dd.reduce((m, x) => x[0] > m[0] ? x : m, [-1, 0]);
    const over = dd.filter(x => x[0] > PM_24H).length;
    const months = MON.map((_, m) => {
      const k0 = Math.round((Date.UTC(2026, m, 1) - t0) / 36e5) + 1, k1 = Math.round((Date.UTC(2026, m + 1, 1) - t0) / 36e5) + 1;
      const s = a.slice(Math.max(0, k0), Math.max(0, k1)).filter(v => v != null);
      return s.length >= 24 * 7 ? s.reduce((p, q) => p + q, 0) / s.length : null;
    });
    const mMax = Math.max(...months.filter(v => v != null), 0.1), mPk = months.indexOf(Math.max(...months.filter(v => v != null)));
    const near = cur.info.near || [];
    const st = near.find(n => n.name === cur.st) || near[0];
    let html = `
      <div class="c"><div class="k">2026 average</div><div class="big">${f1(mean(a))} <small>µg/m³</small></div>
        <div class="t">${have.length.toLocaleString()} hours with readings (${Math.round(100 * have.length / Math.max(1, span))}%${first > 0 ? ` since ${day(t0 + first * 36e5)}` : ""})</div></div>
      <div class="c"><div class="k">Highest hour</div><div class="big">${f1(top[0])} <small>µg/m³</small></div>
        <div class="t">${have.length ? when(t0 + top[1] * 36e5) : "–"}${top[0] > PM_1H ? ` · above the 1-hour AAAQG (${PM_1H})` : ""}</div></div>
      <div class="c"><div class="k">Highest day</div><div class="big">${f1(topD[0])} <small>µg/m³</small></div>
        <div class="t">${dd.length ? day(Date.UTC(2026, 0, 1) + topD[1] * 864e5) : "–"} · 24-hour average</div></div>
      <div class="c"><div class="k">Days above ${PM_24H}</div><div class="big">${over}</div>
        <div class="t">24-hour AAAQO (${PM_24H} µg/m³) · ${dd.length} full days</div></div>
      <div class="c w"><div class="k">Monthly average</div>
        <div id="pa-season">${months.map((v, m) => `<i class="${m === mPk ? "pk" : ""}" style="height:${v == null ? 0 : Math.max(4, 100 * v / mMax)}%" title="${MON[m]}: ${v == null ? "not enough readings" : f1(v) + " µg/m³"}"></i>`).join("")}</div>
        <div class="mo">${MON.map(m => `<span>${m[0]}</span>`).join("")}</div></div>`;
    if (st) {
      html += `<div class="c w"><button id="pa-cmp" type="button" class="${cur.cmp ? "on" : ""}">${cur.cmp ? "Hide the station" : "Compare with the closest station"}
          <small>${esc(nice(st.name))}${st.closed ? " (closed)" : ""} · ${st.km} km · PM2.5</small></button>
        ${near.length > 1 ? `<select id="pa-cmpsel" aria-label="Station to compare">${near.map(n => `<option value="${esc(n.name)}"${n.name === st.name ? " selected" : ""}>${esc(nice(n.name))} (${n.km} km${n.closed ? ", closed" : ""})</option>`).join("")}</select>` : ""}
        <div id="pa-cmpres" class="t">${sa ? cmpText(a, sa, S) : ""}</div></div>`;
    }
    html += `<div class="c w t" style="color:#9aa4b2">Times are the end of the hour, ${esc(CFG.clock || "Alberta standard time (MST)")}, the clock of the ${esc(CFG.record || "station")} record. A day needs 18 or more hours of readings.
      PurpleAir readings are corrected for humidity the same way as the map's dots (Environment Canada's correction)${qaFoot(cur.info.qa)}${cur.info.removed ? ` ${cur.info.removed} other hour${cur.info.removed > 1 ? "s" : ""} removed by hand (sensor fault).` : ""}</div>`;
    $("pa-side").innerHTML = html;
    const b = $("pa-cmp");
    if (b) b.onclick = () => cur.cmp ? (cur.cmp = null, draw()) : compare(st.name);
    const sel = $("pa-cmpsel");
    if (sel) sel.onchange = () => { cur.st = sel.value; cur.cmp ? compare(sel.value) : draw(); };
  }

  function qaFoot(qa) {
    if (!qa || !qa.length) return " and are not validated.";
    const bad = qa.filter(q => q.dec === "invalid").map(q => MON[+q.month.slice(5) - 1]);
    const ch = ["A", "B"].map(c => qa.filter(q => q.dec === c)).filter(x => x.length).map(x => `only channel ${x[0].dec} used (${qaText(x)})`);
    const ed = qa.reduce((p, q) => p + (q.edits || 0), 0);
    return `. <b style="color:#5fd08a">Green band (${qaText(qa)}):</b> hours checked in our monthly PurpleAir review` +
      (bad.length ? `; the sensor failed the review for ${bad.join(", ")}, so those hours are left out` : "") +
      (ch.length ? `; ${ch.join(", ")}` : "") + (ed ? `; ${ed} hour${ed > 1 ? "s" : ""} removed or fixed by hand` : "") +
      ". Other months are live sensor data with the map's automatic checks, not validated.";
  }

  function alignStation(S, n) {
    // both axes start at 2026-01-01 01:00 MST, hour ending; shift if a file ever starts elsewhere
    const off = Math.round((Date.parse(S.h0 + ":00Z") - Date.parse(cur.pa.h0 + ":00Z")) / 36e5);
    const src = (S.h && S.h.PM25) || [], out = new Array(n).fill(null);
    for (let k = 0; k < n; k++) { const j = k - off; if (j >= 0 && j < src.length && src[j] != null) out[k] = Math.max(0, src[j]); }
    return out;
  }

  async function compare(name) {
    cur.st = name;
    $("pa-cmpres") && ($("pa-cmpres").textContent = "Loading the station…");
    try {
      const r = await CFG.series(name);
      if (!cur) return;
      cur.cmp = { name, sd: r.sd };
    } catch (e) {
      $("pa-cmpres") && ($("pa-cmpres").textContent = "Couldn't load the station's 2026 record. Try again in a minute.");
      return;
    }
    draw();
  }

  function cmpText(a, s, S) {
    const hrs = cur.avg === "24";
    const x = hrs ? daily(a) : a, y = hrs ? daily(s) : s;
    const pairs = x.map((v, k) => [v, y[k]]).filter(p => p[0] != null && p[1] != null);
    if (pairs.length < 10) return "Too few hours when both were reading to compare.";
    const mx = mean(pairs.map(p => p[0])), my = mean(pairs.map(p => p[1]));
    let sxy = 0, sxx = 0, syy = 0;
    pairs.forEach(([u, v]) => { sxy += (u - mx) * (v - my); sxx += (u - mx) ** 2; syy += (v - my) ** 2; });
    const r = sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
    const within = pairs.filter(([u, v]) => Math.abs(u - v) <= 2).length;
    const pct = my > 0 ? Math.round(100 * (mx - my) / my) : null;
    const how = pct == null ? "" : Math.abs(pct) < 10 ? "about the same as" : pct > 0 ? `${pct}% higher than` : `${-pct}% lower than`;
    const unit = hrs ? "days" : "hours";
    const live = S.liveFrom ? ` The station is validated to ${day(S.liveFrom - 1)}, then live (not yet validated).` : (S.note || CFG.stationNote) ? ` ${esc(S.note || CFG.stationNote)}` : "";   // S.note: per-station source (SK files)
    return `Over <b>${pairs.length.toLocaleString()}</b> ${unit} when both were reading, the sensor read <b>${how}</b> ${esc(nice(cur.cmp.name))}.
      <table><tr><th></th><th>Sensor</th><th>Station</th></tr>
      <tr><td>Average</td><td>${f1(mx)}</td><td>${f1(my)}</td></tr>
      <tr><td>Highest ${hrs ? "day" : "hour"}</td><td>${f1(Math.max(...pairs.map(p => p[0])))}</td><td>${f1(Math.max(...pairs.map(p => p[1])))}</td></tr></table>
      <div style="margin-top:6px">How closely they move together (r): <b>${r == null ? "–" : r.toFixed(2)}</b> · within 2 µg/m³: <b>${Math.round(100 * within / pairs.length)}%</b> of ${unit}.${live}
      Switch between 1 hour and 24 hours above to compare either way.</div>`;
  }

  // A PurpleAir popup opening is the click (js/purpleair.js popups say "Sensor index: N"): for a sensor inside the zone, swap it for the drawer.
  (function hook() {
    if (!window.map || !window.map.on) return setTimeout(hook, 400);
    window.map.on("popupopen", e => {
      const el = e.popup.getElement() && e.popup.getElement().querySelector(".leaflet-popup-content");
      if (!el) return;
      if (!/^\s*PurpleAir/.test(el.textContent)) {             // a station or other popup: put the drawer away
        if (document.body.classList.contains("pa-open")) close();
        return;
      }
      const m = el.textContent.match(/Sensor index:\s*(\d+)/);
      if (!m) return;
      idxP.then(() => {
        if (!index || !index.sensors[m[1]]) {                     // outside the zone: keep the popup, put the drawer away
          if (document.body.classList.contains("pa-open")) close();
          return;
        }
        // "all you have now at the top": the popup's own lines, as chips
        // read the text, not the HTML: the SK map's popup bolds the eAQHI and says "PM₂.₅:" (AB: "PM2.5 (corr):")
        const txt = el.textContent;
        const aq = (txt.match(/eAQHI:\s*(10\+|\d+)/) || [])[1];
        const pm = (txt.match(/PM(?:₂\.₅|2\.5)(?: \(corr\))?:\s*([0-9.]+)/) || [])[1];
        const note = ((el.querySelector("small") || {}).innerHTML || "").trim();
        const n = aq === "10+" ? 11 : Number(aq);
        const col = window.getAQHIColor && isFinite(n) ? window.getAQHIColor(n) : "#ccc";
        const ink = [1, 4, 5, 6, 7].includes(n) || !isFinite(n) ? "#111" : "#fff";
        const now = `<span class="chip aq" style="background:${col};color:${ink}">eAQHI now <b style="color:${ink}">${aq || "–"}</b></span>` +
          `<span class="chip">PM2.5 now <b>${pm || "–"}</b> µg/m³</span>` +
          (note ? `<span class="chip">${note}</span>` : "");
        open(m[1], now);
      });
    });
  })();
  window.paOpen = open;     // for testing
})();
