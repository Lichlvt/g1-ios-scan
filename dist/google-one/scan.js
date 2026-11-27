// AUTO-GENERATED from src/scan.template.js for app: Google One (google-one)
// Shadowrocket http-response script. READ-ONLY passive SKU scanner.
// Never modifies traffic: every path ends in $done({}).
(function () {
  "use strict";
  var STORE_KEY = "sku.scan.google-one.v1";
  var MAX = 300;
  var HOST_RE = new RegExp("^https://one\\.google\\.com/");
  var REPORT_RE = new RegExp("^https://one\\.google\\.com/__sku-report__/?(?:\\?.*)?$");
  var TOKEN_RE = new RegExp("(?:" + "g1\\.|com\\.google\\.(?:one|gemini)\\." + ")[A-Za-z0-9._-]+", "g");

  var url = ($request && $request.url) || "";
  if (!HOST_RE.test(url) || REPORT_RE.test(url) ||
      typeof $response === "undefined" || typeof $response.body !== "string") {
    $done({}); return;
  }

  // un-escape dotted ids: .  \x2e  &#46;  &#x2e;
  var text = $response.body.replace(/\\u002e|\\x2e|&#0*46;|&#x0*2e;/gi, ".");

  var now = Date.now();
  var state;
  try { state = JSON.parse($persistentStore.read(STORE_KEY) || "{}"); }
  catch (e) { state = {}; }
  if (!state.skus || typeof state.skus !== "object") {
    state = { schemaVersion: 1, app: "google-one", skus: {}, scanned: 0, matched: 0 };
  }

  var seen = {}, m, hits = 0;
  while ((m = TOKEN_RE.exec(text)) !== null) {
    var id = m[0].replace(/[._-]+$/, "");
    if (!id || seen[id]) continue;
    seen[id] = true;
    hits++;
    var rec = state.skus[id] || { count: 0, firstSeen: now };
    rec.count += 1;
    rec.lastSeen = now;
    state.skus[id] = rec;
  }

  state.scanned = (state.scanned || 0) + 1;
  if (hits) state.matched = (state.matched || 0) + 1;
  state.updatedAt = now;

  var ids = Object.keys(state.skus);
  if (ids.length > MAX) {
    ids.sort(function (a, b) { return state.skus[b].count - state.skus[a].count; })
       .slice(MAX)
       .forEach(function (id) { delete state.skus[id]; });
    state.truncated = true;
  }

  $persistentStore.write(JSON.stringify(state), STORE_KEY);
  console.log("[google-one-scan] ids=" + Object.keys(state.skus).length + " hits=" + hits);
  $done({});
})();
