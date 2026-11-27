// AUTO-GENERATED from src/scan.template.js for app: Google One (google-one)
// Shadowrocket http-response script. READ-ONLY passive SKU scanner + offer context.
// Never modifies traffic: every path ends in $done({}).
(function () {
  "use strict";
  var STORE_KEY = "sku.scan.google-one.v1";
  var MAX = 250;          // max distinct SKU ids kept
  var OBJ_CAP = 700;      // max chars of the enclosing JSON object stored
  var ARR_CAP = 8;        // max samples per context array
  var WIN = 1400;         // context window (chars) each side when no object found

  var HOST_RE = new RegExp("^https://one\\.google\\.com/");
  var REPORT_RE = new RegExp("^https://one\\.google\\.com/__sku-report__/?(?:\\?.*)?$");
  var TOKEN_RE = new RegExp("(?:" + "g1\\.|com\\.google\\.(?:one|gemini)\\." + ")[A-Za-z0-9._-]+", "g");

  var url = ($request && $request.url) || "";
  if (!HOST_RE.test(url) || REPORT_RE.test(url) ||
      typeof $response === "undefined" || typeof $response.body !== "string") {
    $done({}); return;
  }

  // un-escape dotted ids so tokens match: \u002e \x2e &#46; &#x2e;
  var text = $response.body.replace(/\\u002e|\\x2e|&#0*46;|&#x0*2e;/gi, ".");

  // --- helpers -------------------------------------------------------------
  // innermost balanced {...} containing position pos (brace-matched on text)
  function enclosing(pos) {
    var depth = 0, start = -1, i;
    for (i = pos; i >= 0 && pos - i < OBJ_CAP * 3; i--) {
      var c = text.charAt(i);
      if (c === "}") depth++;
      else if (c === "{") { if (depth === 0) { start = i; break; } depth--; }
    }
    if (start < 0) return "";
    depth = 0;
    for (i = start; i < text.length && i - start < OBJ_CAP * 3; i++) {
      var d = text.charAt(i);
      if (d === "{") depth++;
      else if (d === "}") { depth--; if (depth === 0) return text.slice(start, i + 1); }
    }
    return "";
  }
  function uniqPush(arr, vals) {
    for (var k = 0; k < vals.length; k++) {
      var v = vals[k];
      if (v != null && arr.indexOf(v) < 0 && arr.length < ARR_CAP) arr.push(v);
    }
    return arr;
  }
  function matchAll(re, s) {
    var out = [], m2;
    re.lastIndex = 0;
    while ((m2 = re.exec(s)) !== null) { out.push(m2[1] != null ? m2[1] : m2[0]); if (out.length > 30) break; }
    return out;
  }
  var FLAG_WORDS = ["freeTrial","free_trial","trial","introductory","introductoryPrice",
    "intro","offerId","offerToken","discount","promo","_ft","freetrial","rebate"];
  function extract(ctx, snip) {
    // billing periods: ISO-8601 durations P1Y / P3M / P1W / P7D / combos
    uniqPush(ctx.periods, matchAll(/\bP(?:\d+[YMWD]){1,4}\b/g, snip));
    // *Micros amounts
    uniqPush(ctx.micros, matchAll(/(?:price|amount)?\s*micros["'\\:=\s]{1,6}(\d{4,})/gi, snip));
    // currency codes
    uniqPush(ctx.currency, matchAll(/currency(?:code)?["'\\:=\s]{1,6}([A-Z]{3})/gi, snip));
    // formatted prices: symbol+digits, or digits+code
    uniqPush(ctx.prices, matchAll(/[₫$€£¥₩]\s?\d[\d.,]{1,}/g, snip));
    uniqPush(ctx.prices, matchAll(/\d[\d.,]{2,}\s?(?:VND|USD|EUR|GBP|JPY|KRW|TRY|đ)\b/gi, snip));
    // offer flags present
    var low = snip.toLowerCase();
    for (var f = 0; f < FLAG_WORDS.length; f++) {
      var w = FLAG_WORDS[f].toLowerCase();
      if (low.indexOf(w) >= 0) uniqPush(ctx.flags, [FLAG_WORDS[f]]);
    }
  }

  // --- state ---------------------------------------------------------------
  var now = Date.now();
  var state;
  try { state = JSON.parse($persistentStore.read(STORE_KEY) || "{}"); }
  catch (e) { state = {}; }
  if (!state.skus || typeof state.skus !== "object") {
    state = { schemaVersion: 2, app: "google-one", skus: {}, scanned: 0, matched: 0 };
  }

  // --- scan ----------------------------------------------------------------
  var seen = {}, m, hits = 0;
  while ((m = TOKEN_RE.exec(text)) !== null) {
    var raw = m[0], id = raw.replace(/[._-]+$/, "");
    if (!id || seen[id]) continue;
    seen[id] = true; hits++;

    var rec = state.skus[id] || { count: 0, firstSeen: now,
      obj: "", periods: [], prices: [], micros: [], currency: [], flags: [] };
    rec.count += 1; rec.lastSeen = now;

    var obj = enclosing(m.index);
    var snip = obj || text.slice(Math.max(0, m.index - WIN), m.index + WIN);
    if (obj) rec.obj = obj.length > OBJ_CAP ? obj.slice(0, OBJ_CAP) + "\u2026" : obj;
    extract(rec, snip);

    state.skus[id] = rec;
  }

  // --- price radar: any response carrying price/offer data (not gated on SKU) ---
  var PRICE_RE = /[₫$€£¥₩]\s?\d[\d.,]{1,}|\d[\d.,]{2,}\s?(?:VND|USD|EUR|GBP|JPY|KRW|TRY|đ)\b|(?:price|amount)\s*micros|micros["'\\:=\s]{1,4}\d{4,}|\bP\d+[YMWD]\b|freetrial|free_trial|introductor|offerid|discount|rebate/i;
  if (PRICE_RE.test(text)) {
    if (!state.endpoints || typeof state.endpoints !== "object") state.endpoints = {};
    var path = url.replace(/^https?:\/\/[^\/]+/, "").replace(/[?#].*$/, "");
    var key = (path || "/").slice(0, 120);
    var pm = text.match(PRICE_RE);
    var ppos = pm ? text.indexOf(pm[0]) : 0;
    var psnip = enclosing(ppos) || text.slice(Math.max(0, ppos - 400), ppos + 400);
    var erec = state.endpoints[key] || { count: 0, firstSeen: now, prices: [], periods: [] };
    erec.count += 1; erec.lastSeen = now; erec.size = text.length;
    erec.snippet = psnip.length > 900 ? psnip.slice(0, 900) + "\u2026" : psnip;
    erec.prices = []; erec.periods = [];
    uniqPush(erec.prices, matchAll(/[₫$€£¥₩]\s?\d[\d.,]{1,}/g, text));
    uniqPush(erec.prices, matchAll(/\d[\d.,]{2,}\s?(?:VND|USD|đ)\b/gi, text));
    uniqPush(erec.periods, matchAll(/\bP(?:\d+[YMWD]){1,4}\b/g, text));
    state.endpoints[key] = erec;
    var eks = Object.keys(state.endpoints);
    if (eks.length > 40) {
      eks.sort(function (a, b) { return state.endpoints[b].lastSeen - state.endpoints[a].lastSeen; })
         .slice(40).forEach(function (k) { delete state.endpoints[k]; });
    }
  }

  state.scanned = (state.scanned || 0) + 1;
  if (hits) state.matched = (state.matched || 0) + 1;
  state.updatedAt = now;

  // cap: keep most-seen ids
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
