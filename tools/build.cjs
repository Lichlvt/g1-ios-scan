#!/usr/bin/env node
// build.cjs — generate per-app Shadowrocket scan files from templates + apps.json
// Usage:
//   node tools/build.cjs            build with default base (@main)
//   node tools/build.cjs --base https://cdn.jsdelivr.net/gh/USER/REPO@<SHA>
//   node tools/build.cjs --check    validate config + regex compile, no write
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SRC = path.join(ROOT, "src");
const DIST = path.join(ROOT, "dist");

const argv = process.argv.slice(2);
const CHECK = argv.includes("--check");
const baseIdx = argv.indexOf("--base");
const DEFAULT_BASE = "https://cdn.jsdelivr.net/gh/Lichlvt/g1-ios-scan@main";
const BASE = baseIdx >= 0 ? argv[baseIdx + 1] : DEFAULT_BASE;

const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const slashEsc = (s) => s.replace(/\//g, "\\/");

function resolveApp(a) {
  if (!a.slug || !a.name || !a.mitmHost || !a.tokenGroup) {
    throw new Error("app missing required field (slug/name/mitmHost/tokenGroup): " + JSON.stringify(a));
  }
  const reportPath = a.reportPath || "/__sku-report__";
  const hostPattern = a.hostPattern || ("^https://" + reEsc(a.mitmHost) + "/");
  const reportPattern = a.reportPattern ||
    ("^https://" + reEsc(a.mitmHost) + reEsc(reportPath) + "/?(?:\\?.*)?$");
  const storeKey = a.storeKey || ("sku.scan." + a.slug + ".v1");
  // validate regexes compile
  new RegExp(hostPattern);
  new RegExp(reportPattern);
  new RegExp("(?:" + a.tokenGroup + ")[A-Za-z0-9._-]+");
  return { ...a, reportPath, hostPattern, reportPattern, storeKey };
}

function fill(tpl, app) {
  return tpl
    .replace(/__SLUG__/g, app.slug)
    .replace(/__NAME__/g, app.name)
    .replace(/__MITM_HOST__/g, app.mitmHost)
    .replace(/__STORE_KEY__/g, app.storeKey)
    .replace(/__REPORT_PATH__/g, app.reportPath)
    .replace(/__HOST_JSON__/g, JSON.stringify(app.hostPattern))
    .replace(/__REPORT_JSON__/g, JSON.stringify(app.reportPattern))
    .replace(/__TOKEN_JSON__/g, JSON.stringify(app.tokenGroup))
    .replace(/__HOST_SG__/g, slashEsc(app.hostPattern))
    .replace(/__REPORT_SG__/g, slashEsc(app.reportPattern))
    .replace(/__BASE__/g, BASE);
}

const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "apps.json"), "utf8"));
const scanTpl = fs.readFileSync(path.join(SRC, "scan.template.js"), "utf8");
const reportTpl = fs.readFileSync(path.join(SRC, "report.template.js"), "utf8");
const modTpl = fs.readFileSync(path.join(SRC, "module.template.sgmodule"), "utf8");

const apps = cfg.apps.map(resolveApp);
console.log((CHECK ? "[check] " : "[build] ") + apps.length + " app(s), base=" + BASE);

for (const app of apps) {
  console.log("  - " + app.slug + "  host=" + app.mitmHost + "  key=" + app.storeKey);
  if (CHECK) continue;
  const outDir = path.join(DIST, app.slug);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "scan.js"), fill(scanTpl, app));
  fs.writeFileSync(path.join(outDir, "report.js"), fill(reportTpl, app));
  fs.writeFileSync(path.join(outDir, app.slug + ".sgmodule"), fill(modTpl, app));
}
console.log(CHECK ? "[check] ok" : "[build] done -> dist/");
