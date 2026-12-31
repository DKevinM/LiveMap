// =======================
// ceiling.js
// =======================
// "Low ceiling" layer for the members' ACA.html and WCAS.html (2026-12-24). Not loaded by the public maps.
// Kevin: "work at adding the low ceiling" - after the WCAS PurpleAir 10+ readings of 2026-12-23 turned out
// to be wood smoke held under a 3-6 m ceiling with calm wind.
//
// What it shows: a grey-brown haze over places where the air near the ground cannot mix upward, darker =
// lower ceiling (HRDPS model mixing height: under 100 m "trapped", 100-200 m "low", 200-500 m "fair", clear
// above). Hover (or tap) for the ceiling height, how much warmer the air is 120 m up, and the wind.
// The legend has the latest Stony Plain weather balloon (twice a day) next to the model at Stony Plain.
//
// Data: AB_winds/py/ceiling_slim.py writes ceiling/index.json + one ~7 km file per model hour + sounding.json
// to the Supabase "winds" bucket (same as js/wind_anim.js). Reader convention as every HRDPS reader here:
//   i = (lon - lo1) / dx ,  j = (la1 - lat) / dy
// Follows the wind animation's time bar when it is on (wind_anim.js sends "livemap:windtime"); else "now".
// Off by default: APP_CONFIG.ceilingOn === true switches it on at load.

