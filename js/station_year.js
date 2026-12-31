/* Shared "2026 record" sheet for any LiveMap page (2026-12-30, Kevin: "we have better ways of showing this ... i love how
   you display ... on the paza charts"; first page: the public WCAS map). Same sheet as the PAZA map's page-local block
   (drafts/paza_station_year/year_block.html), made general: the station list, names and notes come from the data file.

   Turn it on in a page, after the map scripts:
     <script>window.STATION_YEAR = { base: "https://status.krmenvironmental.com/livemap/data/station_year/wcas/" };</script>
     <script src="js/station_year.js" defer></script>
   Data (drafts/paza_station_year/build_station_year.py --net=wcas, build_station_live.py --net=wcas):
     <base>year.json  per station: per day [average, highest hour, hours] (calendars) + order, network, gov, note
     <base><Key>.json hourly + 30-minute series (trends, comparison), loaded when needed
     <base>live.json  live (NOT validated) hours after the validated record, stations on Alberta's feed only
   Opened from: a "2026 record" button added to the station popup (Leaflet popupopen, so js/render.js is untouched),
   a card in the station side panel where a page has one (#story-panel), and a "Compare stations" header button. */
(function () {
  const CFG0 = window.STATION_YEAR || {};
  const BASE = CFG0.base || "data/station_year/wcas/";
  const YEAR = 2026;
  const tz = () => window.AB_TZ || "Etc/GMT+6";
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const WDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const SHORT = CFG0.short || {};
  const nice = n => SHORT[n] || n;
  let ORDER = [], FEED = [], NET = CFG0.label || "";
  // "Now" tab (2026-12-30, Kevin: "when clicking on a station we see the data similar to the squamish nation - but the
  // calendar plot not needed"): latest readings, last 24 hours and dials, from live.json. Off unless the page sets now: true.
  const NOW = !!CFG0.now;
  // nowRows: each measure's dial sits in its own table row, after its trend line, with the limit in words before them
  // (Kevin 2026-12-30: "line up the gauges next to the 24hr spark line ... so they act as one continuous data"). Test pages only.
  const NOW_ROWS = !!CFG0.nowRows;
  // panelTabs (members' maps, Kevin 2026-12-30): the station side panel (js/story_panel.js) has Calendar / Trends / Compare
  // tabs that open this sheet, so no popup button, no header button and no "Open record" card on those pages
  const PANEL_TABS = !!CFG0.panelTabs;

  // ---------- styles ----------
  const css = `
  .sy-btn { display: inline-block; margin-top: 7px; border: 1px solid #0b5ed7; background: #0b5ed7; color: #fff !important;
    border-radius: 999px; padding: 5px 13px; font: 600 13px system-ui, -apple-system, "Segoe UI", sans-serif; cursor: pointer; }
  .sy-btn:hover { background: #094db1; }
  .sy-pop { margin: 2px 0 8px; }
  .sy-pop small { display: block; color: #4b5763; margin-top: 3px; line-height: 1.3; }
  .sy-card { margin: 0 0 14px; padding: 11px 13px; border-radius: 12px; background: #eef5ff; border: 1px solid #c9dcf7;
    font-size: 14px; line-height: 1.4; color: #1d2733; }
  #sy { position: fixed; inset: 0; z-index: 6000; display: none; align-items: center; justify-content: center; background: rgba(15, 23, 32, .55); }
  #sy.open { display: flex; }
  #sy .sheet { position: relative; background: #fff; width: min(1180px, 96vw); max-height: 94vh; overflow: auto;
    border-radius: 14px; padding: 16px 20px 18px; color: #1d2733;
    font: 14px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; box-shadow: 0 10px 40px rgba(0,0,0,.35); }
  #sy .close-x { position: absolute; right: 10px; top: 6px; border: 0; background: none; font-size: 28px; cursor: pointer; color: #44505c; }
  #sy h2 { margin: 0 34px 2px 0; font-size: 20px; }
  #sy .sub { color: #4b5763; margin: 0 0 10px; }
  #sy .row { display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; margin-bottom: 10px; }
  #sy select { font: inherit; padding: 4px 6px; border-radius: 8px; border: 1px solid #c4ccd5; }
  #sy .pick { display: flex; flex-wrap: wrap; gap: 4px; }
  #sy .pick button { border: 1px solid #c4ccd5; background: #fff; border-radius: 999px; padding: 3px 11px; font: 600 13px system-ui; cursor: pointer; color: #1d2733; }
  #sy .pick button[aria-pressed="true"] { background: #1d2733; color: #fff; border-color: #1d2733; }
  #sy .sum { margin: 0 0 10px; }
  #sy .months { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px 20px; }
  @media (min-width: 1100px) { #sy .months { grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 12px 16px; } }
  @media (max-width: 960px) { #sy .months { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
  @media (max-width: 640px) { #sy .months { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; } #sy .sheet { padding: 14px 12px; } }
  #sy .mon h5 { margin: 0 0 3px; font-size: 13px; display: flex; justify-content: space-between; gap: 6px; }
  #sy .mon h5 small { color: #5b6672; font-weight: 400; }
  #sy .grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 2px; }
  #sy .grid span { aspect-ratio: 1 / 1; display: flex; align-items: center; justify-content: center; border-radius: 3px; font-size: 10px; cursor: default; }
  #sy .grid span.d { cursor: pointer; }
  #sy .grid span.d:hover, #sy .grid span.sel { outline: 2px solid #1d2733; outline-offset: -1px; }
  #sy .grid .lab { aspect-ratio: auto; color: #7a8591; font-size: 9px; }
  #sy .grid .none { background: #eef1f4; color: #9aa4ae; }
  #sy .grid .nv { background: repeating-linear-gradient(45deg, #f5f7f9 0 4px, #e5e9ed 4px 8px); color: #9aa4ae; }
  #sy .grid span.lv { outline: 1.5px dashed #1d2733; outline-offset: -2px; font-style: italic; }
  #sy .grid span.lv:hover, #sy .grid span.lv.sel { outline: 2px solid #1d2733; outline-offset: -1px; }
  #sy .day { min-height: 22px; margin: 10px 0 4px; padding: 7px 10px; border-radius: 8px; background: #f3f5f8; }
  #sy .aqtop { display: flex; flex-wrap: wrap; gap: 14px 22px; align-items: flex-start; margin: 0 0 6px; }
  #sy .aqhero { display: flex; gap: 16px; align-items: flex-start; flex: 1 1 360px; }
  #sy .aqbig { flex: none; width: 108px; height: 108px; border-radius: 18px; display: flex; flex-direction: column; align-items: center;
    justify-content: center; font: 800 52px/1 system-ui, -apple-system, "Segoe UI", sans-serif; box-shadow: 0 2px 8px rgba(0,0,0,.18); }
  #sy .aqbig small { font: 600 13px system-ui; letter-spacing: .06em; margin-top: 4px; }
  #sy .aqrisk { font: 700 24px/1.2 system-ui, -apple-system, "Segoe UI", sans-serif; }
  #sy .aqhero { min-width: 0; }
  #sy .aqtxt { min-width: 0; flex: 1 1 0; }
  /* newest hour first, right to left; whole hours that don't fit wrap to a zero-height second row (hidden), the shown ones
     stretch to fill the width exactly */
  #sy .aqstrip { display: grid; direction: rtl; grid-template-columns: repeat(auto-fit, minmax(24px, 1fr)); grid-template-rows: auto;
    grid-auto-rows: 0; column-gap: 2px; row-gap: 0; overflow: hidden; min-width: 0; width: 100%; margin: 6px 0 2px; }
  #sy .aqh.now em { align-self: flex-end; }
  #sy .aqstriph { margin: 10px 0 0; font-size: 12px; font-weight: 600; color: #4b5763; }
  #sy .aqh { direction: ltr; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; }
  #sy .aqh i { width: 100%; height: 24px; border-radius: 4px; display: flex; align-items: center; justify-content: center;
    font: 700 12px system-ui; font-style: normal; }
  #sy .aqh.now i { outline: 2px solid #1d2733; outline-offset: -1px; }
  #sy .aqh em { font: 10px system-ui; font-style: normal; color: #5b6672; white-space: nowrap; height: 13px; margin-top: 1px; }
  #sy .aqwhen { color: #4b5763; margin: 2px 0 8px; }
  #sy .aqmsg { background: #f3f5f8; border-radius: 8px; padding: 8px 10px; line-height: 1.45; }
  #sy .aqnote { margin-top: 6px; padding: 5px 8px; background: #eef6ff; border-left: 3px solid #0099cb; font-size: 12px; }
  #sy .aqside { display: flex; flex-wrap: wrap; gap: 10px; flex: 0 1 auto; }
  #sy .aqcard { border: 1px solid #e3e7ec; border-radius: 10px; padding: 8px; }
  #sy .aqcard img { display: block; width: 230px; height: 214px; max-width: 100%; object-fit: cover; border-radius: 6px; }
  @media (max-width: 640px) { #sy .aqcard img { width: 100%; height: auto; max-height: 260px; } }
  #sy .aqcard .fine { margin: 2px 0 0; }
  #sy h3.nowh { font-size: 15px; margin: 14px 0 6px; }
  @media (max-width: 640px) { #sy .aqbig { width: 84px; height: 84px; font-size: 40px; } #sy .aqrisk { font-size: 20px; } }
  #sy table.nowt.rows td { vertical-align: middle; }
  #sy table.nowt.rows td.lim { white-space: normal; min-width: 120px; max-width: 170px; line-height: 1.25; }
  #sy table.nowt.rows td.dl { padding: 2px 6px; width: 70px; }
  #sy table.nowt.rows td.dl svg { width: 62px; height: 56px; display: block; }
  #sy table.nowt.rows td.dl svg text { font-size: 9px; fill: #5b6672; }
  #sy table.nowt.rows tr.dr td svg[aria-label="last 24 hours"] { width: 148px; height: 35px; }
  @media (max-width: 640px) {   /* phone: each measure as a small card - name + reading, trend line, dial; numbers below */
    #sy table.nowt.rows, #sy table.nowt.rows tbody { display: block; }

    #sy table.nowt.rows tr.dr { display: grid; grid-template-columns: minmax(0, 1fr) 112px 64px; column-gap: 6px; align-items: center;
      border-bottom: 1px solid #e3e7ec; padding: 5px 0; }
    #sy table.nowt.rows tr.dr td { border: 0; padding: 1px 4px; white-space: normal; max-width: none; min-width: 0; }
    #sy table.nowt.rows tr.dr td:empty { display: none; }
    #sy table.nowt.rows tr.dr td:nth-child(1) { grid-column: 1; grid-row: 1; font-weight: 600; }
    #sy table.nowt.rows tr.dr td:nth-child(2) { grid-column: 1; grid-row: 2; }
    #sy table.nowt.rows tr.dr td:nth-child(3) { grid-column: 1 / 3; grid-row: 3; font-size: 12px; color: #4b5763; }
    #sy table.nowt.rows tr.dr td:nth-child(3)::before { content: "24 h average "; }
    #sy table.nowt.rows tr.dr td:nth-child(4) { grid-column: 1 / 3; grid-row: 4; font-size: 12px; color: #4b5763; }
    #sy table.nowt.rows tr.dr td:nth-child(4)::before { content: "24 h low to high "; }
    #sy table.nowt.rows tr.dr td:nth-child(5) { grid-column: 1 / 4; grid-row: 5; font-size: 12px; }
    #sy table.nowt.rows tr.dr td:nth-child(5) br { display: none; }
    #sy table.nowt.rows tr.dr td:nth-child(6) { grid-column: 2; grid-row: 1 / 3; }
    #sy table.nowt.rows tr.dr td:nth-child(7) { grid-column: 3; grid-row: 1 / 4; }
    #sy table.nowt.rows tr.dr td svg[aria-label="last 24 hours"] { width: 108px; height: 26px; }
    #sy table.nowt.rows tr:not(.dr) { display: block; }
    #sy table.nowt.rows tr.hd { display: none; }
  }
  #sy span.small { font-size: 12px; color: #5b6672; }
  #sy .nowtop { display: flex; flex-wrap: wrap; gap: 10px 18px; align-items: center; margin: 0 0 10px; }
  #sy .aqb { min-width: 46px; height: 46px; border-radius: 10px; display: flex; align-items: center; justify-content: center; font: 700 22px system-ui; }
  #sy .nowgrid { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 14px 22px; align-items: start; }
  @media (max-width: 860px) { #sy .nowgrid { grid-template-columns: 1fr; } }
  #sy .tw { overflow-x: auto; }
  #sy table.nowt { border-collapse: collapse; width: 100%; font-size: 15px; }
  #sy table.nowt th, #sy table.nowt td { padding: 4px 8px; border-bottom: 1px solid #e3e7ec; text-align: left; white-space: nowrap; }
  #sy table.nowt th { font-weight: 600; color: #4b5763; font-size: 13.5px; }
  #sy table.nowt th.sect { padding-top: 10px; color: #1d2733; font-size: 13px; }
  #sy table.nowt .nr { color: #8a6100; font-style: italic; }
  #sy .gauges { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 8px; }
  #sy .gg { text-align: center; border: 1px solid #e3e7ec; border-radius: 10px; padding: 6px 4px; font-size: 13.5px; }
  #sy .gg svg { width: 92px; height: 83px; display: block; margin: 0 auto; }
  #sy .gg svg text { font-size: 9px; fill: #5b6672; }
  #sy .gg b { display: block; font-size: 16px; }
  #sy .gg span { color: #5b6672; display: block; }
  #sy .key { display: flex; flex-wrap: wrap; gap: 4px 12px; margin: 8px 0 0; font-size: 12px; color: #3b4651; }
  #sy .key i { display: inline-block; width: 12px; height: 12px; border-radius: 3px; margin-right: 4px; vertical-align: -2px; }
  #sy .fine { font-size: 12px; color: #5b6672; margin: 8px 0 0; }
  #sy-now .fine { font-size: 13.5px; }
  #sy-now span.small { font-size: 13px; }
  #sy-now .aqwhen { font-size: 15px; }
  #sy-now .aqmsg { font-size: 15px; }
  #sy .tabs { display: flex; gap: 4px; margin: 6px 0 8px; border-bottom: 1px solid #d5dbe1; }
  #sy .tabs button { border: 0; background: none; padding: 7px 14px 8px; font: 600 14px system-ui, -apple-system, "Segoe UI", sans-serif;
    color: #4b5763; cursor: pointer; border-bottom: 3px solid transparent; margin-bottom: -1px; }
  #sy .tabs button[aria-selected="true"] { color: #0b5ed7; border-bottom-color: #0b5ed7; }
  #sy .seg { display: inline-flex; border: 1px solid #c4ccd5; border-radius: 999px; overflow: hidden; }
  #sy .seg button { border: 0; background: #fff; padding: 4px 12px; font: 600 13px system-ui; cursor: pointer; color: #1d2733; }
  #sy .seg button + button { border-left: 1px solid #c4ccd5; }
  #sy .seg button[aria-pressed="true"] { background: #1d2733; color: #fff; }
  #sy .chip { display: inline-flex; align-items: center; gap: 6px; border: 2px solid #ccc; border-radius: 999px; padding: 2px 4px 2px 10px; font-size: 13px; }
  #sy .chip button { border: 0; background: none; font-size: 17px; line-height: 1; cursor: pointer; color: #4b5763; padding: 0 4px; }
  #sy .sy-btn2 { border: 1px solid #0b5ed7; background: #fff; color: #0b5ed7; border-radius: 999px; padding: 4px 12px; font: 600 13px system-ui; cursor: pointer; }
  #sy .sy-btn2:hover { background: #eef5ff; }
  #sy .msg { color: #a5520b; font-size: 13px; }
  #sy .plot { width: 100%; height: 440px; }
  #sy .plot.small { height: 300px; }
  #sy .tblwrap { overflow-x: auto; margin: 8px 0; }
  #sy table { border-collapse: collapse; width: 100%; font-size: 13px; }
  #sy th, #sy td { padding: 5px 8px; border-bottom: 1px solid #e3e7eb; text-align: right; white-space: nowrap; }
  #sy th:first-child, #sy td:first-child { text-align: left; }
  #sy th { background: #f3f5f8; font-weight: 600; white-space: normal; vertical-align: bottom; min-width: 70px; }
  #sy td i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 6px; }
  #sy td.over { color: #c1121f; font-weight: 700; }
  #sy h4 { margin: 14px 0 4px; font-size: 14px; }
  #sy-cmp-btn { margin-left: 8px; padding: 6px 14px; border-radius: 999px; border: 2px solid #fff; background: transparent; color: #fff;
    font: 700 14px/1 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; cursor: pointer; white-space: nowrap; vertical-align: middle; }
  #sy-cmp-btn:hover { background: rgba(255,255,255,.15); }
  @media (max-width: 768px) {
    /* stacked above the page's own floating phone buttons (How-to at 64 px, mobile-view link at 112 px on the public maps) */
    #sy-cmp-btn { position: fixed; right: 12px; bottom: ${document.getElementById("mobile-link") ? 160 : 112}px; z-index: 2500; margin: 0; background: #fff; color: #0b5ed7;
      box-shadow: 0 4px 14px rgba(0,0,0,.35); padding: 10px 16px; font-size: 15px; }
  }`;
  const styleEl = document.createElement("style");
  styleEl.textContent = css;
  document.head.appendChild(styleEl);

  const sheetHTML = `
  <div class="sheet">
    <button class="close-x" type="button" aria-label="Close">&times;</button>
    <h2 id="sy-title"></h2>
    <div class="tabs" role="tablist" id="sy-tabs">
      <button type="button" role="tab" data-tab="now" id="sy-tab-now" hidden>Now</button>
      <button type="button" role="tab" data-tab="cal">Calendar</button>
      <button type="button" role="tab" data-tab="trend">Trends</button>
      <button type="button" role="tab" data-tab="cmp">Compare stations</button>
    </div>
    <p class="sub" id="sy-sub"></p>
    <div id="sy-p-now" hidden>
      <div class="row"><label>Station <select id="sy-nst" aria-label="Station"></select></label></div>
      <div id="sy-now"></div>
    </div>
    <div id="sy-p-cal">
      <div class="row">
        <label>Station <select id="sy-st" aria-label="Station"></select></label>
        <div class="pick" id="sy-pick" role="group" aria-label="Choose what the calendars show"></div>
      </div>
      <div class="sum" id="sy-sum"></div>
      <div class="months" id="sy-months"></div>
      <div class="day" id="sy-day">Tap or point at a day to see its numbers.</div>
      <div class="key" id="sy-key"></div>
      <p class="fine" id="sy-fine"></p>
    </div>
    <div id="sy-p-trend" hidden>
      <div class="row">
        <span>Averages</span>
        <span class="seg" id="sy-tavg" role="group" aria-label="Averaging time">
          <button type="button" data-a="30">30 min</button><button type="button" data-a="1">1 hour</button><button type="button" data-a="24">24 hour</button>
        </span>
        <span class="seg" id="sy-tview" role="group" aria-label="Chart layout">
          <button type="button" data-a="over">Overlaid</button><button type="button" data-a="stack">Stacked</button>
        </span>
        <span class="msg" id="sy-tmsg"></span>
      </div>
      <div class="row" id="sy-lines"></div>
      <div class="row">
        <span>Add a line:</span>
        <select id="sy-ast" aria-label="Station for the new line"></select>
        <select id="sy-ak" aria-label="Measure for the new line"></select>
        <button type="button" class="sy-btn2" id="sy-add">+ Add</button>
      </div>
      <div id="sy-plot" class="plot"></div>
      <p class="fine">Drag across the chart to zoom in; double-click to zoom back out. Use the buttons above the chart for 1 week, 1 month or 3 months.
        Times are Alberta standard time (MST), end of the averaging period. Gaps are times without valid data (calibrations, maintenance, power cuts).
        30-minute averages come from the 1-minute record and cover the validated months only. A 24-hour value needs 18 or more hours.</p>
    </div>
    <div id="sy-p-cmp" hidden>
      <div class="row">
        <label>Measure <select id="sy-ck" aria-label="Measure to compare"></select></label>
        <span class="seg" id="sy-cavg" role="group" aria-label="Averaging time">
          <button type="button" data-a="30">30 min</button><button type="button" data-a="1">1 hour</button><button type="button" data-a="24">24 hour</button>
        </span>
        <span class="seg" id="sy-cview" role="group" aria-label="Chart layout">
          <button type="button" data-a="over">Overlaid</button><button type="button" data-a="stack">Stacked</button>
        </span>
        <label>Period <select id="sy-cper" aria-label="Period"></select></label>
        <span class="msg" id="sy-cmsg"></span>
      </div>
      <div class="row" id="sy-cst" role="group" aria-label="Stations on the chart"></div>
      <div id="sy-cplot" class="plot"></div>
      <div class="tblwrap"><table id="sy-ctab"></table></div>
      <div id="sy-cbarwrap"><h4>Monthly averages</h4><div id="sy-cbar" class="plot small"></div></div>
      <p class="fine" id="sy-cfine"></p>
    </div>
  </div>`;
  const sheet = document.createElement("div");
  sheet.id = "sy";
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-modal", "true");
  sheet.setAttribute("aria-labelledby", "sy-title");
  sheet.innerHTML = sheetHTML;
  const $ = id => document.getElementById(id);
  function mount() { if (!sheet.isConnected) document.body.appendChild(sheet); }
  if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);
  sheet.addEventListener("click", e => { if (e.target === sheet) syClose(); });
  sheet.querySelector(".close-x").onclick = () => syClose();

  // same colours and steps as the 5-week calendar in the station panel (js/story_panel.js CAL), so the two read alike;
  // [key, label, unit, measure (0 = daily average, 1 = highest hour), steps, Alberta limit]
  const TEAL = ["#d9f0ea", "#a9dfd2", "#6fc7b3", "#3aa08b", "#0f6b5b", "#c1121f"];
  const TEAL_INK = ["#10211d", "#10211d", "#10211d", "#10211d", "#fff", "#fff"];
  const OPTS = [
    ["AQHI", "AQHI", "", 1, null, null],
    ["PM25", "PM2.5", "µg/m³", 1, [5, 10, 20, 40, 80], [80, "AAAQG", "1-hour"]],
    ["O3", "O₃", "ppb", 1, [20, 30, 40, 50, 76], [76, "AAAQO", "1-hour"]],
    ["NO2", "NO₂", "ppb", 1, [10, 20, 40, 80, 159], [159, "AAAQO", "1-hour"]],
    ["SO2", "SO₂", "ppb", 1, [1, 2, 5, 20, 172], [172, "AAAQO", "1-hour"]],
    ["H2S", "H₂S", "ppb", 1, [1, 2, 4, 7, 10], [10, "AAAQO", "1-hour"]],
    ["TRS", "TRS", "ppb", 1, [0.5, 1, 2, 3.5, 5], [5, "AAAQG", "30-minute"]],
    ["NO", "NO", "ppb", 1, [5, 15, 30, 60], null],
    ["NOX", "NOx", "ppb", 1, [10, 30, 60, 120], null],
    ["CO", "CO", "ppm", 1, [0.2, 0.5, 1, 3, 13], [13, "AAAQO", "1-hour"]],
    ["TEMP", "Temperature", "°C", 0, [-20, -10, 0, 10, 20], null],
    ["RH", "Humidity", "%", 0, [40, 55, 70, 85], null],
    ["WS", "Wind", "km/h", 0, [5, 10, 15, 20, 30], null]
  ];
  const TEMP_COL = ["#2c5fa8", "#5b8fd1", "#a9c8ec", "#f3e3a6", "#f2a65a", "#d0452b"];
  const TEMP_INK = ["#fff", "#fff", "#10211d", "#10211d", "#10211d", "#fff"];
  const RH_COL = ["#f4ead2", "#d9e8d2", "#a9d3c8", "#6fb3c7", "#3b7fb0"];
  const RH_INK = ["#10211d", "#10211d", "#10211d", "#10211d", "#fff"];
  const WS_COL = ["#eef2f7", "#c9d6ea", "#97b2da", "#6487c4", "#3a5ea6", "#1f3a73"];
  const WS_INK = ["#10211d", "#10211d", "#10211d", "#fff", "#fff", "#fff"];
  const aqhiInk = n => [1, 4, 5, 6, 7].includes(n) ? "#1d2733" : "#fff";
  const stepIdx = (v, cuts) => { const k = cuts.findIndex((b, i) => i === 4 ? v <= b : v < b); return k < 0 ? cuts.length : k; };
  function colours(k) {
    if (k === "TEMP") return [TEMP_COL, TEMP_INK];
    if (k === "RH") return [RH_COL, RH_INK];
    if (k === "WS") return [WS_COL, WS_INK];
    return [TEAL, TEAL_INK];
  }
  function cellStyle(o, v) {
    if (o[0] === "AQHI") {
      const n = Math.min(11, Math.max(1, Math.round(v)));
      return `background:${window.getAQHIColor ? window.getAQHIColor(n > 10 ? "10+" : n) : "#888"};color:${aqhiInk(n)}`;
    }
    const [col, ink] = colours(o[0]), i = stepIdx(v, o[4]);
    return `background:${col[i]};color:${ink[i]}`;
  }
  const fmt = (o, v) => o[0] === "AQHI" ? (v > 10 ? "10+" : String(Math.round(v))) : String(v);

  // ---------- data ----------
  let dataP = null, calDoc = null;
  const loadData = () => (dataP = dataP || fetch(`${BASE}year.json?t=${Date.now()}`, { cache: "no-store" })
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(d => {
      calDoc = d;
      ORDER = (d.order || Object.keys(d.stations)).filter(n => d.stations[n]);
      FEED = ORDER.filter(n => d.stations[n].gov);
      NET = CFG0.label || d.network || "";
      ORDER.forEach((n, i) => { SCOL[n] = SCOL[n] || PAL[i % PAL.length]; });
      return d;
    })
    .catch(e => { dataP = null; throw e; }));

  let liveP = null, liveDoc = null;
  const loadLive = () => (liveP = liveP || fetch(`${BASE}live.json?t=${Date.now()}`, { cache: "no-store" })
    .then(r => r.ok ? r.json() : null).catch(() => null).then(d => (liveDoc = d)));
  const liveSt = name => (liveDoc && liveDoc.stations && liveDoc.stations[name]) || null;
  const liveDay0 = () => Date.parse(liveDoc.from + "T00:00Z");
  const liveEndMs = () => liveDoc && liveDoc.last ? Date.parse(liveDoc.last + ":00Z") : null;
  const liveDname = i => { const dt = new Date(liveDay0() + i * 864e5); return `${MON[dt.getUTCMonth()]} ${dt.getUTCDate()}`; };
  const liveN = () => liveDoc && liveDoc.stations ? Object.keys(liveDoc.stations).length : 0;
  function throughText(doc) { const [y, m, d] = doc.through.split("-").map(Number); return `${MON[m - 1]} ${d}, ${y}`; }
  // a station whose validated record ends before the network's (ACA's government-validated stations) carries "thru"
  const thruOf = n => (calDoc.stations[n] && calDoc.stations[n].thru) || calDoc.through;
  const earlyNames = names => names.filter(n => thruOf(n) < calDoc.through);
  const earlyText = names => earlyNames(names).map(n => `${nice(n)} to ${throughText({ through: thruOf(n) })}`).join(", ");

  // ---------- the sheet ----------
  let cur = { st: null, k: null };
  try { cur.k = sessionStorage.getItem("syPick"); } catch (e) {}

  window.syClose = () => { sheet.classList.remove("open"); };
  document.addEventListener("keydown", e => { if (e.key === "Escape" && sheet.classList.contains("open")) syClose(); });

  window.syOpen = async function (name, tab) {
    mount();
    if (window.map) window.map.closePopup();
    sheet.classList.add("open");
    cur.tab = tab === "now" && !NOW ? "cal" : tab || "cal";
    $("sy-title").textContent = cur.tab === "cmp" ? "Stations compared" : nice(name) + ": " + YEAR;
    let doc;
    try { doc = await loadData(); await loadLive(); } catch (e) {
      $("sy-sub").innerHTML = `Couldn't load the ${YEAR} record. Try again in a minute.`;
      return;
    }
    if (name && doc.stations[name] && name !== cur.st) {
      cur.st = name;
      const keys = doc.stations[name].keys || [];
      const k = keys.includes(cur.k) ? cur.k : keys.includes("PM25") ? "PM25" : keys[0];
      trend.lines = [{ st: name, k }];
      if ($("sy-ast").options.length) $("sy-ast").value = name;
    }
    if (!cur.st) {
      cur.st = ORDER[0];
      const keys = doc.stations[cur.st].keys || [];
      trend.lines = [{ st: cur.st, k: keys.includes("PM25") ? "PM25" : keys[0] }];
    }
    const sel = $("sy-st");
    sel.innerHTML = ORDER.map(n => `<option value="${esc(n)}"${n === cur.st ? " selected" : ""}>${esc(nice(n))}${doc.stations[n].gov ? "" : " (closed)"}</option>`).join("");
    sel.onchange = () => syOpen(sel.value, "cal");
    if (NOW) {
      $("sy-tab-now").hidden = false;
      const ns = $("sy-nst");
      ns.innerHTML = sel.innerHTML; ns.value = cur.st;
      ns.onchange = () => syOpen(ns.value, "now");
    }
    showTab(cur.tab);
  };
  window.syCompare = () => syOpen(null, "cmp");

  function showTab(t) {
    cur.tab = t;
    ["now", "cal", "trend", "cmp"].forEach(x => { $("sy-p-" + x).hidden = x !== t; });
    document.querySelectorAll("#sy-tabs button").forEach(b => {
      b.setAttribute("aria-selected", b.dataset.tab === t);
      b.onclick = () => showTab(b.dataset.tab);
    });
    $("sy-title").textContent = t === "cmp" ? `${NET ? NET + " s" : "S"}tations compared: ${YEAR}`
      : nice(cur.st) + (t === "now" ? ": right now" : t === "cal" ? `: ${YEAR} day by day` : `: ${YEAR} trends`);
    if (t === "now") drawNow(); else if (t === "cal") draw(calDoc); else if (t === "trend") drawTrend(); else drawCmp();
  }

  const optsFor = (s, ls) => OPTS.filter(o => (s.p[o[0]] || []).some(v => v && v[2] >= 18 && v[o[3]] != null) ||
    (ls && (ls.p[o[0]] || []).some(v => v && v[o[3]] != null)));

  function draw(doc) {
    const s = doc.stations[cur.st], ls = liveSt(cur.st), opts = optsFor(s, ls);
    const o = opts.find(x => x[0] === cur.k) || opts.find(x => x[0] === "PM25") || opts[0];
    cur.k = o[0];
    try { sessionStorage.setItem("syPick", cur.k); } catch (e) {}
    const arr = s.p[o[0]] || [];
    const start = Date.UTC(YEAR, 0, 1), thr = s.thru || doc.through;
    const what = o[3] === 1 ? "highest hour each day" : "daily average";

    $("sy-sub").innerHTML =
      `Validated data: checked and corrected before it is reported to Alberta Environment. Jan 1 to ${throughText({ through: thr })}; ` +
      (ls ? `days after that, <b>outlined with a dashed line</b>, are live readings from Alberta&rsquo;s feed. They are not validated yet and are replaced once the month is signed off. `
        : `later months are added once they are signed off. `) + (s.note ? `<b>${esc(s.note)}</b>` : "");
    $("sy-pick").innerHTML = opts.map(x =>
      `<button type="button" data-k="${x[0]}" aria-pressed="${x[0] === o[0]}">${x[1]}</button>`).join("");
    document.querySelectorAll("#sy-pick button").forEach(b => b.onclick = () => { cur.k = b.dataset.k; draw(doc); });

    const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: tz(), year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    let html = "";
    for (let m = 0; m < 12; m++) {
      const first = Date.UTC(YEAR, m, 1), nd = new Date(Date.UTC(YEAR, m + 1, 0)).getUTCDate();
      let cells = "SMTWTFS".split("").map(c => `<span class="lab">${c}</span>`).join("");
      for (let i = 0; i < new Date(first).getUTCDay(); i++) cells += "<span></span>";
      let sumV = 0, sumN = 0, lSumV = 0, lSumN = 0;
      for (let d = 1; d <= nd; d++) {
        const t = Date.UTC(YEAR, m, d), key = new Date(t).toISOString().slice(0, 10), idx = Math.round((t - start) / 864e5);
        if (key > thr) {
          if (key > todayKey) { cells += "<span></span>"; continue; }
          const li = ls ? Math.round((t - liveDay0()) / 864e5) : -1;
          const lv = li >= 0 && ls.p[o[0]] ? ls.p[o[0]][li] : null;
          if (lv && lv[0] != null) { lSumV += lv[0] * lv[2]; lSumN += lv[2]; }
          if (lv && lv[o[3]] != null && (lv[2] >= 18 || key === todayKey)) {
            cells += `<span class="d lv" data-l="${li}" style="${cellStyle(o, lv[o[3]])}" title="${MON[m]} ${d}: ${fmt(o, lv[o[3]])} ${o[2]} ` +
              `(live, not yet validated${lv[2] < 18 ? `; ${lv[2]} hours so far` : ""})">${d}</span>`;
          } else if (li >= 0) {
            cells += `<span class="none d lv" data-l="${li}" title="${MON[m]} ${d}: not enough live readings">${d}</span>`;
          } else {
            cells += `<span class="nv" title="${MON[m]} ${d}: not validated yet">${d}</span>`;
          }
          continue;
        }
        const v = arr[idx];
        if (v && v[0] != null) { sumV += v[0] * v[2]; sumN += v[2]; }
        if (!v || v[2] < 18 || v[o[3]] == null) {
          cells += `<span class="none d" data-i="${idx}" title="${MON[m]} ${d}: not enough readings">${d}</span>`;
          continue;
        }
        cells += `<span class="d" data-i="${idx}" style="${cellStyle(o, v[o[3]])}" title="${MON[m]} ${d}: ${fmt(o, v[o[3]])} ${o[2]}">${d}</span>`;
      }
      const firstKey = new Date(Date.UTC(YEAR, m, 1)).toISOString().slice(0, 10);
      const avgTxt = (v, n) => o[0] === "AQHI" ? (v / n).toFixed(1) : +(v / n).toFixed(o[0] === "CO" ? 2 : 1);
      const head = firstKey > thr ? (lSumN ? `<small>live avg ${avgTxt(lSumV, lSumN)}${o[2] ? " " + o[2] : ""}, not validated</small>` : `<small>not validated yet</small>`)
        : sumN ? `<small>avg ${avgTxt(sumV, sumN)} ${o[2]}</small>` : "";
      html += `<div class="mon"><h5>${MONTH[m]} ${head}</h5><div class="grid">${cells}</div></div>`;
    }
    const box = $("sy-months");
    box.innerHTML = html;
    const dayBox = $("sy-day");
    dayBox.textContent = "Tap or point at a day to see its numbers.";
    const show = el => {
      box.querySelectorAll(".sel").forEach(x => x.classList.remove("sel"));
      el.classList.add("sel");
      dayBox.innerHTML = el.dataset.l != null ? dayInfo(s, null, +el.dataset.l) : dayInfo(s, +el.dataset.i);
    };
    box.querySelectorAll("span.d").forEach(el => { el.onclick = () => show(el); el.onmouseenter = () => show(el); });

    // summary
    const full = [];
    arr.forEach((v, i) => { if (v && v[2] >= 18 && v[o[3]] != null) full.push([i, v]); });
    const dname = i => { const dt = new Date(start + i * 864e5); return `${MON[dt.getUTCMonth()]} ${dt.getUTCDate()}`; };
    let txt = "";
    if (full.length) {
      const hi = full.reduce((b, x) => x[1][o[3]] > b[1][o[3]] ? x : b);
      if (o[0] === "AQHI") {
        const mod = full.filter(x => x[1][1] >= 4).length, high = full.filter(x => x[1][1] >= 7).length;
        txt = `${full.length} full days. Highest: ${dname(hi[0])} at ${fmt(o, hi[1][1])}. ` +
          (mod === 0 ? "Every day stayed low risk (1–3)." : `${mod === 1 ? "1 day" : mod + " days"} reached moderate risk (4+) for at least an hour` +
            (high ? `, ${high === 1 ? "1 day" : high + " days"} high risk (7+).` : "."));
      } else if (o[0] === "TEMP") {
        const lo = full.reduce((b, x) => x[1][0] < b[1][0] ? x : b), wm = full.reduce((b, x) => x[1][0] > b[1][0] ? x : b);
        txt = `${full.length} full days. Coldest day: ${dname(lo[0])} (average ${lo[1][0]} °C). Warmest day: ${dname(wm[0])} (average ${wm[1][0]} °C, top hour ${wm[1][1]} °C).`;
      } else if (o[0] === "WS") {
        const w = full.reduce((b, x) => x[1][1] > b[1][1] ? x : b);
        txt = `${full.length} full days. Windiest hour: ${dname(w[0])} at ${w[1][1]} km/h (hourly average speed). Windiest day: ${dname(hi[0])} (average ${hi[1][0]} km/h).`;
      } else if (o[0] === "RH") {
        txt = `${full.length} full days. Driest day: ${(x => `${dname(x[0])} (average ${x[1][0]} %)`)(full.reduce((b, x) => x[1][0] < b[1][0] ? x : b))}.`;
      } else {
        const g = o[5], over = g ? full.filter(x => x[1][1] > g[0]).length : 0;
        txt = `${full.length} full days. Highest hour: ${dname(hi[0])} at ${hi[1][1]} ${o[2]}. ` + (!g ? "Alberta has no objective for this."
          : g[2] === "30-minute"
            ? `${over === 0 ? "No hour was" : over === 1 ? "1 day had an hour" : over + " days had an hour"} above ${g[0]} ${o[2]}, the Alberta 30-minute guideline (${g[1]}). These are hourly averages, so a single half-hour above it may not show.`
            : `${over === 0 ? "No days" : over === 1 ? "1 day" : over + " days"} with an hour above the Alberta ${g[2]} ${g[1] === "AAAQG" ? "guideline" : "objective"} of ${g[0]} ${o[2]} (${g[1]}).`);
      }
    } else txt = "No full days in the validated record for this.";
    const lsA = ls && ls.p[o[0]];
    if (lsA) {
      const lf = lsA.map((v, i) => [i, v]).filter(x => x[1] && x[1][2] >= 18 && x[1][o[3]] != null);
      if (lf.length) {
        const lh = lf.reduce((b, x) => x[1][o[3]] > b[1][o[3]] ? x : b);
        txt += ` <i>Since ${liveDname(0)} (live, not yet validated, not counted above): ${lf.length} full day${lf.length === 1 ? "" : "s"}; ` +
          `highest ${o[3] === 1 ? "hour" : "daily average"} ${liveDname(lh[0])} at ${fmt(o, lh[1][o[3]])} ${o[2]}.</i>`;
      }
    }
    $("sy-sum").innerHTML = `<b>${o[1]}${o[2] ? " (" + o[2] + ")" : ""}, ${what}.</b> ${txt}`;

    let key;
    if (o[0] === "AQHI") {
      key = [[1, "1–3 low"], [5, "4–6 moderate"], [8, "7–10 high"], [11, "10+ very high"]]
        .map(([n, l]) => `<span><i style="background:${window.getAQHIColor ? window.getAQHIColor(n > 10 ? "10+" : n) : "#888"}"></i>${l}</span>`).join("");
    } else {
      const c = o[4], [col] = colours(o[0]);
      const labs = [`under ${c[0]}`, ...c.slice(1).map((b, i) => `${c[i]}–${b}`), `over ${c[c.length - 1]}`];
      key = labs.map((l, i) => `<span><i style="background:${col[i]}"></i>${l}${i === labs.length - 1 && o[5] ? " (above Alberta limit)" : ""}</span>`).join("");
    }
    if (ls) key += `<span><i style="background:#fff;outline:1.5px dashed #1d2733;outline-offset:-2px"></i>live, not yet validated</span>`;
    key += `<span><i style="background:#eef1f4"></i>not enough readings</span><span><i style="background:repeating-linear-gradient(45deg,#f5f7f9 0 3px,#e5e9ed 3px 6px)"></i>not validated yet</span>`;
    $("sy-key").innerHTML = key;
    $("sy-fine").textContent =
      "A day runs midnight to midnight, Alberta standard time (MST). A day needs 18 or more hours of readings to be coloured. " +
      "Month averages are the average of all hours in the month. AQHI over 10 shows as 10+.";
  }

  function dayInfo(s, i, li) {
    const isL = li != null, src = isL ? liveSt(cur.st) : s, j = isL ? li : i;
    const dt = new Date(isL ? liveDay0() + li * 864e5 : Date.UTC(YEAR, 0, 1) + i * 864e5);
    const parts = [];
    OPTS.forEach(o => {
      const v = (src.p[o[0]] || [])[j];
      if (!v || v[2] < 18) return;
      if (o[0] === "AQHI") parts.push(`AQHI highest ${fmt(o, v[1])}`);
      else if (o[0] === "TEMP") parts.push(`${v[0]} °C average`);
      else if (o[0] === "RH") parts.push(`humidity ${v[0]} %`);
      else if (o[0] === "WS") parts.push(`wind ${v[0]} km/h average`);
      else parts.push(`${o[1]} avg ${v[0]}, top hour ${v[1]} ${o[2]}`);
    });
    const o = OPTS.find(x => x[0] === cur.k), v = (src.p[cur.k] || [])[j];
    const n = v ? v[2] : 0;
    return `<b>${WDAY[dt.getUTCDay()]} ${MON[dt.getUTCMonth()]} ${dt.getUTCDate()}</b>` + (isL ? ` <small>(live, not yet validated)</small>` : "") +
      (n < 18 ? ` · not enough ${o[1]} readings (${n} of 24 hours${isL ? " so far" : ""})` : "") +
      (parts.length ? `<br>${parts.join(" · ")}` : "");
  }

  // ---------- "Now": latest hour, last 24 hours, dials (live feed, not validated) ----------
  // dial objective per pollutant: [hours averaged, value, label]; PM2.5 on its 24-hour objective, gases on 1 hour
  // Kevin 2026-12-30: PM2.5 on its 1-hour guideline (80), TRS on its 30-minute guideline (5; the hourly reading is shown)
  const DIAL = { PM25: [1, 80, "1-hour guideline"], O3: [1, 76, "1-hour objective"], NO2: [1, 159, "1-hour objective"],
    SO2: [1, 172, "1-hour objective"], H2S: [1, 10, "1-hour objective"], CO: [1, 13, "1-hour objective"],
    TRS: [1, 5, "30-minute guideline"], NO: [1, null], NOX: [1, null] };   // NOx added 2026-12-30 (Kevin)
  const NO_OBJ_MAX = { TRS: 20, NO: 100, NOX: 200 };
  const AIRK = ["PM25", "O3", "NO2", "NO", "NOX", "SO2", "H2S", "TRS", "CO", "THC", "CH4", "NMHC"], METK = ["TEMP", "RH", "WS"];
  const risk = v => v <= 3 ? "Low risk" : v <= 6 ? "Moderate risk" : v <= 10 ? "High risk" : "Very high risk";
  const S16 = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  const s16 = d => S16[Math.round(((d % 360) + 360) % 360 / 22.5) % 16];
  // live hours are hour ENDING in fixed MST (UTC-7); people read the Alberta clock (UTC-6 since Nov 2026)
  const clock = mstMs => new Date(mstMs + 7 * 36e5).toLocaleString("en-CA", { timeZone: tz(), month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  function spark(a) {
    const pts = a.map((v, i) => [i, v]).filter(p => p[1] != null);
    if (pts.length < 2) return "";
    const w = 110, h = 26, lo = Math.min(...pts.map(p => p[1])), hi = Math.max(...pts.map(p => p[1])), r = hi - lo || 1;
    const X = i => 3 + i * (w - 6) / (a.length - 1), Y = v => h - 4 - (v - lo) * (h - 8) / r;
    const d = pts.map((p, j) => (j ? "L" : "M") + X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1)).join("");
    const dot = (p, c) => `<circle cx="${X(p[0]).toFixed(1)}" cy="${Y(p[1]).toFixed(1)}" r="2.3" fill="${c}"/>`;
    const pl = pts.find(p => p[1] === lo), ph = [...pts].reverse().find(p => p[1] === hi), last = pts[pts.length - 1];
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="last 24 hours"><path d="${d}" fill="none" stroke="#5b6672" stroke-width="1.4"/>` +
      `${dot(pl, "#2c7fb8")}${dot(ph, "#c1121f")}${dot(last, "#1d2733")}</svg>`;
  }
  function dial(name, val, max, obj) {
    const S = 88, c = S / 2, r = S / 2 - 7;
    const pt = (f, rr) => { const a = (-135 + 270 * Math.min(1, Math.max(0, f))) * Math.PI / 180; return [(c + rr * Math.sin(a)).toFixed(1), (c - rr * Math.cos(a)).toFixed(1)]; };
    const arc = (a, b, col) => { const [x0, y0] = pt(a, r), [x1, y1] = pt(b, r); return `<path d="M${x0},${y0} A${r},${r} 0 ${(b - a) * 270 > 180 ? 1 : 0} 1 ${x1},${y1}" stroke="${col}" stroke-width="8" fill="none"/>`; };
    let bands = arc(0, 1, "#1976d2");
    if (obj) { const g = obj / max, [a0, b0] = pt(g, r - 6), [a1, b1] = pt(g, r + 6);
      bands = arc(0, .5 * g, "#00c853") + arc(.5 * g, g, "#ffd600") + arc(g, 1, "#d50000") + `<line x1="${a0}" y1="${b0}" x2="${a1}" y2="${b1}" stroke="#1d2733" stroke-width="2.5"/>`; }
    const [nx, ny] = pt((val ?? 0) / max, r - 10);
    const needle = val == null ? "" : `<line x1="${c}" y1="${c}" x2="${nx}" y2="${ny}" stroke="#1d2733" stroke-width="3" stroke-linecap="round"/><circle cx="${c}" cy="${c}" r="4" fill="#1d2733"/>`;
    const [lx, ly] = pt(0, r + 1), [hx, hy] = pt(1, r + 1);
    return `<svg viewBox="0 0 ${S} ${S - 8}" role="img" aria-label="${esc(name)}: ${val ?? "no reading"} on a scale of 0 to ${max}">${bands}${needle}` +
      `<text x="${lx}" y="${+ly + 9}" text-anchor="middle">0</text><text x="${hx}" y="${+hy + 9}" text-anchor="middle">${max}</text></svg>`;
  }
  // feed names -> sheet keys (same list as build_station_live.py PMAP)
  const PMAP = { "Fine Particulate Matter": "PM25", "Nitrogen Dioxide": "NO2", "Sulphur Dioxide": "SO2", "Ozone": "O3",
    "Outdoor Temperature": "TEMP", "Wind Speed": "WS", "Wind Direction": "WD", "Hydrogen Sulphide": "H2S",
    "Total Reduced Sulphur": "TRS", "Relative Humidity": "RH", "Carbon Monoxide": "CO", "Total Hydrocarbons": "THC",
    "Methane": "CH4", "Non-methane Hydrocarbons": "NMHC", "Nitric Oxide": "NO", "Total Oxides of Nitrogen": "NOX", "AQHI": "AQHI" };
  const CLAMP = new Set(["PM25", "O3", "NO2", "NO", "NOX", "SO2", "H2S", "TRS", "CO", "THC", "CH4", "NMHC"]);
  // the map's own station data (js/data.js, refreshed every 10 min): the same rows, AQHI and time as its popup
  const mapSt = n => (window.AppData && window.AppData.stations || []).find(x => (x.stationName || x.StationName) === n) || null;
  function mapAqhi(st) {   // same rules as render.js: our own MDS-based AQHI when the government's is late, grey when stale
    const rows = st.rows || [], r = rows.find(x => x.ParameterName === "AQHI"), ov = st.aqhi_override;
    let v = r && r.Value !== null && r.Value !== "" && isFinite(r.Value) ? Number(r.Value) : NaN, grey = false, note = "";
    const t = x => new Date(x).toLocaleString("en-CA", { timeZone: tz(), weekday: "short", hour: "numeric", minute: "2-digit" });
    if (ov && Number.isFinite(ov.aqhi)) {
      v = ov.aqhi;
      note = `AQHI from our own station data at ${t(ov.time)}. The government feed is delayed${r ? ` (last update ${t(r.ReadingDate)})` : ""}.`;
    } else if (st.aqhi_stale && Number.isFinite(v) && v >= 1) {
      grey = true; note = `Shown in grey: the government AQHI last updated ${t(r.ReadingDate)}, over 3 hours ago.`;
    }
    return { v: Number.isFinite(v) && v >= 1 ? v : null, grey, note };
  }
  async function drawNow() {
    const box = $("sy-now");
    await loadLive();
    const name = cur.st, ls = liveSt(name), ms = mapSt(name);
    $("sy-sub").innerHTML = "";
    if ((!ls || !liveDoc.last) && !ms) {
      box.innerHTML = `<p>${esc(nice(name))} is not on Alberta&rsquo;s live feed now, so there are no current readings. ` +
        `Its ${YEAR} record is in the Calendar and Trends tabs.</p>`;
      return;
    }
    // hourly axis in fixed MST, hour ending (live.json's clock); the map's newest hour is laid on top so the two agree
    const h0 = liveDoc && liveDoc.h0 ? Date.parse(liveDoc.h0 + ":00Z") : null;
    let L = h0 != null && liveDoc.last ? Math.round((Date.parse(liveDoc.last + ":00Z") - h0) / 36e5) : null;
    const H = {};
    if (ls) Object.keys(ls.h).forEach(k => { H[k] = ls.h[k].slice(); });
    let latestMs = null;
    (ms && ms.rows || []).forEach(r => {
      const k = PMAP[r.ParameterName], t = new Date(r.ReadingDate).getTime();
      if (!k || r.Value === null || r.Value === "" || !isFinite(r.Value) || !isFinite(t) || Number(r.Value) === -10) return;
      if (latestMs == null || t > latestMs) latestMs = t;
      if (h0 == null) return;
      const i = Math.round((t - 7 * 36e5 - h0) / 36e5);
      if (i < 0) return;
      let v = Number(r.Value); if (CLAMP.has(k)) v = Math.max(0, v); if (k === "RH") v = Math.min(100, v);
      (H[k] = H[k] || [])[i] = v;
      if (L == null || i > L) L = i;
    });
    if (L == null) L = 0;
    const win = k => { const a = H[k] || []; return Array.from({ length: 24 }, (_, j) => { const v = a[L - 23 + j]; return v == null ? null : v; }); };
    const lastI = a => { for (let j = a.length - 1; j >= 0; j--) if (a[j] != null) return j; return -1; };
    const stats = a => { const v = a.filter(x => x != null); return v.length ? { n: v.length, mean: v.reduce((p, q) => p + q, 0) / v.length, lo: Math.min(...v), hi: Math.max(...v) } : null; };
    const u = k => UNIT[k] ? ` <span class="small">${UNIT[k]}</span>` : "";
    const hourAt = i => h0 + i * 36e5 + 7 * 36e5;   // real UTC ms of an hour ending
    const row = k => {
      const a = win(k), j = lastI(a), st = stats(a);
      if (j < 0) return "";
      const now = j >= 21 ? `<b>${fv(k, a[j])}</b>${u(k)}${j < 23 ? ` <span class="small">(hour ending ${clock(hourAt(L - 23 + j) - 7 * 36e5)})</span>` : ""}`
        : `<span class="nr">not reporting</span>`;
      if (!NOW_ROWS)
        return `<tr><td>${LAB[k]}</td><td>${now}</td><td>${fv(k, st.mean)}</td><td>${fv(k, st.lo)} to ${fv(k, st.hi)}</td><td>${spark(a)}</td></tr>`;
      // limit in words + dial on the same row
      let lim = "", dl = "";
      if (DIAL[k]) {
        const [, obj, what] = DIAL[k], max = obj ? obj * 2 : NO_OBJ_MAX[k] || 100, val = j >= 21 ? a[j] : null;
        lim = obj ? `<span class="small">Alberta ${what}</span> <br><b>${obj} ${UNIT[k]}</b>` : `<span class="small">No Alberta objective or guideline</span>`;
        dl = dial(LAB[k], val, max, obj);
      }
      return `<tr class="dr"><td>${LAB[k]}</td><td>${now}</td><td>${fv(k, st.mean)}</td><td>${fv(k, st.lo)} to ${fv(k, st.hi)}</td>` +
        `<td class="lim">${lim}</td><td>${spark(a)}</td><td class="dl">${dl}</td></tr>`;
    };
    const air = AIRK.map(row).filter(Boolean), met = METK.map(row).filter(Boolean);
    const wd = win("WD"), wj = lastI(wd);
    if (wj >= 21) met.push(NOW_ROWS ? `<tr class="dr"><td>Wind direction</td><td><b>from ${s16(wd[wj])}</b></td><td></td><td></td><td></td><td></td><td></td></tr>`
      : `<tr><td>Wind direction</td><td><b>from ${s16(wd[wj])}</b></td><td>&ndash;</td><td>&ndash;</td><td></td></tr>`);

    // ---- top: AQHI front and centre (same value, colour, wording and time as the map's popup) ----
    let aq = ms ? mapAqhi(ms) : { v: null, grey: false, note: "" };
    if (aq.v == null && ls && ls.af) { const off = liveDoc.n - ls.af.length; for (let j = L; j >= L - 2 && aq.v == null; j--) { const v = ls.af[j - off]; if (v != null) aq.v = v; } }
    const aqTxt = aq.v == null ? "&ndash;" : aq.v > 10 ? "10+" : Math.round(aq.v);
    const aqCol = aq.v == null ? "#9e9e9e" : aq.grey ? "#bdbdbd" : window.getAQHIColor ? window.getAQHIColor(aq.v > 10 ? "10+" : Math.round(aq.v)) : "#888";
    const ink = aq.v == null || aq.grey ? "#1d2733" : aqhiInk(Math.min(11, Math.round(aq.v)));
    const hm = aq.v != null && window.getAQHIHealthMessage ? window.getAQHIHealthMessage(aq.v > 10 ? "10+" : aq.v) : null;
    const when = latestMs != null && window.formatHourRange ? window.formatHourRange(new Date(latestMs))
      : h0 != null ? `hour ending ${clock(hourAt(L) - 7 * 36e5)}` : "";
    // the map's photo list says "Wagner" for Wagner2
    const photo = window.stationImages && (window.stationImages[name] || window.stationImages[name.replace(/\d+$/, "")]);
    const hasDna = !!(window.renderDNAChartInto && ms && ["Nitrogen Dioxide", "Ozone", "Fine Particulate Matter"]
      .every(p => (ms.rows || []).some(r => r.ParameterName === p && r.Value !== null && r.Value !== "" && isFinite(r.Value))));
    const fx = window.inSmokeSeason && window.inSmokeSeason() ? window.stationSmokeForecast && window.stationSmokeForecast[name] : null;
    // hour-by-hour AQHI strip: Alberta's own AQHI (af, last 48 h of live.json), the map's value for the newest hour;
    // the row is right-aligned and clipped, so it shows as many recent hours as fit the width
    const afOff = ls && ls.af ? liveDoc.n - ls.af.length : 0;
    const aqAt = i => i === L && aq.v != null ? aq.v
      : ls && ls.af && ls.af[i - afOff] != null ? ls.af[i - afOff] : (H.AQHI || [])[i] != null ? H.AQHI[i] : null;
    const hrFmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz(), hour: "numeric", hour12: true });
    const hrLab = ms => { const p = hrFmt.formatToParts(new Date(ms));
      const hh = (p.find(x => x.type === "hour") || {}).value, ap = ((p.find(x => x.type === "dayPeriod") || {}).value || "").replace(/\./g, "");
      return hh + (ap ? " " + ap : ""); };
    let strip = "";
    if (h0 != null) {
      const cells = []; let any = false;
      for (let i = L - 23; i <= L; i++) {
        const v = aqAt(i), t = hourAt(i), lab = hrLab(t), hh = +(hrFmt.formatToParts(new Date(t)).find(x => x.type === "hour") || {}).value;
        if (v != null) any = true;
        const tip = `Hour ending ${clock(t - 7 * 36e5)}: ${v == null ? "no AQHI" : "AQHI " + (v > 10 ? "10+" : Math.round(v))}`;
        cells.push(`<span class="aqh${i === L ? " now" : ""}" title="${tip}"><i style="${v == null ? "background:#eef1f4;color:#9aa4ae" : cellStyle(OPTS[0], v)}">${v == null ? "&ndash;" : v > 10 ? "10+" : Math.round(v)}</i>` +
          `<em>${(hh % 3 === 0 && i <= L - 2) || i === L ? lab : ""}</em></span>`);
      }
      if (any) strip = `<div class="aqstrip" aria-label="AQHI hour by hour, newest on the right">${cells.reverse().join("")}</div>`;
    }
    const top =
      `<div class="aqhero"><div class="aqbig" style="background:${aqCol};color:${ink}">${aqTxt}<small>AQHI</small></div>` +
      `<div class="aqtxt"><div class="aqrisk">${hm ? hm.risk : aq.v == null ? "No AQHI right now" : ""}</div>` +
      `<div class="aqwhen">${esc(when)} &middot; hourly average</div>` +
      (hm ? `<div class="aqmsg"><b>General population:</b> ${hm.general}<br><b>At-risk population:</b> ${hm.atRisk}</div>` : "") +
      (aq.note ? `<div class="aqnote">${esc(aq.note)}</div>` : "") +
      (strip ? `<div class="aqstriph">AQHI hour by hour</div>` + strip : "") + `</div></div>` +
      ((hasDna || photo || fx) ? `<div class="aqside">` +
        (hasDna ? `<div class="aqcard"><div id="sy-dna"></div><p class="fine">Each pollutant&rsquo;s share of the AQHI this hour.</p></div>` : "") +
        (photo ? `<div class="aqcard"><img src="${esc(photo)}" alt="${esc(nice(name))} station"></div>` : "") +
        (fx ? `<div class="aqcard"><b>Smoke forecast (PM2.5, &micro;g/m&sup3;)</b><table class="nowt"><tr>${["now", "6h", "12h", "24h"].map(x => `<th>${x === "now" ? "Now" : "+" + x}</th>`).join("")}</tr>` +
          `<tr>${["now", "6h", "12h", "24h"].map(x => `<td>${fx[x] != null ? fx[x] : "&mdash;"}</td>`).join("")}</tr></table></div>` : "") +
        `</div>` : "");

    const gauges = Object.keys(DIAL).filter(k => (H[k] || []).some(v => v != null)).map(k => {
      const [hrs, obj, what] = DIAL[k], a = win(k), max = obj ? obj * 2 : NO_OBJ_MAX[k] || 100;
      let val = null;
      if (hrs === 24) { const st = stats(a); val = st && st.n >= 18 ? rnd(k, st.mean) : null; }
      else { const j = lastI(a); val = j >= 21 ? a[j] : null; }
      const lab = obj ? `${hrs === 24 ? "24-hour average" : "latest hour"} &middot; Alberta ${what}: ${obj} ${UNIT[k]}` : "latest hour &middot; no Alberta objective or guideline";
      return `<div class="gg" title="${LAB[k]}">${dial(LAB[k], val, max, obj)}${LAB[k]}<b>${val == null ? "&ndash;" : fv(k, val)} ${val == null ? "" : UNIT[k]}</b><span>${lab}</span></div>`;
    }).join("");
    const dialNote = `Dials: the needle shows the latest hour against the Alberta objective or guideline that applies. ` +
      `Green is up to half the limit, yellow up to the limit (the dark tick), red above the limit. ` +
      `A blue dial means Alberta has no objective or guideline for it. TRS is shown against its 30-minute guideline. ` +
      `These are live readings, not yet validated.`;
    const trendNote = `Trend lines: <span style="color:#2c7fb8">&#9679;</span> lowest hour, <span style="color:#c1121f">&#9679;</span> highest hour, ` +
      `<span style="color:#1d2733">&#9679;</span> latest. &ldquo;Not reporting&rdquo;: no reading in the last 3 hours. ` +
      `Live readings from Alberta&rsquo;s feed, not yet validated. For the whole year, see the Calendar and Trends tabs.`;
    if (NOW_ROWS) {
      box.innerHTML = `<div class="aqtop">${top}</div><h3 class="nowh">Last 24 hours</h3>` +
        `<div class="tw"><table class="nowt rows"><tr class="hd"><th>Measure</th><th>Now</th><th>24 h average</th><th>24 h low to high</th>` +
        `<th>Alberta limit</th><th>Last 24 hours</th><th>Latest hour vs. limit</th></tr>` +
        air.join("") + (met.length ? `<tr><th class="sect" colspan="7">Weather at this station</th></tr>` + met.join("") : "") + `</table></div>` +
        (met.length ? "" : `<p class="fine">This station does not measure weather.</p>`) +
        `<p class="fine">${trendNote}</p><p class="fine">${dialNote}</p>`;
      if (hasDna) { try { window.renderDNAChartInto("sy-dna", ms.rows, aq.v); } catch (e) { console.warn("station_year DNA chart:", e); } }
      return;
    }
    box.innerHTML = `<div class="aqtop">${top}</div>` +
      `<h3 class="nowh">Last 24 hours</h3>` +
      `<div class="nowgrid"><div><div class="tw"><table class="nowt"><tr><th>Measure</th><th>Now</th><th>24 h average</th><th>24 h low to high</th><th>Last 24 hours</th></tr>` +
      air.join("") + (met.length ? `<tr><th class="sect" colspan="5">Weather at this station</th></tr>` + met.join("") : "") + `</table></div>` +
      (met.length ? "" : `<p class="fine">This station does not measure weather.</p>`) +
      `<p class="fine">Trend lines: <span style="color:#2c7fb8">&#9679;</span> lowest hour, <span style="color:#c1121f">&#9679;</span> highest hour, ` +
      `<span style="color:#1d2733">&#9679;</span> latest. &ldquo;Not reporting&rdquo;: no reading in the last 3 hours. ` +
      `Live readings from Alberta&rsquo;s feed, not yet validated. For the whole year, see the Calendar and Trends tabs.</p></div>` +
      `<div>${gauges ? `<div class="gauges">${gauges}</div><p class="fine">Dials: the needle shows the latest hour against the Alberta objective or guideline that applies. ` +
        `Green is up to half the limit, yellow up to the limit (the dark tick), red above the limit. ` +
        `A blue dial means Alberta has no objective or guideline for it. TRS is shown against its 30-minute guideline. ` +
        `These are live readings, not yet validated.</p>` : ""}</div></div>`;
    if (hasDna) { try { window.renderDNAChartInto("sy-dna", ms.rows, aq.v); } catch (e) { console.warn("station_year DNA chart:", e); } }
  }

  // ---------- trends + station comparison (Plotly; series loaded per station on demand) ----------
  const LAB = { AQHI: "AQHI", PM25: "PM2.5", O3: "O₃", NO2: "NO₂", NO: "NO", NOX: "NOx", SO2: "SO₂", H2S: "H₂S", TRS: "TRS", CO: "CO",
    THC: "THC", CH4: "CH₄", NMHC: "NMHC", TEMP: "Temperature", RH: "Humidity", WS: "Wind speed", WD: "Wind direction" };
  const UNIT = { AQHI: "", PM25: "µg/m³", O3: "ppb", NO2: "ppb", NO: "ppb", NOX: "ppb", SO2: "ppb", H2S: "ppb", TRS: "ppb", CO: "ppm",
    THC: "ppm", CH4: "ppm", NMHC: "ppm", TEMP: "°C", RH: "%", WS: "km/h", WD: "degrees" };
  const KORDER = ["AQHI", "PM25", "O3", "NO2", "NO", "NOX", "SO2", "H2S", "TRS", "CO", "THC", "CH4", "NMHC", "TEMP", "RH", "WS", "WD"];
  const DP2 = new Set(["CO", "THC", "CH4", "NMHC"]);
  const axisKey = k => UNIT[k] || LAB[k];
  const LIM = {
    "30": { TRS: [5, "AAAQG", "30-minute guideline"] },
    "1": { PM25: [80, "AAAQG", "1-hour guideline"], O3: [76, "AAAQO", "1-hour objective"], NO2: [159, "AAAQO", "1-hour objective"],
      SO2: [172, "AAAQO", "1-hour objective"], H2S: [10, "AAAQO", "1-hour objective"], CO: [13, "AAAQO", "1-hour objective"] },
    "24": { PM25: [29, "AAAQO", "24-hour objective"], SO2: [48, "AAAQO", "24-hour objective"], H2S: [3, "AAAQO", "24-hour objective"] }
  };
  // station colours: 12 distinct (Tableau 10 + 2), given in the data file's station order
  const PAL = ["#1f77b4", "#ff7f0e", "#2ca02c", "#d62728", "#9467bd", "#8c564b", "#e377c2", "#17becf", "#bcbd22", "#7f7f7f", "#393b79", "#ad494a"];
  const SCOL = Object.assign({}, CFG0.colours || {});
  const TCOL = ["#1f5fbf", "#d1495b", "#2a9d8f", "#e9a03b", "#6a4c93", "#5c6b73"];
  const PCFG = { responsive: true, displaylogo: false, modeBarButtonsToRemove: ["lasso2d", "select2d", "autoScale2d"] };
  const pad = n => String(n).padStart(2, "0");
  const tsStr = ms => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
  const niceT = ms => { const d = new Date(ms); return `${MON[d.getUTCMonth()]} ${d.getUTCDate()}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
  const niceD = j => { const d = new Date(Date.UTC(YEAR, 0, 1) + j * 864e5); return `${MON[d.getUTCMonth()]} ${d.getUTCDate()}`; };
  const rnd = (k, v) => +v.toFixed(DP2.has(k) ? 2 : 1);
  const fv = (k, v) => v == null || !isFinite(v) ? "–" : k === "AQHI" ? (v > 10 ? "10+" : (Math.round(v * 10) / 10).toString()) : rnd(k, v).toString();
  const t0of = sd => Date.parse(sd.h0 + ":00Z");

  const serP = {};
  function loadSer(name) {
    const key = calDoc.stations[name].key;
    return serP[key] = serP[key] || Promise.all([
        fetch(`${BASE}${key}.json?b=${encodeURIComponent(calDoc.built)}`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
        loadLive()])
      .then(([sd, lv]) => mergeLive(sd, lv))
      .catch(e => { delete serP[key]; throw e; });
  }
  function mergeLive(sd, lv) {
    const ls = lv && lv.stations && lv.stations[sd.name];
    if (!ls) return sd;
    const lt0 = Date.parse(lv.h0 + ":00Z"), off = Math.round((lt0 - t0of(sd)) / 36e5);
    if (off < 0) return sd;
    // the station's own first live hour: its validated record may end before the network's ("thru")
    const own = Math.max(off, Math.round((Date.parse((ls.from || lv.from) + "T01:00Z") - t0of(sd)) / 36e5));
    const n = Math.max(sd.n, off + lv.n), h = {};
    new Set([...Object.keys(sd.h), ...Object.keys(ls.h)]).forEach(k => {
      const a = (sd.h[k] || []).slice(0, own), b = ls.h[k] || [];
      while (a.length < own) a.push(null);
      for (let j = own; j < n; j++) a.push(b[j - off] != null ? b[j - off] : null);
      h[k] = a;
    });
    return Object.assign({}, sd, { h, n, vn: own, liveFrom: t0of(sd) + (own - 1) * 36e5 });
  }
  function shadeLive(L, sds, avg, fromNet) {
    const ss = sds.filter(x => x && x.liveFrom);
    if (avg === "30" || !ss.length || !liveEndMs()) return "";
    const net0 = Date.parse(calDoc.through + "T00:00Z") + 864e5;
    const x0 = tsStr(fromNet ? Math.max(net0, Math.min(...ss.map(x => x.liveFrom))) : Math.min(...ss.map(x => x.liveFrom))), x1 = tsStr(liveEndMs());
    L.shapes = (L.shapes || []).concat([{ type: "rect", xref: "x", yref: "paper", x0, x1, y0: 0, y1: 1, layer: "below",
      fillcolor: "rgba(224,161,0,0.13)", line: { width: 0 } }]);
    L.annotations = (L.annotations || []).concat([{ xref: "x", x: x0, xanchor: "left", yref: "paper", y: 1, yanchor: "top", showarrow: false,
      text: " Live, not yet validated", font: { size: 11, color: "#8a6100" } }]);
    const early = fromNet ? earlyText(ss.map(x => x.name)) : "";
    return "Shaded part: live readings from Alberta's feed, not yet validated." +
      (early ? ` Validated data ends earlier at: ${early}; after that the line is live readings too.` : "");
  }
  function dailyMeans(a, k) {
    const out = [];
    for (let d = 0; d * 24 < a.length; d++) {
      const s = a.slice(d * 24, d * 24 + 24).filter(v => v != null);
      if (s.length < 18) { out.push(null); continue; }
      if (k === "WD") {
        let x = 0, y = 0;
        s.forEach(v => { x += Math.sin(v * Math.PI / 180); y += Math.cos(v * Math.PI / 180); });
        out.push(Math.round((Math.atan2(x, y) * 180 / Math.PI + 360) % 360));
      } else out.push(rnd(k, s.reduce((p, q) => p + q, 0) / s.length));
    }
    return out;
  }
  function series(sd, k, avg) {
    if (avg === "30") {
      const a = sd.m30 && sd.m30[k]; if (!a) return null;
      const t = Date.parse(sd.m30_0 + ":00Z");
      return { x: a.map((_, i) => tsStr(t + i * 18e5)), y: a };
    }
    const a = sd.h[k]; if (!a) return null;
    if (avg === "1") { const t = t0of(sd); return { x: a.map((_, i) => tsStr(t + i * 36e5)), y: a }; }
    const y = dailyMeans(a, k);
    return { x: y.map((_, d) => new Date(Date.UTC(YEAR, 0, 1) + d * 864e5).toISOString().slice(0, 10)), y };
  }
  function trace(name, k, s, color, yaxis) {
    let y = s.y, text;
    if (k === "AQHI") { text = y.map(v => v == null ? "" : v > 10 ? "10+" : String(Math.round(v))); y = y.map(v => v == null ? null : Math.min(v, 11)); }
    const u = k === "WD" ? "°" : UNIT[k] ? " " + UNIT[k] : "";
    return { type: "scattergl", mode: k === "WD" ? "markers" : "lines", x: s.x, y, yaxis, name, text,
      line: { color, width: 1.3 }, marker: { color, size: 3 }, connectgaps: false,
      hovertemplate: (text ? "%{text}" : "%{y}") + u + "<extra></extra>" };
  }
  function layout(avg, units, xr) {
    const L = {
      height: 440, margin: { l: 58, r: units.length > 1 ? 62 : 18, t: 38, b: 40 }, hovermode: "x unified", showlegend: true,
      legend: { orientation: "h", x: 0, y: -0.1, yanchor: "top", font: { size: 12 } },
      font: { family: "system-ui, -apple-system, Segoe UI, sans-serif", size: 12, color: "#1d2733" },
      xaxis: { type: "date", range: xr, hoverformat: avg === "24" ? "%a %b %d" : "%a %b %d, %H:%M",
        rangeselector: { x: 0, y: 1.02, yanchor: "bottom", buttons: [
          { count: 7, label: "1 week", step: "day", stepmode: "backward" },
          { count: 1, label: "1 month", step: "month", stepmode: "backward" },
          { count: 3, label: "3 months", step: "month", stepmode: "backward" },
          { step: "all", label: "All" }] } },
      yaxis: { title: { text: units[0] || "" }, zeroline: false }
    };
    if (units[1]) L.yaxis2 = { title: { text: units[1] }, overlaying: "y", side: "right", showgrid: false, zeroline: false };
    [["yaxis", 0], ["yaxis2", 1]].forEach(([ax, i]) => { if (units[i] === "degrees") Object.assign(L[ax], { range: [0, 360], dtick: 90 }); });
    return L;
  }
  function addLimit(L, avg, k, yref, ymax, noLabel) {
    const lim = (LIM[avg] || {})[k];
    if (!lim) return "";
    if (!(ymax >= lim[0] * 0.4)) return `Alberta ${lim[2]} (${lim[0]} ${UNIT[k]}, ${lim[1]}) is far above these values, so it is not drawn.`;
    L.shapes = (L.shapes || []).concat([{ type: "line", xref: "paper", x0: 0, x1: 1, yref, y0: lim[0], y1: lim[0], line: { color: "#c1121f", width: 1.5, dash: "dash" } }]);
    if (!noLabel) L.annotations = (L.annotations || []).concat([{ xref: "paper", x: 0.005, xanchor: "left", yref, y: lim[0], yanchor: "bottom", showarrow: false,
      text: `Alberta ${lim[2]}: ${lim[0]} ${UNIT[k]} (${lim[1]})`, font: { color: "#c1121f", size: 11 } }]);
    return "";
  }
  function stackIt(L, traces, meta, plotEl, avg, perPx, sameScale) {
    const n = traces.length;
    delete L.yaxis2; L.shapes = []; L.annotations = [];
    if (!n) return "";
    const gap = n > 1 ? Math.min(0.08, 0.3 / (n - 1)) : 0, h = (1 - gap * (n - 1)) / n;
    const notes = [];
    traces.forEach((t, i) => {
      const id = i ? "y" + (i + 1) : "y", key = i ? "yaxis" + (i + 1) : "yaxis", top = 1 - i * (h + gap);
      L[key] = { domain: [Math.max(0, top - h), top], anchor: "x", zeroline: false, title: { text: meta[i].unit || "", font: { size: 11 } } };
      if (meta[i].unit === "degrees") Object.assign(L[key], { range: [0, 360], dtick: 90 });
      else if (i && sameScale) L[key].matches = "y";
      t.yaxis = id;
      L.annotations.push({ xref: "paper", x: 1, xanchor: "right", yref: "paper", y: top, yanchor: "bottom", showarrow: false,
        text: `<b>${esc(t.name)}</b>`, font: { size: 11, color: t.line.color } });
      const nt = addLimit(L, avg, meta[i].k, id, maxOf([t]), L.shapes.some(x => x.y0 === ((LIM[avg] || {})[meta[i].k] || [])[0]));
      if (nt && !notes.includes(nt)) notes.push(nt);
    });
    Object.assign(L.xaxis, { anchor: n > 1 ? "y" + n : "y", showspikes: true, spikemode: "across", spikethickness: 1, spikecolor: "#888", spikedash: "solid" });
    L.showlegend = false;
    L.margin.r = 18; L.margin.b = 30;
    L.height = Math.max(440, 70 + n * perPx);
    plotEl.style.height = L.height + "px";
    return notes.join(" ");
  }
  const maxOf = traces => traces.reduce((m, t) => Math.max(m, ...t.y.filter(v => v != null)), -Infinity);
  function rangeFor(avg) {
    const vEnd = Date.parse(calDoc.through + "T00:00Z") + 864e5;
    const end = avg !== "30" && liveEndMs() ? Math.max(vEnd, liveEndMs()) : vEnd;
    if (avg === "1" || avg === "30") return [tsStr(end - 61 * 864e5), tsStr(end)];
    return [`${YEAR}-01-01`, tsStr(end)];
  }
  function segSet(id, val, fn) {
    document.querySelectorAll(`#${id} button`).forEach(b => { b.setAttribute("aria-pressed", b.dataset.a === val); b.onclick = () => fn(b.dataset.a); });
  }
  function plotMsg(el, text) { if (window.Plotly) Plotly.purge(el); el.innerHTML = `<p>${text}</p>`; }
  const liveSentence = () => liveN() ? `After that, the ${liveN()} stations on Alberta&rsquo;s feed show live readings (shaded; not yet validated). ` : "";

  const trend = { avg: "1", lines: [], view: "over" };
  const keysOf = n => KORDER.filter(k => (calDoc.stations[n].keys || []).includes(k));

  async function drawTrend() {
    $("sy-sub").innerHTML = `Validated data, Jan 1 to ${throughText(calDoc)}. ` + liveSentence() +
      `Pick the averaging time, then add lines from this station or any other ${NET ? NET + " " : ""}station to compare them on one chart.`;
    segSet("sy-tavg", trend.avg, a => { trend.avg = a; drawTrend(); });
    segSet("sy-tview", trend.view, v => {
      if (v === "over" && new Set(trend.lines.map(x => axisKey(x.k))).size > 2) {
        $("sy-tmsg").textContent = "Overlaid can show two kinds of units at once (one on each side). Remove a line first, or keep it stacked.";
        return;
      }
      trend.view = v; drawTrend();
    });
    const linesEl = $("sy-lines");
    linesEl.innerHTML = trend.lines.map((l, i) => `<span class="chip" style="border-color:${TCOL[i]}">${esc(nice(l.st))} · ${LAB[l.k]}` +
      (trend.lines.length > 1 ? `<button type="button" data-i="${i}" aria-label="Remove this line">&times;</button>` : `<span style="width:6px"></span>`) + `</span>`).join("");
    linesEl.querySelectorAll("button").forEach(b => b.onclick = () => { trend.lines.splice(+b.dataset.i, 1); drawTrend(); });

    const ast = $("sy-ast"), ak = $("sy-ak"), msg = $("sy-tmsg");
    if (!ast.options.length) {
      ast.innerHTML = ORDER.map(n => `<option value="${esc(n)}">${esc(nice(n))}</option>`).join("");
      ast.value = cur.st;
    }
    const fillK = () => { const keep = ak.value; ak.innerHTML = keysOf(ast.value).map(k => `<option value="${k}">${LAB[k]}</option>`).join(""); if ([...ak.options].some(o => o.value === keep)) ak.value = keep; };
    ast.onchange = fillK; fillK();
    $("sy-add").onclick = () => {
      const l = { st: ast.value, k: ak.value };
      if (trend.lines.some(x => x.st === l.st && x.k === l.k)) { msg.textContent = "That line is already on the chart."; return; }
      if (trend.lines.length >= 6) { msg.textContent = "Up to 6 lines at once. Remove one first."; return; }
      if (trend.view === "over" && new Set(trend.lines.map(x => axisKey(x.k)).concat(axisKey(l.k))).size > 2) {
        msg.textContent = "Overlaid can show two kinds of units at once (one on each side). Switch to Stacked, or remove a line first."; return;
      }
      trend.lines.push(l); drawTrend();
    };

    msg.textContent = "";
    const plot = $("sy-plot");
    if (!window.Plotly) { plotMsg(plot, "The chart tool didn't load. Reload the page and try again."); return; }
    let sds;
    try { sds = await Promise.all(trend.lines.map(l => loadSer(l.st))); } catch (e) { plotMsg(plot, "Couldn't load the data. Try again in a minute."); return; }
    if (cur.tab !== "trend") return;
    if (plot.querySelector("p")) plot.innerHTML = "";
    const units = [...new Set(trend.lines.map(l => axisKey(l.k)))];
    const traces = [], missing = [], meta = [];
    trend.lines.forEach((l, i) => {
      const s = series(sds[i], l.k, trend.avg);
      if (!s) { missing.push(`${nice(l.st)} ${LAB[l.k]}`); return; }
      traces.push(trace(`${nice(l.st)} · ${LAB[l.k]}`, l.k, s, TCOL[i], units.indexOf(axisKey(l.k)) === 1 ? "y2" : "y"));
      meta.push({ k: l.k, unit: axisKey(l.k) });
    });
    const L = layout(trend.avg, trend.view === "stack" ? [] : units, rangeFor(trend.avg));
    const ks = [...new Set(trend.lines.map(l => l.k))];
    plot.style.height = "";
    let note = trend.view === "stack" ? stackIt(L, traces, meta, plot, trend.avg, 150, false)
      : ks.length === 1 && traces.length ? addLimit(L, trend.avg, ks[0], "y", maxOf(traces)) : "";
    note = [note, shadeLive(L, trend.lines.map((l, i) => sds[i]), trend.avg)].filter(Boolean).join(" ");
    if (missing.length) note = (trend.avg === "30" ? "No 30-minute data for: " : "No data for: ") + missing.join(", ") + ". " + note;
    msg.textContent = note;
    Plotly.react(plot, traces, L, PCFG);
  }

  // comparison: with 12 stations the chart gets busy, so stations can be switched off (chips above the chart)
  const cmp = { k: "PM25", avg: "1", per: "year", view: "over", off: new Set() };
  async function drawCmp() {
    const st = calDoc.stations;
    const keys = KORDER.filter(k => k !== "WD" && ORDER.filter(n => (st[n].keys || []).includes(k)).length >= 2);
    if (!keys.includes(cmp.k)) cmp.k = keys.includes("PM25") ? "PM25" : keys[0];
    const ck = $("sy-ck");
    ck.innerHTML = keys.map(k => `<option value="${k}"${k === cmp.k ? " selected" : ""}>${LAB[k]}${UNIT[k] ? " (" + UNIT[k] + ")" : ""}</option>`).join("");
    ck.onchange = () => { cmp.k = ck.value; drawCmp(); };
    const tm = +calDoc.through.split("-")[1];
    const per = $("sy-cper");
    const lm = liveEndMs() ? new Date(liveEndMs() - 36e5).getUTCMonth() : -1;
    per.innerHTML = `<option value="year">${YEAR} so far</option>` + Array.from({ length: tm }, (_, m) => `<option value="${m}">${MONTH[m]}</option>`).join("") +
      Array.from({ length: Math.max(0, lm - tm + 1) }, (_, i) => `<option value="${tm + i}">${MONTH[tm + i]} (live, not yet validated)</option>`).join("");
    per.value = cmp.per; per.onchange = () => { cmp.per = per.value; drawCmp(); };
    segSet("sy-cavg", cmp.avg, a => { cmp.avg = a; drawCmp(); });
    segSet("sy-cview", cmp.view, v => { cmp.view = v; drawCmp(); });
    const k = cmp.k, all = ORDER.filter(n => (st[n].keys || []).includes(k)), names = all.filter(n => !cmp.off.has(n));
    $("sy-sub").innerHTML = `${LAB[k]} at the ${all.length} ${NET ? NET + " " : ""}stations that measure it. Validated data, Jan 1 to ${throughText(calDoc)}` +
      (liveN() ? `; after that, live readings (shaded; not yet validated) for the stations on Alberta&rsquo;s feed. ` : ". ") +
      `Tap a station below to take it off the chart or put it back. Stacked: one panel per station, all on the same scale.`;
    const cst = $("sy-cst");
    cst.innerHTML = all.map(n => `<button type="button" class="chip" data-n="${esc(n)}" aria-pressed="${!cmp.off.has(n)}" ` +
      `style="border-color:${SCOL[n]};${cmp.off.has(n) ? "opacity:.45;text-decoration:line-through;" : ""}background:#fff;cursor:pointer;padding:2px 10px">` +
      `<i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${SCOL[n]}"></i>${esc(nice(n))}</button>`).join("");
    cst.querySelectorAll("button").forEach(b => b.onclick = () => {
      const n = b.dataset.n;
      if (cmp.off.has(n)) cmp.off.delete(n); else if (names.length > 1) cmp.off.add(n);
      drawCmp();
    });
    const msg = $("sy-cmsg"), plot = $("sy-cplot");
    msg.textContent = "";
    if (!window.Plotly) { plotMsg(plot, "The chart tool didn't load. Reload the page and try again."); return; }
    let sds;
    try { sds = await Promise.all(names.map(loadSer)); } catch (e) { plotMsg(plot, "Couldn't load the data. Try again in a minute."); return; }
    if (cur.tab !== "cmp") return;
    if (plot.querySelector("p")) plot.innerHTML = "";

    const Y0 = Date.UTC(YEAR, 0, 1), yEnd = Date.parse(calDoc.through + "T00:00Z") + 864e5;
    const lEnd = Math.max(yEnd, liveEndMs() || 0), liveMon = cmp.per !== "year" && +cmp.per >= tm;
    const p0 = cmp.per === "year" ? Y0 : Date.UTC(YEAR, +cmp.per, 1);
    const p1 = cmp.per === "year" ? yEnd : Math.min(Date.UTC(YEAR, +cmp.per + 1, 1), liveMon ? lEnd : yEnd);
    const pc1 = cmp.per === "year" && cmp.avg !== "30" ? lEnd : p1;
    const traces = [], miss = [];
    names.forEach((n, i) => { const s = series(sds[i], k, cmp.avg); if (!s) { miss.push(nice(n)); return; } traces.push(trace(nice(n), k, s, SCOL[n], "y")); });
    const L = layout(cmp.avg, [axisKey(k)], [tsStr(p0), tsStr(pc1)]);
    plot.style.height = "";
    let note = cmp.view === "stack" ? stackIt(L, traces, traces.map(() => ({ k, unit: axisKey(k) })), plot, cmp.avg, 110, true)
      : traces.length ? addLimit(L, cmp.avg, k, "y", maxOf(traces)) : "";
    note = [note, shadeLive(L, sds, cmp.avg, true)].filter(Boolean).join(" ");
    if (miss.length) note = (cmp.avg === "30" ? "No 30-minute data for: " : "No data for: ") + miss.join(", ") + ". " + note;
    msg.textContent = note;
    Plotly.react(plot, traces, L, PCFG);

    const lim1 = LIM["1"][k], lim24 = LIM["24"][k], lim30 = LIM["30"][k];
    const rows = names.map((n, i) => {
      const sd = sds[i], a = sd.h[k] || [], t0 = t0of(sd);
      // "hours with data" only over the station's own life: from its first reading (new station, e.g. Wabamun)
      // and, for a closed station, to its last one
      const fst = a.findIndex(v => v != null);
      let lst = a.length - 1; if (!st[n].gov) while (lst >= 0 && a[lst] == null) lst--;
      const vEndI = !liveMon && sd.vn != null ? sd.vn : a.length;   // validated hours only (station's own "thru")
      const i0 = Math.max(0, fst, Math.round((p0 + 36e5 - t0) / 36e5)), i1 = Math.min(a.length, vEndI, lst + 1, Math.round((p1 + 36e5 - t0) / 36e5));
      let c = 0, sum = 0, mx = -Infinity, mxI = -1, o1 = 0;
      for (let j = i0; j < i1; j++) { const v = a[j]; if (v == null) continue; c++; sum += v; if (v > mx) { mx = v; mxI = j; } if (lim1 && v > lim1[0]) o1++; }
      const d = dailyMeans(a, k), d0 = Math.round((p0 - Y0) / 864e5), d1 = Math.round((p1 - Y0) / 864e5);
      let dm = -Infinity, dmI = -1, o24 = 0;
      const dEnd = Math.min(d1, Math.floor((t0 - 36e5 + i1 * 36e5 - Y0) / 864e5));
      for (let j = d0; j < dEnd; j++) { const v = d[j]; if (v == null) continue; if (v > dm) { dm = v; dmI = j; } if (lim24 && v > lim24[0]) o24++; }
      let m30 = null, o30 = 0;
      if (lim30 && sd.m30 && sd.m30[k]) {
        const b = sd.m30[k], tb = Date.parse(sd.m30_0 + ":00Z");
        b.forEach((v, j) => { const t = tb + j * 18e5; if (v == null || t <= p0 || t > p1) return; if (m30 == null || v > m30) m30 = v; if (v > lim30[0]) o30++; });
      }
      return { n, c, tot: i1 - i0, avg: c ? sum / c : null, mx, mxI, mxT: t0 + mxI * 36e5, dm, dmI, o1, o24, m30, o30 };
    });
    let th = `<th>Station</th><th>Hours with data</th><th>Average</th><th>Highest hour</th><th>Highest day (24-h average)</th>`;
    if (lim30) th += `<th>Highest 30 min</th><th>Half-hours above ${lim30[0]} (30-min ${lim30[1]})</th>`;
    if (lim1) th += `<th>Hours above ${lim1[0]} (1-h ${lim1[1]})</th>`;
    if (lim24) th += `<th>Days above ${lim24[0]} (24-h ${lim24[1]})</th>`;
    const u = UNIT[k] ? " " + UNIT[k] : "";
    const tb = rows.map(r => `<tr><td><i style="background:${SCOL[r.n]}"></i>${esc(nice(r.n))}</td>` +
      `<td>${r.tot > 0 ? Math.round(100 * r.c / r.tot) + "%" : "–"}</td><td>${fv(k, r.avg)}${r.avg != null ? u : ""}</td>` +
      `<td>${r.mxI >= 0 ? fv(k, r.mx) + u + ` <small>(${niceT(r.mxT)})</small>` : "–"}</td>` +
      `<td>${r.dmI >= 0 ? fv(k, r.dm) + u + ` <small>(${niceD(r.dmI)})</small>` : "–"}</td>` +
      (lim30 ? `<td>${r.m30 != null ? fv(k, r.m30) + u : "–"}</td><td class="${r.o30 ? "over" : ""}">${r.m30 != null ? r.o30 : "–"}</td>` : "") +
      (lim1 ? `<td class="${r.o1 ? "over" : ""}">${r.o1}</td>` : "") +
      (lim24 ? `<td class="${r.o24 ? "over" : ""}">${r.o24}</td>` : "") + `</tr>`).join("");
    $("sy-ctab").innerHTML = `<thead><tr>${th}</tr></thead><tbody>${tb}</tbody>`;

    const wrap = $("sy-cbarwrap"), bar = $("sy-cbar");
    wrap.hidden = cmp.per !== "year";
    if (!wrap.hidden) {
      const bars = names.map((n, i) => {
        const a = sds[i].h[k] || [], t0 = t0of(sds[i]), y = [];
        for (let m = 0; m < tm; m++) {
          const j0 = Math.round((Date.UTC(YEAR, m, 1) + 36e5 - t0) / 36e5), j1 = Math.round((Date.UTC(YEAR, m + 1, 1) + 36e5 - t0) / 36e5);
          const s = a.slice(Math.max(0, j0), Math.min(j1, sds[i].vn != null ? sds[i].vn : a.length)).filter(v => v != null);
          y.push(s.length >= 24 * 10 ? rnd(k, s.reduce((p, q) => p + q, 0) / s.length) : null);
        }
        return { type: "bar", name: nice(n), x: MON.slice(0, tm), y, marker: { color: SCOL[n] },
          hovertemplate: "%{y}" + u + "<extra>" + esc(nice(n)) + "</extra>" };
      });
      Plotly.react(bar, bars, { barmode: "group", margin: { l: 58, r: 18, t: 10, b: 30 }, showlegend: false,
        font: { family: "system-ui, -apple-system, Segoe UI, sans-serif", size: 12, color: "#1d2733" },
        yaxis: { title: { text: axisKey(k) } } }, PCFG);
    }
    $("sy-cfine").textContent =
      (liveN() ? (liveMon ? `This month: live readings from Alberta's feed, not yet validated; only the ${liveN()} stations on the feed have them. `
        : `Table and monthly averages: validated data only (Jan 1 to ${throughText(calDoc)}` +
          (earlyText(names) ? `; ${earlyText(names)}` : "") + `). `) : "") +
      "Hours with data: share of hours in the period with a valid reading (calibrations, maintenance and outages take some out), " +
      "counted from a station's first reading and, for a closed station, to its last. " +
      "Highest hour times are the end of the hour, Alberta standard time (MST). Highest day: highest 24-hour average, midnight to midnight, 18 or more hours. " +
      "Monthly averages need 10 or more days of hours. Limits are Alberta Ambient Air Quality Objectives (AAAQO) and Guidelines (AAAQG).";
  }

  // ---------- ways in ----------
  // header button, after the map's own header buttons
  (function headerBtn() {
    const h = document.getElementById("mobile-link") || document.getElementById("howto-btn");
    if (!h) return setTimeout(headerBtn, 500);
    if (PANEL_TABS || document.getElementById("sy-cmp-btn")) return;
    const b = document.createElement("button");
    b.id = "sy-cmp-btn"; b.type = "button"; b.textContent = "Compare stations";
    b.title = `Compare the ${YEAR} record of the stations on this map`;
    b.onclick = () => syCompare();
    h.after(b);
  })();

  // station popup: a button under the readings (Leaflet popupopen; the popup's first <strong> is the station name).
  // Put into the popup's own content string (setContent), not the DOM: Leaflet redraws a popup from that string on
  // update(), which would wipe a DOM-only button. A marker keeps the new content, so it is added once.
  function popupBtn(e) {
    const pop = e.popup, c = pop && pop.getContent && pop.getContent();
    if (typeof c !== "string") return;
    const m = c.match(/<strong>([^<]+)<\/strong>/);
    if (!m) return;
    const name = m[1].trim();
    // "Now" pages (Kevin 2026-12-30: "this is what should pop up when you click it"): a station of this network opens
    // its details straight away; any other station keeps the normal popup
    if (NOW) {
      loadData().then(doc => { if (doc.stations[name]) syOpen(name, "now"); }).catch(() => {});
      return;
    }
    if (c.includes("sy-pop")) return;
    loadData().then(doc => {
      if (!doc.stations[name]) return;
      const now = pop.getContent();
      if (typeof now !== "string" || now.includes("sy-pop")) return;
      const btn = `<div class="sy-pop"><button class="sy-btn" type="button" data-name="${esc(name)}" ` +
        `onclick="event.stopPropagation(); syOpen(this.dataset.name${NOW ? ", 'now'" : ""})">${NOW ? "Station details: now, calendar &amp; trends" : YEAR + " record: calendar &amp; trends"}</button>` +
        `<small>${NOW ? "Last 24 hours, plus every day this year." : "Every day this year, validated data plus live days."}</small></div>`;
      const i = now.indexOf("<hr>");
      pop.setContent(i >= 0 ? now.slice(0, i + 4) + btn + now.slice(i + 4) : now + btn);
    }).catch(err => console.warn("station_year popup:", err));
  }
  (function hookMap() {
    if (!window.map || !window.map.on) return setTimeout(hookMap, 400);
    if (!PANEL_TABS) window.map.on("popupopen", popupBtn);
    loadData().catch(() => {});   // so the button is ready on the first click
  })();

  // station side panel (pages with js/story_panel.js): a card under the name bar
  function addCard(panel) {
    const nameEl = panel.querySelector(".sp-bar-name");
    if (!nameEl || panel.querySelector(".sy-card")) return;
    const name = nameEl.textContent.trim();
    loadData().then(doc => {
      if (!doc.stations[name] || panel.querySelector(".sy-card")) return;
      const card = document.createElement("div");
      card.className = "sy-card";
      card.innerHTML = `<b>${YEAR} so far</b>: every day this year from the validated record, then live readings (not yet validated). ` +
        `Calendars, trends (30 min, 1 hour, 24 hour) and a comparison with the other stations.<br>` +
        `<button class="sy-btn" type="button">Open ${YEAR} record</button>`;
      card.querySelector("button").onclick = () => syOpen(name, NOW ? "now" : "cal");
      const bar = panel.querySelector(".sp-bar");
      if (bar) bar.after(card);
    }).catch(() => {});
  }
  // one station's 2026 hourly series (validated, then live; PM2.5 at .h.PM25, .liveFrom), for js/pa_drawer.js's
  // "Compare with the closest station" (2026-12-31)
  window.syStationSeries = name => loadData().then(doc => {
    if (!doc.stations[name]) throw new Error("no 2026 record for " + name);
    return loadSer(name).then(sd => ({ sd }));
  });
  // does this station have a 2026 record? (the panel hides its record tabs when not)
  window.syHas = name => loadData().then(doc => !!doc.stations[name]).catch(() => false);
  (function watchPanel(tries) {
    if (PANEL_TABS) return;
    const p = document.getElementById("story-panel");
    if (!p) return tries > 0 ? setTimeout(() => watchPanel(tries - 1), 700) : null;
    new MutationObserver(() => addCard(p)).observe(p, { childList: true });
    addCard(p);
  })(20);
})();
