/* Passive product-ID + offer collector for Shadowrocket; original responses pass through. */
"use strict";

(function () {
  var STORE_KEY = "g1.sku.scan.v1";
  var LIMIT = 300;
  var CTX_LIMIT = 300;
  var RADAR_LIMIT = 60;
  var ARR_CAP = 12;
  var FLAG_CAP = 24;
  var OBJ_CAP = 900;
  var WIN = 1200;

  var url = typeof $request === "object" && $request ? $request.url : "";
  var body = typeof $response === "object" && $response ? $response.body : undefined;

  if (typeof url !== "string" ||
      !/^https:\/\/(?:one|play|pay|subscriptions)\.google\.com\//.test(url) ||
      /^https:\/\/one\.google\.com\/g1-sku-report\/?(?:\?|$)/.test(url) ||
      typeof body !== "string") {
    $done({});
    return;
  }

  var now = new Date().toISOString();
  var saved = {};
  try {
    if (typeof $persistentStore !== "undefined" && typeof $persistentStore.read === "function") {
      saved = JSON.parse($persistentStore.read(STORE_KEY) || "{}");
    }
  } catch (error) {
    saved = {};
  }
  if (!saved || saved.schemaVersion !== 1) saved = {};

  var byId = Object.create(null);
  var ids = [];
  var validId = /^(?:g1\.|com\.google\.one\.)[A-Za-z0-9._-]{1,160}$/;
  var oldRows = Array.isArray(saved.skus) ? saved.skus : [];
  oldRows.slice(0, LIMIT).forEach(function (row) {
    if (!row || typeof row.id !== "string" || !validId.test(row.id) || byId[row.id]) return;
    var count = Number(row.count);
    byId[row.id] = {
      id: row.id,
      count: isFinite(count) && count > 0 ? Math.floor(count) : 0,
      lastSeen: typeof row.lastSeen === "string" ? row.lastSeen.slice(0, 32) : ""
    };
    ids.push(row.id);
  });

  // Decode escaped dots for discovery only. The response body is kept intact.
  var text = body.replace(/\\u002e|\\x2e|&#0*46;|&#x0*2e;|&period;/gi, ".");
  var token = /(^|[^A-Za-z0-9._@%-])((?:g1\.|com\.google\.one\.)[A-Za-z0-9._-]+)(?=$|[^A-Za-z0-9._-])/g;
  var match;
  var found = Object.create(null);
  var matchIndex = Object.create(null);
  var hitCount = 0;
  var truncated = saved.truncated === true;
  while ((match = token.exec(text)) !== null) {
    var id = match[2];
    if (!validId.test(id)) continue;
    found[id] = (found[id] || 0) + 1;
    hitCount += 1;
    if (matchIndex[id] === undefined) matchIndex[id] = match.index + (match[1] ? match[1].length : 0);
    if (!byId[id]) {
      if (ids.length >= LIMIT) {
        truncated = true;
        continue;
      }
      byId[id] = { id: id, count: 0, lastSeen: now };
      ids.push(id);
    }
    byId[id].count += 1;
    byId[id].lastSeen = now;
  }

  // --- offer context + price radar + hidden watch (additive, structured only) --
  // Never store raw snippets or enclosing JSON objects to keep PII out of state.
  var HIDDEN_CANDIDATES = [
    "g1.ios.ai.2tb.m.ip_3mo_75p.acq","g1.2tb.ai.annual_ip_90p.acq","g1.2tb.ai.12months_ip_90p",
    "g1.20tb.3months_ip_75p.acq","g1.ai.ultra.3months_ip_75p.acq","g1.ios.2tb.ai.m",
    "g1.ios.20tb.m","g1.ios.30tb.m","g1.ios.20tb.m.v2","g1.ios.30tb.ai.pro.m",
    "g1.2tb.ai.annual.3months_ip_90p.acq","g1.2tb.ai.annual",
    "com.google.gemini.2tb.ai.m.3month_ip_99p"
  ];
  var offerContext = normalizeMap(saved.offerContext);
  var priceRadar = normalizeMap(saved.priceRadar);
  var hiddenSeen = normalizeMap(saved.hiddenSeen);

  var priceSignal = /[\u20ab$€£¥₩\u20b9\u20bd\u20b1]\s?\d[\d.,]{1,}|\d[\d.,]{2,}\s?(?:VND|USD|EUR|GBP|JPY|KRW|TRY|CNY|INR|RUB|BRL|MXN|CAD|AUD|SGD|HKD|THB|IDR|PHP|MYR|đ)\b|(?:price|amount)\s*[Mm]icros|[Mm]icros["'\\:=\s]{1,4}\d{4,}|\bP\d+[YMWD]\b|freetrial|free_trial|introductor|offerid|baseplanid|offertoken|promocode|discount|rebate/i;

  // Per-SKU context snippets (structured extract only).
  Object.keys(found).forEach(function (sid) {
    if (!validId.test(sid) || matchIndex[sid] === undefined) return;
    var pos = matchIndex[sid];
    var snip = text.slice(Math.max(0, pos - WIN), pos + WIN);
    var rec = offerContext[sid] || { firstSeen: now, count: 0, periods: [], prices: [], micros: [], currency: [], flags: [], offerIds: [], hosts: [] };
    rec.count = (rec.count || 0) + found[sid];
    rec.lastSeen = now;
    extractStructured(snip, rec);
    uniqPush(rec.hosts, [hostOf(url)], 6);
    offerContext[sid] = rec;
  });
  capByRecency(offerContext, CTX_LIMIT);

  // Price radar on endpoints carrying price/offer signals (even without SKU match).
  if (priceSignal.test(text)) {
    var route = hostRoute(url);
    var rec2 = priceRadar[route] || { firstSeen: now, count: 0, prices: [], periods: [], currency: [], flags: [], offerIds: [], micros: [] };
    rec2.count = (rec2.count || 0) + 1;
    rec2.lastSeen = now;
    rec2.size = text.length;
    extractStructured(text.slice(0, 32000), rec2);
    priceRadar[route] = rec2;
  }
  capByRecency(priceRadar, RADAR_LIMIT);

  // Hidden candidate watch.
  for (var h = 0; h < HIDDEN_CANDIDATES.length; h++) {
    if (Object.prototype.hasOwnProperty.call(found, HIDDEN_CANDIDATES[h])) {
      var hrec = hiddenSeen[HIDDEN_CANDIDATES[h]] || { firstSeen: now, count: 0 };
      hrec.count = (hrec.count || 0) + found[HIDDEN_CANDIDATES[h]];
      hrec.lastSeen = now;
      hiddenSeen[HIDDEN_CANDIDATES[h]] = hrec;
    }
  }

  function priorCount(value) {
    var number = Number(value);
    return isFinite(number) && number > 0 ? Math.floor(number) : 0;
  }
  var state = {
    schemaVersion: 1,
    version: "pro-annual-test-v2",
    updatedAt: now,
    scannedResponses: priorCount(saved.scannedResponses) + 1,
    matchedResponses: priorCount(saved.matchedResponses) + (hitCount > 0 ? 1 : 0),
    limit: LIMIT,
    truncated: truncated,
    skus: ids.sort().map(function (id) { return byId[id]; }),
    offerContext: offerContext,
    priceRadar: priceRadar,
    hiddenSeen: hiddenSeen,
    hiddenCandidates: HIDDEN_CANDIDATES
  };
  var stored = false;
  try {
    if (typeof $persistentStore !== "undefined" && typeof $persistentStore.write === "function") {
      stored = $persistentStore.write(JSON.stringify(state), STORE_KEY);
    }
  } catch (error) {
    stored = false;
  }

  console.log("[g1-sku-scan] candidates=" + Object.keys(found).length +
    " occurrences=" + hitCount + " saved=" + (stored ? "yes" : "no") +
    " host=" + hostOf(url) + " ctx=" + Object.keys(offerContext).length +
    " radar=" + Object.keys(priceRadar).length + " hidden=" + Object.keys(hiddenSeen).length);
  Object.keys(found).sort().slice(0, LIMIT).forEach(function (id) {
    console.log("[g1-sku-scan] " + id + " x" + found[id]);
  });
  $done({});

  // ---- helpers --------------------------------------------------------------
  function hostOf(u) { var m = /^https:\/\/([^\/]+)/.exec(u); return m ? m[1] : ""; }

  function hostRoute(u) {
    var pm = /^https:\/\/([^\/]+)([^?#]*)/.exec(u);
    if (!pm) return "[unknown]";
    var host = pm[1];
    var path = (pm[2] || "/").replace(/\/+$/, "") || "/";
    if (host === "one.google.com") {
      if (path === "/" || path === "/ai" || path === "/plans") return host + path;
      if (/^\/_\/[^?#]+\/data\/batchexecute$/.test(path)) return host + "/_/…/data/batchexecute";
      return host + "/[其他路径]";
    }
    if (host === "play.google.com") {
      if (/^\/subscriptions/.test(path)) return host + "/subscriptions";
      if (/^\/store\//.test(path)) return host + "/store/…";
      if (/^\/_\/CloudPlaystoreWebUi\/data\/batchexecute$/.test(path)) return host + "/_/…/batchexecute";
      return host + "/[其他路径]";
    }
    if (host === "pay.google.com") {
      if (/^\/gp\/w\/u\/\d+\/subscriptions/.test(path)) return host + "/gp/w/…/subscriptions";
      if (/^\/_\/[^?#]+\/data\/batchexecute$/.test(path)) return host + "/_/…/batchexecute";
      return host + "/[其他路径]";
    }
    return host + "/[其他路径]";
  }

  function matchAll(re, s, group) {
    var out = [], m2;
    re.lastIndex = 0;
    while ((m2 = re.exec(s)) !== null) {
      out.push(group ? m2[group] : m2[0]);
      if (out.length > 60) break;
      if (m2.index === re.lastIndex) re.lastIndex++;
    }
    return out;
  }

  function uniqPush(arr, vals, cap) {
    for (var k = 0; k < vals.length; k++) {
      var v = vals[k];
      if (v != null && String(v).length < 48 && arr.indexOf(v) < 0 && arr.length < cap) arr.push(v);
    }
    return arr;
  }

  function normalizeMap(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return value;
  }

  function capByRecency(map, cap) {
    var keys = Object.keys(map);
    if (keys.length <= cap) return;
    keys.sort(function (a, b) {
      return (Date.parse(map[b].lastSeen || 0) || 0) - (Date.parse(map[a].lastSeen || 0) || 0);
    }).slice(cap).forEach(function (k) { delete map[k]; });
  }

  function extractStructured(snip, dest) {
    uniqPush(dest.periods, matchAll(/\bP(?:\d+[YMWD]){1,4}\b/g, snip, 0), ARR_CAP);
    uniqPush(dest.micros, matchAll(/(?:price|amount)?\s*[Mm]icros["'\\:=\s]{1,6}(\d{4,})/g, snip, 1), ARR_CAP);
    uniqPush(dest.currency, matchAll(/currency(?:code)?["'\\:=\s]{1,6}([A-Z]{3})/gi, snip, 1), ARR_CAP);
    uniqPush(dest.prices, matchAll(/[\u20ab$€£¥₩\u20b9\u20bd\u20b1]\s?\d[\d.,]{1,}/g, snip, 0), ARR_CAP);
    uniqPush(dest.prices, matchAll(/\d[\d.,]{2,}\s?(?:VND|USD|EUR|GBP|JPY|KRW|TRY|CNY|INR|RUB|BRL|MXN|CAD|AUD|SGD|HKD|THB|IDR|PHP|MYR|đ)\b/gi, snip, 0), ARR_CAP);
    uniqPush(dest.offerIds, matchAll(/(?:offerId|basePlanId|offerToken|promoCode|offerTag)["'\\:=\s]{1,8}([A-Za-z0-9_.-]{3,80})/g, snip, 1), ARR_CAP);
    var FLAG_WORDS = ["freeTrial","free_trial","trial","introductory","introductoryPrice",
      "intro","offerId","offerToken","basePlanId","discount","promo","_ft","freetrial","rebate",
      "promoCode","offerTag","loyalty","winback","firstYear","firstTime","retention","winBack",
      "initialPrice","renewalPrice","holdoutPrice"];
    var low = snip.toLowerCase();
    for (var f = 0; f < FLAG_WORDS.length; f++) {
      var w = FLAG_WORDS[f].toLowerCase();
      if (low.indexOf(w) >= 0) uniqPush(dest.flags, [FLAG_WORDS[f]], FLAG_CAP);
    }
  }
})();
