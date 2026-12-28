// =======================
// plan_day.js
// =======================
// "Plan your day" box in the left panel, for the spot that was clicked (or searched). Members' ACA.html and
// WCAS.html only - not loaded by the public maps. Kevin 2026-12-28: "I really really like the concept of today -
// best time to be outside as well as fair time to burn ... can this be added to our member portal maps?"
// Same two lines and the same rules as the Spruce Grove / Pembina town pages (drafts/spruce_grove/index.html,
// "Plan your day", 2026-12-27), but worked out in the browser for any spot:
//
//   AQHI, hourly   Environment Canada aqhi-forecasts-realtime for the nearest forecast towns (up to 3, within
//                  150 km), blended by 1/distance², then shifted toward the AQHI the panel shows "now" for the
//                  nearest Alberta community (only if it is within 50 km), fading out over 6 h - as the town pages.
//   Inversion      Open-Meteo GEM: warm lid = temperature at the pressure level nearest ~300 m above the ground
//                  (at least ~130 m up: 900 hPa at Edmonton / Spruce Grove, 850 hPa at Edson / Hinton / Grande
//                  Cache, where 900 hPa is underground) minus 2 m temperature; wind; feels-like.
//   Ceiling        the map's own "Air ceiling" files (HRDPS mixing height + 10 m wind, js/ceiling.js data) for
//                  hours within 1.5 h of one of its steps, so the line agrees with the haze on the map; past
//                  them, Open-Meteo GFS boundary-layer height (as the town pages).
//   potential      high = lid >= 2 °C and (wind < 10 km/h or ceiling < 200 m); moderate = any lid or ceiling
//                  < 300 m; low otherwise.
// Best time: 8 am - 9 pm, lowest score = AQHI + potential (0 / 1 / 2.5) + 0.5 if ceiling < 100 m + 1 (2) if
// feels like <= -20 (-30) + 0.5 if precipitation chance >= 60 %. Burning: next 18 h, poor if AQHI 7+, high
// potential, ceiling < 100 m, or near-calm (< 5 km/h) with moderate potential; fair = moderate; good = low.
// Open-Meteo is called from the visitor's browser (free endpoint, no key - see project notes).

