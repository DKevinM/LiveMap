// Bettair sensor units on the wall maps (Kevin 2026-12-09). Same diamonds as the ACA_demo.html test layer.
// Data: status.../data/bettair_latest.json, written every 10 min by /opt/airquality/bettair/bettair_pull.py.
// Colour + number = AQHI from the server (Health Canada formula on 3-h NO2/O3/PM2.5, else PM2.5 only). Gases are
// uncorrected sensor values. No complete hour in the last 3 h = grey with a dash; a health warning = dashed edge.
// Units beside a station are drawn just right of it, stacked up/down when there are two. Keep the offset small: at
// wall zoom 60 px is over 100 km.
(function () {
  const FEED = "https://status.krmenvironmental.com/data/bettair_latest.json";
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const dark = hex => { const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(hex || "");
    return m ? (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) < 140 : false; };
  const ready = fn => (window.map?.createPane && window.getAQHIColor && window.fetchFresh) ? fn() : setTimeout(() => ready(fn), 300);

  const css = document.createElement("style");
  css.textContent = `
    .bettair-icon { background: none; border: 0; }
    .bettair-icon .bd { position: absolute; left: 5px; top: 5px; width: 22px; height: 22px; transform: rotate(45deg);
      border: 1.5px solid #111; border-radius: 2px; box-shadow: 0 1px 3px rgba(0,0,0,.4); box-sizing: border-box; }
    .bettair-icon .bn { position: absolute; left: 0; top: 0; width: 32px; height: 32px; display: flex; align-items: center;
      justify-content: center; font: 700 12px/1 system-ui, sans-serif; pointer-events: none; }
    .bettair-icon.warn .bd { border: 2px dashed #fff; outline: 1.5px solid #111; }`;
  document.head.appendChild(css);

  ready(() => {
    // above the station circles and their number labels (600): the Edmonton units sit in the middle of the cluster
    if (!window.map.getPane("bettairPane")) window.map.createPane("bettairPane").style.zIndex = 620;
    const layer = L.layerGroup().addTo(window.map);

    async function draw() {
      let d;
      try { const r = await window.fetchFresh(FEED); if (!r.ok) throw new Error(r.status); d = await r.json(); }
      catch (e) { console.warn("Bettair load failed:", e); return; }
      layer.clearLayers();
      const units = (d.units || []).filter(u => Number.isFinite(u.lat) && Number.isFinite(u.lon))
        .sort((a, b) => a.name.localeCompare(b.name));
      units.forEach(u => {
        const near = units.filter(o => Math.abs(o.lat - u.lat) < 0.005 && Math.abs(o.lon - u.lon) < 0.008);
        const dx = u.beside_station ? 24 : 0;
        const dy = Math.round((near.indexOf(u) - (near.length - 1) / 2) * 28);
        const fresh = u.hour_end_utc && (Date.now() - Date.parse(u.hour_end_utc)) < 3 * 3600e3;
        const aq = fresh && u.aqhi != null ? u.aqhi : null;
        const txt = aq == null ? "–" : aq > 10 ? "10+" : aq;
        const fill = aq == null ? "#9e9e9e" : window.getAQHIColor(aq);
        const warn = (u.warnings || []).length > 0;
        const rows = (u.values || []).map(v => `${esc(v.label)}: <b>${esc(v.value)}</b> ${esc(v.unit)}<br>`).join("");
        L.marker([u.lat, u.lon], { pane: "bettairPane", keyboard: false, icon: L.divIcon({
          className: "bettair-icon" + (warn ? " warn" : ""), iconSize: [32, 32], iconAnchor: [16 - dx, 16 - dy], popupAnchor: [dx, dy - 14],
          html: `<div class="bd" style="background:${fill}"></div><div class="bn" style="color:${dark(fill) ? "#fff" : "#000"}">${txt}</div>`
        }) }).bindPopup(`<strong>Bettair sensor: ${esc(u.name)}</strong><br>
          ${u.beside_station ? `<small>Beside the ${esc(u.beside_station)} station</small><br>` : ""}
          ${u.map_note ? `<small>${esc(u.map_note)}</small><br>` : ""}
          AQHI: <b>${aq == null ? "no recent reading" : txt}</b>${aq != null && u.aqhi_method !== "formula" ? " <small>(PM2.5 only)</small>" : ""}<br>
          ${fresh ? rows : ""}<small>Uncorrected sensor values.</small>
          ${warn ? `<br><small>⚠ ${u.warnings.map(esc).join("<br>⚠ ")}</small>` : ""}`, { maxWidth: 300 }).addTo(layer);
      });
    }
    draw(); setInterval(draw, 10 * 60 * 1000);
  });
})();
