// AUTO-GENERATED from src/report.template.js for app: Google One (google-one)
// Shadowrocket http-request script. Serves a local report page from stored
// scan data. Touches no upstream traffic (request is short-circuited).
(function () {
  "use strict";
  var STORE_KEY = "sku.scan.google-one.v1";
  var VALID = new RegExp("^(?:" + "g1\\.|com\\.google\\.(?:one|gemini)\\." + ")[A-Za-z0-9._-]{1,160}$");
  var url = ($request && $request.url) || "";

  if (/[?&]clear=1/.test(url)) $persistentStore.write("{}", STORE_KEY);

  var state;
  try { state = JSON.parse($persistentStore.read(STORE_KEY) || "{}"); }
  catch (e) { state = {}; }
  var skus = state.skus || {};

  if (/[?&]json=1/.test(url)) {
    $done({ response: { status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(state, null, 2) } }); return;
  }

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  function badges(arr, cls) {
    if (!arr || !arr.length) return "";
    return arr.map(function (v) { return "<span class='b " + cls + "'>" + esc(v) + "</span>"; }).join("");
  }

  var rows = Object.keys(skus)
    .filter(function (id) { return VALID.test(id); })
    .sort(function (a, b) {
      // ids carrying offer flags first, then by count
      var fa = (skus[a].flags || []).length, fb = (skus[b].flags || []).length;
      if (fb !== fa) return fb - fa;
      return skus[b].count - skus[a].count;
    })
    .map(function (id) {
      var r = skus[id];
      var meta =
        badges(r.flags, "f") +
        badges(r.periods, "p") +
        badges((r.prices || []).concat((r.currency || [])), "pr");
      var obj = r.obj ? "<details><summary>context</summary><pre>" + esc(r.obj) + "</pre></details>" : "";
      return "<tr><td><code>" + esc(id) + "</code>" + (meta ? "<div class=m>" + meta + "</div>" : "") +
             obj + "</td><td>" + r.count + "</td><td>" +
             new Date(r.lastSeen).toLocaleString() + "</td></tr>";
    }).join("");

  // price/offer endpoints (radar)
  var eps = state.endpoints || {};
  var eprows = Object.keys(eps)
    .sort(function (a, b) { return eps[b].lastSeen - eps[a].lastSeen; })
    .map(function (p) {
      var e = eps[p];
      var meta = badges(e.prices, "pr") + badges(e.periods, "p");
      var snip = e.snippet ? "<details><summary>body snippet (" + (e.size || "?") + "B)</summary><pre>" +
        esc(e.snippet) + "</pre></details>" : "";
      return "<tr><td><code>" + esc(p) + "</code>" + (meta ? "<div class=m>" + meta + "</div>" : "") +
             snip + "</td><td>" + e.count + "</td></tr>";
    }).join("");
  var epSection = Object.keys(eps).length
    ? "<h3 style='margin-top:18px'>price/offer endpoints — " + Object.keys(eps).length + "</h3>" +
      "<table><tr><th>path / body snippet</th><th>n</th></tr>" + eprows + "</table>"
    : "";

  var html =
    "<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'>" +
    "<style>body{font-family:-apple-system,system-ui;margin:14px;color:#111}" +
    "table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #e3e3e3;" +
    "padding:7px 4px;text-align:left;font-size:13px;vertical-align:top}" +
    "code{font-size:12px;word-break:break-all}h3{margin:0 0 4px}" +
    "a{color:#06c;text-decoration:none;margin-right:12px}" +
    ".m{margin-top:4px;display:flex;flex-wrap:wrap;gap:4px}" +
    ".b{font-size:11px;padding:1px 6px;border-radius:9px;white-space:nowrap}" +
    ".f{background:#ffe3e3;color:#a30000}.p{background:#e3ecff;color:#0040a3}" +
    ".pr{background:#e6f6e6;color:#0a6b0a}" +
    "details{margin-top:5px}summary{font-size:11px;color:#06c;cursor:pointer}" +
    "pre{white-space:pre-wrap;word-break:break-all;font-size:11px;background:#f6f6f6;" +
    "padding:6px;border-radius:6px;margin:4px 0 0;max-height:240px;overflow:auto}</style>" +
    "<h3>Google One — " + Object.keys(skus).length + " ids</h3>" +
    "<p>app=google-one · scanned=" + (state.scanned || 0) + " · matched=" +
    (state.matched || 0) + (state.truncated ? " · (truncated)" : "") +
    " · <span class='b f'>offer flag</span><span class='b p'>period</span>" +
    "<span class='b pr'>price</span></p>" +
    "<p><a href='?json=1'>Export JSON</a><a href='?clear=1'>Clear</a></p>" +
    epSection +
    "<h3 style='margin-top:18px'>SKU ids — " + Object.keys(skus).length + "</h3>" +
    "<table><tr><th>SKU id / offer context</th><th>n</th><th>last seen</th></tr>" + rows + "</table>";

  $done({ response: { status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" },
    body: html } });
})();