(function () {
  const TZ = "Etc/GMT+6";             // Alberta: UTC-6 all year, labelled MDT
  const CEIL = "https://zcunoncbyitfsilrhymv.supabase.co/storage/v1/object/public/winds/ceiling/index.json";
  const ECCC = "https://api.weather.gc.ca/collections/aqhi-forecasts-realtime/items";
  // Alberta towns with an hourly Environment Canada AQHI forecast (listed from the API 2026-12-28)
  const FC_TOWNS = [
    ["IAQFR", "Airdrie", 51.2922, -114.0142], ["IAIDN", "Brooks", 50.5672, -111.895], ["IAKID", "Calgary", 51.0458, -114.0575],
    ["IAEFD", "Cold Lake", 54.45, -110.1667], ["IABOA", "Drayton Valley", 53.2242, -114.9808], ["IACMP", "Edmonton", 53.5344, -113.4903],
    ["IACMW", "Edson", 53.5836, -116.4328], ["IAFEW", "Fort Chipewyan", 58.7144, -111.1583], ["IAFFF", "Fort McKay", 57.1811, -111.5997],
    ["IAFFI", "Fort McMurray", 56.7264, -111.3803], ["IAFFM", "Fort Saskatchewan", 53.7111, -113.2178], ["IAFYX", "Genesee", 53.3458, -114.37],
    ["IAHMM", "Grande Prairie", 55.1708, -118.7961], ["IAJWU", "Hinton", 53.4111, -117.5628], ["IACGW", "Lamont County", 53.7592, -112.7844],
    ["IADGP", "Lethbridge", 49.6936, -112.8419], ["IAIUC", "Medicine Hat", 50.0409, -110.6767], ["IAEJS", "Red Deer", 52.2686, -113.8103],
    ["IAGHN", "St. Albert", 53.6369, -113.6203], ["IACIQ", "Strathcona County", 53.5522, -113.1439], ["IAASX", "Sturgeon County", 53.8297, -113.3283],
    ["IANHQ", "Wood Buffalo - south", 55.6311, -111.0789]
  ].map(([id, name, lat, lon]) => ({ id, name, lat, lon }));
  const NUDGE_H = 6, FC_MAX_KM = 150, NOW_MAX_KM = 50;

  const km = (a, b, c, d) => {
    const R = 6371, r = x => x * Math.PI / 180;
    const s = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(s));
  };
  const kOf = iso => Math.floor(Date.parse(iso) / 3600e3);
  const fresh = (p, ms) => p && Date.now() - p.at < ms;

  // ---------- Environment Canada hourly AQHI (cached 30 min per town) ----------
  const fcCache = new Map();
  function townForecast(t) {
    const c = fcCache.get(t.id);
    if (fresh(c, 30 * 60e3)) return c.p;
    const url = `${ECCC}?f=json&location_id=${t.id}&limit=200&sortby=-publication_datetime`;
    const p = fetch(url).then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }).then(j => {
      const fs = (j.features || []).map(f => f.properties).filter(p => p.forecast_datetime && p.aqhi !== null && p.aqhi !== undefined);
      if (!fs.length) return null;
      const pub = fs.reduce((m, p) => p.publication_datetime > m ? p.publication_datetime : m, "");
      const fc = new Map();
      fs.filter(p => p.publication_datetime === pub).forEach(p => fc.set(kOf(p.forecast_datetime), Number(p.aqhi)));
      return { issued: pub, fc };
    }).catch(e => { fcCache.delete(t.id); console.warn("plan_day: ECCC forecast failed for", t.name, e); return null; });
    fcCache.set(t.id, { at: Date.now(), p });
    return p;
  }
  async function aqhiForecast(lat, lon) {
    const near = FC_TOWNS.map(t => ({ ...t, d: Math.max(1, km(lat, lon, t.lat, t.lon)) }))
      .filter(t => t.d <= FC_MAX_KM).sort((a, b) => a.d - b.d).slice(0, 3);
    if (!near.length) return null;
    const got = (await Promise.all(near.map(townForecast))).map((f, i) => f && { ...near[i], fc: f.fc }).filter(Boolean);
    if (!got.length) return null;
    const keys = [...new Set(got.flatMap(t => [...t.fc.keys()]))].sort((a, b) => a - b);
    const blend = new Map();
    keys.forEach(k => {
      let s = 0, w = 0;
      got.forEach(t => { if (t.fc.has(k)) { const q = 1 / t.d ** 2; s += t.fc.get(k) * q; w += q; } });
      if (w) blend.set(k, s / w);
    });
    // shift toward the "now" the panel shows, if that community is close enough to stand for this spot
    let shift = 0, nowName = null;
    try {
      const m = await window.nearestABCommunity?.(lat, lon, "Aqhi", NOW_MAX_KM);
      const v = m ? window.abNum(m.Aqhi) : null, k0 = Math.floor(Date.now() / 3600e3);
      if (v !== null && blend.size) {
        const kNear = [...blend.keys()].reduce((a, b) => Math.abs(b - k0) < Math.abs(a - k0) ? b : a);
        shift = v - blend.get(kNear); nowName = m.CommunityName;
      }
    } catch (e) { /* no nudge */ }
    const k0 = Math.floor(Date.now() / 3600e3), out = new Map();
    blend.forEach((v, k) => { if (k >= k0) out.set(k, Math.max(1, Math.round(v + shift * Math.max(0, 1 - (k - k0) / NUDGE_H)))); });
    return { hours: out, towns: got.map(t => ({ name: t.name, km: Math.round(t.d) })), nowName };
  }

  // ---------- the map's own ceiling files (loaded once per model run, reused for every click) ----------
  let ceilP = null;
  function ceilingSteps() {
    if (fresh(ceilP, 20 * 60e3)) return ceilP.p;
    const p = fetch(CEIL + "?v=" + Math.floor(Date.now() / 60e3), { cache: "no-store" })
      .then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(ix => {
        const base = CEIL.replace(/index\.json$/, "").replace(/ceiling\/$/, "");
        return Promise.all(ix.entries.map(e => fetch(base + e.path).then(r => r.ok ? r.json() : null).catch(() => null)
          .then(d => d && { k: kOf(e.t), d })));
      })
      .then(a => a.filter(Boolean))
      .catch(e => { console.warn("plan_day: ceiling files failed", e); ceilP = null; return []; });
    ceilP = { at: Date.now(), p };
    return p;
  }
  function sample(d, key, lat, lon) {   // same bilinear reader as js/ceiling.js
    const g = d.grid, x = (lon - g.lo1) / g.dx, y = (g.la1 - lat) / g.dy;
    if (x < 0 || y < 0 || x > g.nx - 1 || y > g.ny - 1) return null;
    const i = Math.min(Math.floor(x), g.nx - 2), j = Math.min(Math.floor(y), g.ny - 2), fx = x - i, fy = y - j;
    const a = d[key], v = [a[j * g.nx + i], a[j * g.nx + i + 1], a[(j + 1) * g.nx + i], a[(j + 1) * g.nx + i + 1]];
    const w = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
    let s = 0, ws = 0;
    v.forEach((q, n) => { if (q !== null && q !== undefined) { s += q * w[n]; ws += w[n]; } });
    return ws > 0.3 ? s / ws : null;
  }

  // ---------- Open-Meteo: GEM lid / wind / feels-like, GFS boundary-layer height ----------
  const LEVELS = [925, 900, 850, 800, 700];
  async function weather(lat, lon) {
    const base = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&timezone=GMT&forecast_days=3`;
    const [gem, gfs] = await Promise.all([
      fetch(base + "&models=gem_seamless&hourly=temperature_2m," + LEVELS.map(l => `temperature_${l}hPa`).join(",") +
        ",apparent_temperature,wind_speed_10m,precipitation_probability").then(r => r.ok ? r.json() : null).catch(() => null),
      fetch(base + "&models=gfs_seamless&hourly=boundary_layer_height,precipitation_probability")
        .then(r => r.ok ? r.json() : null).catch(() => null)
    ]);
    if (!gem || !gem.hourly) return null;
    const z = Number(gem.elevation) || 700, pSfc = 1013.25 * (1 - 2.25577e-5 * z) ** 5.25588;
    // the level nearest ~300 m (35 hPa) above the ground, but at least ~130 m (15 hPa) up: 900 hPa at Edmonton /
    // Spruce Grove / Whitecourt / Fox Creek, 850 hPa at Edson / Hinton / Grande Cache (900 hPa is underground there)
    const lev = LEVELS.filter(l => pSfc - l >= 15).sort((a, b) => Math.abs(pSfc - a - 35) - Math.abs(pSfc - b - 35))[0] || 700;
    const H = gem.hourly, G = gfs && gfs.hourly, gi = new Map((G ? G.time : []).map((t, i) => [t, i]));
    const out = new Map();
    H.time.forEach((t, i) => {
      const T = H.temperature_2m[i], T9 = H[`temperature_${lev}hPa`][i], j = gi.get(t);
      const pop = H.precipitation_probability?.[i] ?? (j !== undefined ? G.precipitation_probability?.[j] : null);
      out.set(kOf(t + "Z"), {
        lid: T !== null && T9 !== null ? T9 - T : null, wind: H.wind_speed_10m[i], feels: H.apparent_temperature[i], pop,
        mix: j !== undefined ? G.boundary_layer_height[j] : null
      });
    });
    return { hours: out, level: lev, elev: Math.round(z) };
  }

  // ---------- the two lines (ported from the town pages) ----------
  const hr = k => +new Intl.DateTimeFormat("en-CA", { hour: "numeric", hourCycle: "h23", timeZone: TZ }).format(new Date(k * 3600e3));
  const day = k => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: TZ }).format(new Date(k * 3600e3));
  const clock = k => { const h = hr(k); return h === 0 ? "midnight" : h === 12 ? "noon" : (h % 12) + (h < 12 ? " am" : " pm"); };
  const span = (a, b) => { const x = clock(a), y = clock(b); return x.slice(-2) === y.slice(-2) && /\d/.test(x) && /\d/.test(y) ? x.slice(0, -3) + "–" + y : x + "–" + y; };
  const tag = (txt, c) => `<b class="pd-tag" style="background:${c}">${txt}</b>`;
  const GRN = "#69db7c", YEL = "#ffd43b", ORA = "#ff922b";
  const smoky = h => h.aqhi != null && h.aqhi >= 7;
  const POT = { low: 0, moderate: 1, high: 2.5 };

  function lines(all) {
    const nowK = Math.floor(Date.now() / 3600e3), today = day(nowK);
    const score = h => (h.aqhi ?? 3) + (POT[h.pot] ?? 1) + (h.mix != null && h.mix < 100 ? 0.5 : 0) +
      (h.feels != null ? (h.feels <= -30 ? 2 : h.feels <= -20 ? 1 : 0) : 0) + (h.pop != null && h.pop >= 60 ? 0.5 : 0);
    const awake = all.filter(h => hr(h.k) >= 8 && hr(h.k) <= 20);
    const todays = awake.filter(h => day(h.k) === today), tomorrows = awake.filter(h => day(h.k) === day(nowK + 24));
    function bestOf(pick, when) {
      const s = pick.map(score), lo = Math.min(...s), i0 = s.indexOf(lo);
      let a = i0, b = i0;
      while (a > 0 && s[a - 1] <= lo + 0.5 && pick[a - 1].k === pick[a].k - 1 && b - a < 5) a--;
      while (b < pick.length - 1 && s[b + 1] <= lo + 0.5 && pick[b + 1].k === pick[b].k + 1 && b - a < 5) b++;
      const win = pick.slice(a, b + 1), maxA = Math.max(...win.map(h => h.aqhi ?? 0)), minFeels = Math.min(...win.map(h => h.feels ?? 99));
      const lastK = pick[pick.length - 1].k, upto = hr(lastK) < 20 ? ` before ${clock(lastK + 1)}` : "";
      const clean = !upto && pick.every(h => h.pot === "low" && (h.aqhi ?? 3) <= 3 && (h.feels ?? 0) > -20);
      const bad = win.every(h => h.pot === "high" || smoky(h));
      const before = pick.filter(h => h.k < win[0].k), after = pick.filter(h => h.k > win[win.length - 1].k);
      const why = before.some(h => h.pot !== "low") && win.every(h => h.pot === "low") ? ", after the ceiling lifts"
        : after.some(h => h.pot === "high") ? ", before the ceiling drops again" : "";
      const cold = minFeels <= -20 && minFeels < 99 ? ` It will still feel like ${Math.round(minFeels)}°.` : "";
      if (clean) return { bad: false, html: `<div>${tag("GOOD", GRN)}<span>Air mixes well all ${when === "today" ? "day" : "day tomorrow"} – any time is good to be outside or air out the house.</span></div>` };
      if (bad) return { bad: true, html: `<div>${tag("POOR", ORA)}<span><b>No good window ${when}${upto}</b>: the air stays ${smoky(win[0]) ? "smoky" : "trapped near the ground"}. Keep outings short and windows closed.${cold}</span></div>` };
      return { bad: false, html: `<div>${tag(when === "today" ? "TODAY" : "TOMORROW", win.every(h => h.pot === "low") ? GRN : YEL)}<span><b>Best time ${when}</b> to be outside or air out the house: <b>${span(win[0].k, win[win.length - 1].k + 1)}</b>${why}` +
        `${maxA ? ` (AQHI about ${maxA > 10 ? "10+" : maxA})` : ""}.${cold}</span></div>` };
    }
    let best;
    const T1 = todays.length >= 2 ? bestOf(todays, "today") : null;
    const T2 = tomorrows.length >= 2 ? bestOf(tomorrows, "tomorrow") : null;
    if (T1 && (!T1.bad || !T2 || T2.bad)) best = T1.html;
    else if (T2) best = T2.html;
    else best = `<div>${tag("–", "#ced4da")}<span>No forecast for the daytime hours yet.</span></div>`;

    const nxt = all.filter(h => h.k < nowK + 18);
    const state = h => smoky(h) || h.pot === "high" || (h.mix != null && h.mix < 100) || (h.wind != null && h.wind < 5 && h.pot === "moderate") ? "poor"
      : h.pot === "moderate" ? "fair" : "good";
    const st = nxt.map(state), s0 = st[0];
    const change = from => { const i = st.findIndex((x, j) => j > 0 && (from === "poor" ? x !== "poor" : x === "poor")); return i > 0 ? nxt[i].k : null; };
    const whenK = k => "about " + clock(k) + (day(k) === today ? "" : " tomorrow");
    let burn;
    if (s0 === "poor") {
      const k = change("poor"), endK = nxt[nxt.length - 1].k + 1;
      burn = `<div>${tag("POOR", ORA)}<span><b>Poor time to burn</b>: smoke from wood stoves, fire pits and brush piles will stay near the ground ` +
        (k ? `until ${whenK(k)}.` : `until at least ${clock(endK)}${day(endK) === today ? "" : " tomorrow"}.`) + (smoky(nxt[0]) ? " The air is already smoky." : "") + `</span></div>`;
    } else {
      const k = change(s0), lab = s0 === "good" ? "Good" : "Fair";
      burn = `<div>${tag(lab.toUpperCase(), s0 === "good" ? GRN : YEL)}<span><b>${lab} time to burn</b>${k ? ` until ${whenK(k)}` : ""}: ${s0 === "good" ? "smoke will mix up and away" : "some smoke will hang low"}.` +
        (k ? ` After that it turns <b>poor</b> – smoke will stay near the ground.` : "") + `</span></div>`;
    }
    return best + burn;
  }

  // ---------- panel box ----------
  const css = document.createElement("style");
  css.textContent = `
    #plan-day{margin-top:10px;padding-top:8px;border-top:1px solid #ccc}
    #plan-day .pd-h{font-weight:700;margin-bottom:6px}
    #plan-day .pd-rows{display:grid;gap:6px}
    #plan-day .pd-rows > div{display:flex;gap:8px;align-items:flex-start;line-height:1.35}
    #plan-day b.pd-tag{flex:0 0 auto;min-width:62px;text-align:center;border-radius:4px;padding:2px 4px;font-size:11px;color:#111}
    #plan-day .pd-more{margin-top:6px;color:#555}
    #plan-day .pd-more summary{cursor:pointer;color:#0b5ed7}
    #plan-day .pd-more p{margin:4px 0 0}`;
  document.head.appendChild(css);

  function box() {
    const c = document.getElementById("aqhi-content");
    if (!c) return null;
    let el = document.getElementById("plan-day");
    if (!el) {
      el = document.createElement("div");
      el.id = "plan-day";
      const w = document.getElementById("panel-weather");
      if (w && w.parentNode === c) c.insertBefore(el, w); else c.appendChild(el);
    }
    return el;
  }
  const head = `<div class="pd-h">Plan your day at this spot</div>`;

  let seq = 0;
  async function planFor(lat, lon) {
    const my = ++seq;
    const el0 = box();
    if (el0) el0.innerHTML = head + `<div style="color:#666;font-style:italic;">Working it out...</div>`;
    const [fc, wx, steps] = await Promise.all([
      aqhiForecast(lat, lon).catch(() => null), weather(lat, lon).catch(() => null), ceilingSteps()
    ]);
    if (my !== seq) return;                 // a newer click took over
    const el = box();
    if (!el) return;
    if (!wx) { el.innerHTML = head + `<div style="color:#666;">Not available right now (the weather forecast is not answering).</div>`; return; }
    const nowK = Math.floor(Date.now() / 3600e3), all = [];
    let hrdps = 0;
    for (let k = nowK; k < nowK + 48; k++) {
      const w = wx.hours.get(k);
      if (!w) continue;
      const h = { k, aqhi: fc ? fc.hours.get(k) ?? null : null, feels: w.feels, pop: w.pop, wind: w.wind, mix: w.mix };
      const s = steps.reduce((b, x) => (Math.abs(x.k - k) <= 1.5 && (!b || Math.abs(x.k - k) < Math.abs(b.k - k))) ? x : b, null);
      if (s) {
        const pbl = sample(s.d, "pbl", lat, lon), ws = sample(s.d, "ws", lat, lon);
        if (pbl !== null) { h.mix = pbl; hrdps++; }
        if (ws !== null) h.wind = ws;
      }
      const lid = w.lid;
      h.pot = lid === null ? null
        : lid >= 2 && ((h.wind ?? 99) < 10 || (h.mix ?? 9999) < 200) ? "high"
        : lid > 0 || (h.mix != null && h.mix < 300) ? "moderate" : "low";
      if (h.pot) all.push(h);
    }
    if (!all.length) { el.innerHTML = head + `<div style="color:#666;">Not available right now (no inversion forecast).</div>`; return; }
    const far = fc && fc.towns.length && fc.towns[0].km > 60;
    const src = fc
      ? `the hourly AQHI forecast from Environment Canada for ${fc.towns.map(t => `${t.name} (${t.km} km)`).join(", ")}, blended by distance` +
        (fc.nowName ? ` and matched at first to the AQHI now at ${fc.nowName}` : "") + "."
      : "no AQHI forecast (no Environment Canada forecast town within 150 km), so only the ceiling and weather.";
    el.innerHTML = head + `<div class="pd-rows">${lines(all)}</div>` +
      (far ? `<div class="pd-more">The nearest AQHI forecast town is ${fc.towns[0].km} km away, so treat the AQHI part as a rough guide.</div>` : "") +
      `<details class="pd-more"><summary>How this is worked out</summary>
        <p>From ${src}</p>
        <p>${hrdps ? "The ceiling and wind come from the map's air ceiling layer (HRDPS model) for the hours it covers, then the GFS model." : "The ceiling comes from the GFS model."}
        The warm lid is how much warmer the air is about ${Math.round((1013.25 * (1 - 2.25577e-5 * wx.elev) ** 5.25588 - wx.level) * 8.5 / 10) * 10} m up (${wx.level} hPa) than at the ground (Environment Canada's GEM model, via Open-Meteo), plus feels-like and the chance of rain or snow.</p>
        <p>"Best time" looks at 8 am to 9 pm. Burning looks at the next 18 hours: poor when the lid is strong, the ceiling is under 100 m, the wind is near calm, or the AQHI is 7+. Always check local fire bans and burning permits.</p>
      </details>`;
  }

  // Run after the panel is redrawn for a click or an address search (js/aqhi.js draws #aqhi-content there).
  const orig = window.updateAQHIFromClick;
  if (typeof orig === "function") {
    window.updateAQHIFromClick = async function (lat, lng) {
      const r = await orig.apply(this, arguments);
      planFor(Number(lat), Number(lng)).catch(e => console.warn("plan_day:", e));
      return r;
    };
  } else {
    console.warn("plan_day: updateAQHIFromClick not found");
  }
  window.planDayFor = planFor;     // for testing
})();