(function () {
  const BASE = "https://zcunoncbyitfsilrhymv.supabase.co/storage/v1/object/public/winds/";
  const INDEX = "ceiling/index.json";
  const TZ = "Etc/GMT+6";               // Alberta: UTC-6 all year from 2026-11-01, labelled MDT
  const HAZE = [96, 84, 74];            // warm grey, reads as "haze" on the light and satellite base maps
  const STEP = 4;                       // screen pixels per sample

  // haze opacity from mixing height (m): smooth, so class edges don't look like hard boxes
  const KNOTS = [[0, 0.36], [100, 0.3], [200, 0.17], [500, 0.0]];   // toned down ~40% (Kevin 2026-12-31: "not as dark")   // trapped < 100 m (Kevin 2026-12-25, checked vs Stony Plain balloons)
  function alphaOf(h) {
    if (!(h >= 0)) return 0;
    for (let k = 1; k < KNOTS.length; k++) {
      if (h <= KNOTS[k][0]) {
        const [h0, a0] = KNOTS[k - 1], [h1, a1] = KNOTS[k];
        return a0 + (a1 - a0) * (h - h0) / (h1 - h0);
      }
    }
    return 0;
  }
  const fmt = t => new Date(t).toLocaleString("en-CA", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

  let index = null;
  const cache = new Map();
  async function loadIndex() {
    const r = await fetch(BASE + INDEX + "?v=" + Math.floor(Date.now() / 60e3), { cache: "no-store" });
    if (!r.ok) throw new Error("ceiling index HTTP " + r.status);
    index = await r.json();
    index.entries.forEach(e => (e.ms = Date.parse(e.t)));
    return index;
  }
  function loadStep(e) {
    if (!cache.has(e.path)) {
      cache.set(e.path, fetch(BASE + e.path).then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .catch(err => { cache.delete(e.path); throw err; }));
      if (cache.size > 12) cache.delete(cache.keys().next().value);
    }
    return cache.get(e.path);
  }
  async function loadSounding() {
    if (!index || !index.sounding) return null;
    const r = await fetch(BASE + index.sounding + "?v=" + Math.floor(Date.now() / 300e3));
    return r.ok ? r.json() : null;
  }

  // bilinear value of one field at lat/lon (null outside / missing)
  function sample(d, key, lat, lon) {
    const g = d.grid, x = (lon - g.lo1) / g.dx, y = (g.la1 - lat) / g.dy;
    if (x < 0 || y < 0 || x > g.nx - 1 || y > g.ny - 1) return null;
    const i = Math.min(Math.floor(x), g.nx - 2), j = Math.min(Math.floor(y), g.ny - 2), fx = x - i, fy = y - j;
    const a = d[key], v = [a[j * g.nx + i], a[j * g.nx + i + 1], a[(j + 1) * g.nx + i], a[(j + 1) * g.nx + i + 1]];
    const w = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy];
    let s = 0, ws = 0;
    v.forEach((q, k) => { if (q !== null) { s += q * w[k]; ws += w[k]; } });
    return ws > 0.3 ? s / ws : null;
  }
  // 1 inside the data box, fading to 0 over the last FADE_KM at its edges, so the haze
  // thins away instead of stopping at a straight line (Kevin 2026-12-30)
  // (box edges are in BC, NWT, SK and Washington, so Alberta keeps full strength)
  const FADE_KM = 150;
  const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  function edgeFade(d, lat, lon) {
    const g = d.grid, x = (lon - g.lo1) / g.dx, y = (g.la1 - lat) / g.dy;
    const kx = Math.min(x, g.nx - 1 - x) * g.dx * 111.32 * Math.cos(lat * Math.PI / 180);
    const ky = Math.min(y, g.ny - 1 - y) * g.dy * 111.32;
    return smooth(kx / FADE_KM) * smooth(ky / FADE_KM);   // product rounds the corners
  }
  function classOf(h) {
    const cl = (index && index.classes) || [];
    return cl.find(c => c.max === null || h < c.max) || cl[cl.length - 1];
  }

  // ---------- little balloon chart for the legend ----------
  function balloonSVG(s) {
    if (!s || !s.profile || s.profile.length < 3) return "";
    const W = 196, H = 118, L_ = 30, R = 8, T = 8, B = 22, top = 1200;
    const pts = s.profile.filter(p => p[0] <= top);
    const ts = pts.map(p => p[1]), lo = Math.floor(Math.min(...ts) - 1), hi = Math.ceil(Math.max(...ts) + 1);
    const X = t => L_ + (t - lo) / (hi - lo) * (W - L_ - R), Y = z => T + (1 - z / top) * (H - T - B);
    const line = pts.map((p, k) => (k ? "L" : "M") + X(p[1]).toFixed(1) + " " + Y(p[0]).toFixed(1)).join("");
    let g = "";
    [0, 400, 800, 1200].forEach(z => g += `<line x1="${L_}" x2="${W - R}" y1="${Y(z)}" y2="${Y(z)}" stroke="#eee"/><text x="${L_ - 3}" y="${Y(z) + 3}" text-anchor="end">${z}</text>`);
    const tk = []; for (let t = Math.ceil(lo / 5) * 5; t <= hi; t += 5) tk.push(t);
    tk.forEach(t => g += `<text x="${X(t)}" y="${H - B + 12}" text-anchor="middle">${t}°</text>`);
    let lid = "";
    if (s.strength >= 1 && s.top_z <= top) {
      lid = `<line x1="${L_}" x2="${W - R}" y1="${Y(s.top_z)}" y2="${Y(s.top_z)}" stroke="#b45309" stroke-dasharray="3 3"/>` +
        `<circle cx="${X(s.top_T)}" cy="${Y(s.top_z)}" r="3" fill="#b45309"/>`;
    }
    return `<svg width="${W}" height="${H}" style="font:9px sans-serif;fill:#666;display:block">${g}${lid}` +
      `<path d="${line}" fill="none" stroke="#c2410c" stroke-width="1.8"/>` +
      `<text x="${L_ + 2}" y="${T + 8}" style="fill:#999">m above ground</text></svg>`;
  }

  function balloonText(s) {
    if (!s) return `<small style="color:#666">No Stony Plain balloon in the last 36 h.</small>`;
    const ago = (Date.now() - Date.parse(s.t)) / 3600e3;
    let h = `<b>Stony Plain weather balloon</b><br><small>${fmt(s.t)} MDT${ago > 14 ? " (older balloon)" : ""}</small>`;
    h += balloonSVG(s);
    h += s.strength >= 1
      ? `Lid: <b>${s.strength.toFixed(1)} °C warmer</b> at ${s.top_z} m.<br>`
      : `No warm lid in the first 1.5 km.<br>`;
    if (s.mixing_height !== null && s.mixing_height !== undefined) h += `Balloon ceiling: about <b>${s.mixing_height} m</b>.<br>`;
    if (s.model) h += `<small style="color:#666">Model at Stony Plain, same hour: ceiling ${s.model.pbl} m, ` +
      `${s.model.lid >= 0 ? s.model.lid.toFixed(1) + " °C warmer" : Math.abs(s.model.lid).toFixed(1) + " °C cooler"} at 120 m.</small>`;
    return h;
  }

  // ---------- the layer ----------
  const CeilingLayer = L.Layer.extend({
    onAdd(m) {
      this._map = m;
      if (!m.getPane("ceilingPane")) m.createPane("ceilingPane").style.zIndex = 420;  // above AQHI grid (400), below winds (430)
      m.getPane("ceilingPane").style.pointerEvents = "none";
      this._canvas = L.DomUtil.create("canvas", "leaflet-zoom-hide");
      m.getPane("ceilingPane").appendChild(this._canvas);
      this._small = document.createElement("canvas");
      this._tip = L.tooltip({ sticky: true, direction: "bottom", offset: [0, 14], className: "ceiling-tip", opacity: 0.95 });
      this._legend = this._makeLegend(); this._legend.addTo(m);
      m.on("moveend zoomend resize", this._draw, this);
      m.on("mousemove", this._hover, this);
      m.on("mouseout", this._unhover, this);
      m.on("click", this._tap, this);
      this._onTime = e => { this._t = e.detail.following ? null : e.detail.t; this._pick(); };
      window.addEventListener("livemap:windtime", this._onTime);
      this._t = null;
      this._refresh();
      this._timers = [setInterval(() => this._refresh(), 10 * 60e3), setInterval(() => { if (!this._t) this._pick(); }, 5 * 60e3)];
    },
    onRemove(m) {
      m.off("moveend zoomend resize", this._draw, this);
      m.off("mousemove", this._hover, this);
      m.off("mouseout", this._unhover, this);
      m.off("click", this._tap, this);
      window.removeEventListener("livemap:windtime", this._onTime);
      this._timers.forEach(clearInterval);
      this._unhover();
      this._legend.remove();
      this._canvas.remove();
    },

    async _refresh() {
      try {
        await loadIndex();
        this._snd = await loadSounding().catch(() => null);
        this._legendBalloon.innerHTML = balloonText(this._snd);
        await this._pick();
      } catch (err) {
        console.warn("Low ceiling layer:", err);
        this._legendWhen.textContent = "Not available right now";
      }
    },

    async _pick() {
      if (!index || !index.entries.length) return;
      const t = this._t || Date.now(), es = index.entries;
      let best = es[0];
      es.forEach(e => { if (Math.abs(e.ms - t) < Math.abs(best.ms - t)) best = e; });
      const tooOld = Math.abs(best.ms - t) > 3 * 3600e3;
      this._data = await loadStep(best);
      this._entry = best;
      this._legendWhen.textContent = (tooOld ? "Nearest model time: " : "") + fmt(best.ms) + " MDT" +
        (best.ms > Date.now() + 1800e3 ? " (forecast)" : "");
      this._draw();
    },

    _draw() {
      const m = this._map, d = this._data;
      if (!m || !d) return;
      const size = m.getSize(), w = Math.ceil(size.x / STEP), h = Math.ceil(size.y / STEP);
      L.DomUtil.setPosition(this._canvas, m.containerPointToLayerPoint([0, 0]));
      this._canvas.width = size.x; this._canvas.height = size.y;
      this._small.width = w; this._small.height = h;
      const sc = this._small.getContext("2d"), img = sc.createImageData(w, h), px = img.data;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const ll = m.containerPointToLatLng([x * STEP + STEP / 2, y * STEP + STEP / 2]);
          const a = alphaOf(sample(d, "pbl", ll.lat, ll.lng)) * edgeFade(d, ll.lat, ll.lng);
          if (a <= 0) continue;
          const k = (y * w + x) * 4;
          px[k] = HAZE[0]; px[k + 1] = HAZE[1]; px[k + 2] = HAZE[2]; px[k + 3] = Math.round(a * 255);
        }
      }
      sc.putImageData(img, 0, 0);
      const ctx = this._canvas.getContext("2d");
      ctx.imageSmoothingEnabled = true;
      ctx.clearRect(0, 0, size.x, size.y);
      ctx.drawImage(this._small, 0, 0, w * STEP, h * STEP);
    },

    _content(ll) {
      const d = this._data;
      if (!d) return null;
      const pbl = sample(d, "pbl", ll.lat, ll.lng);
      if (pbl === null) return null;
      const lid = sample(d, "lid10", ll.lat, ll.lng), ws = sample(d, "ws", ll.lat, ll.lng);
      const c = classOf(pbl), hm = Math.max(5, Math.round(pbl / (pbl < 100 ? 5 : 25)) * (pbl < 100 ? 5 : 25));
      let s = `<b>Air ceiling: ${c ? c.label : ""}</b><br>About <b>${hm} m</b> up` + (c ? ` - ${c.text}.` : ".");
      if (lid !== null) {
        const dT = lid / 10;
        s += dT >= 1 ? `<br>Air 120 m up is <b>${dT.toFixed(1)} °C warmer</b> than at the ground (a lid).`
          : dT > -0.5 ? `<br>Air 120 m up is about the same temperature as the ground.` : "";
      }
      if (ws !== null) s += `<br>Wind about <b>${Math.round(ws)} km/h</b>` + (ws < 6 && pbl < 200 ? " - smoke will pool." : ".");
      return s + `<br><small style="color:#666">Model, ${fmt(this._entry.ms)} MDT</small>`;
    },
    _hover(e) {
      // stay quiet over sensors, stations, popups (their own panes); the AQHI grid (overlayPane) and base map are fine
      const tg = e.originalEvent && e.originalEvent.target, pane = tg && tg.closest && tg.closest(".leaflet-pane");
      if (pane && !/leaflet-(overlay|tile|map|ceilingPane)-pane/.test(pane.className)) { this._unhover(); return; }
      const html = this._content(e.latlng);
      if (!html) { this._unhover(); return; }
      this._tip.setLatLng(e.latlng).setContent(html);
      if (!this._map.hasLayer(this._tip)) this._tip.addTo(this._map);
    },
    _unhover() { if (this._map && this._map.hasLayer(this._tip)) this._map.removeLayer(this._tip); },
    _tap(e) { if (L.Browser.touch || L.Browser.mobile) this._hover(e); },

    _makeLegend() {
      const ctl = L.control({ position: "bottomright" }), self = this;
      ctl.onAdd = function () {
        const d = L.DomUtil.create("div", "ceiling-legend");
        d.style.cssText = "background:#fff;padding:6px 9px;border-radius:6px;box-shadow:0 1px 4px rgba(0,0,0,.3);font:12px/1.4 sans-serif;max-width:220px";
        const sw = a => `<span style="display:inline-block;width:14px;height:10px;background:rgba(${HAZE.join(",")},${a});margin-right:5px;vertical-align:middle;border:1px solid #ddd"></span>`;
        d.innerHTML = `<b>Air ceiling</b> <a href="#" class="cl-tog" style="float:right;font-size:11px">hide</a><br>` +
          `<small class="cl-when">Loading…</small>` +
          `<div class="cl-body">${sw(0.34)}Trapped: under 100 m<br>${sw(0.25)}Low: 100–200 m<br>${sw(0.1)}Fair: 200–500 m<br>` +
          `${sw(0)}Mixes well: over 500 m<br>` +
          `<small style="color:#666">Under a low ceiling, smoke and exhaust stay near the ground and readings climb.</small>` +
          `<hr style="border:0;border-top:1px solid #eee;margin:5px 0"><div class="cl-balloon"></div>` +
          `<small style="color:#999">Environment Canada HRDPS model; balloon from University of Wyoming archive</small></div>`;
        self._legendWhen = d.querySelector(".cl-when");
        self._legendBalloon = d.querySelector(".cl-balloon");
        const body = d.querySelector(".cl-body"), tog = d.querySelector(".cl-tog");
        if (window.innerWidth < 700) { body.style.display = "none"; tog.textContent = "show"; }   // phones: start folded
        tog.addEventListener("click", ev => {
          ev.preventDefault();
          const hide = body.style.display !== "none";
          body.style.display = hide ? "none" : ""; tog.textContent = hide ? "show" : "hide";
        });
        L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d);
        return d;
      };
      return ctl;
    }
  });

  function whenReady(fn) { if (window.map && window._layerControl) fn(); else setTimeout(() => whenReady(fn), 300); }
  whenReady(() => {
    const layer = new CeilingLayer();
    window._layerControl.addOverlay(layer, "Air ceiling (low = smoke trapped)");
    if (window.APP_CONFIG?.ceilingOn === true) layer.addTo(window.map);
    window.ceilingLayer = layer;
  });
})();
