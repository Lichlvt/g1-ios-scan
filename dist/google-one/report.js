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
    $done({ response: {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(state, null, 2)
    }}); return;
  }

  var rows = Object.keys(skus)
    .filter(function (id) { return VALID.test(id); })
    .sort(function (a, b) { return skus[b].count - skus[a].count; })
    .map(function (id) {
      var r = skus[id];
      return "<tr><td><code>" + id + "</code></td><td>" + r.count +
             "</td><td>" + new Date(r.lastSeen).toLocaleString() + "</td></tr>";
    }).join("");

  var html =
    "<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'>" +
    "<style>body{font-family:-apple-system,system-ui;margin:16px;color:#111}" +
    "table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;" +
    "padding:6px 4px;text-align:left;font-size:13px;vertical-align:top}" +
    "code{font-size:12px;word-break:break-all}h3{margin:0 0 4px}" +
    "a{color:#06c;text-decoration:none;margin-right:12px}</style>" +
    "<h3>Google One — " + Object.keys(skus).length + " ids</h3>" +
    "<p>app=google-one · scanned=" + (state.scanned || 0) + " · matched=" +
    (state.matched || 0) + (state.truncated ? " · (truncated)" : "") + "</p>" +
    "<p><a href='?json=1'>Export JSON</a><a href='?clear=1'>Clear</a></p>" +
    "<table><tr><th>SKU id</th><th>count</th><th>last seen</th></tr>" + rows + "</table>";

  $done({ response: {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" },
    body: html
  }});
})();
