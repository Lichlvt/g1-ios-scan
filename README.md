# g1-ios-scan

Passive, **read-only** SKU enumerator for iOS, driven by a Shadowrocket MITM
module. It decrypts a single app host, regex-scans each response body for
subscription SKU ids, stores them locally on the device, and renders a local
report page. It never modifies upstream traffic — every script path ends in
`$done({})` (scanner) or short-circuits with its own response (report page).

This is an offer **discovery** tool (what the server returns), not a purchase
tool. Seeing a SKU does not make it claimable; eligibility is enforced
server-side.

## Layout

```
apps.json                 app configs (one entry per app)
src/*.template.*          templates (scanner / report / module)
tools/build.cjs           generator
dist/<slug>/              generated scan.js, report.js, <slug>.sgmodule
```

## Add another app

1. Add an entry to `apps.json`. Minimum fields:
   ```json
   { "slug": "my-app", "name": "My App",
     "mitmHost": "api.example.com",
     "tokenGroup": "com\\.example\\.|prefix2\\." }
   ```
   `tokenGroup` is a regex alternation of SKU id prefixes (escape dots).
   Optional overrides: `hostPattern`, `reportPattern`, `reportPath`, `storeKey`.
2. Rebuild, pinning the base to an immutable commit SHA:
   ```
   node tools/build.cjs --base https://cdn.jsdelivr.net/gh/<user>/g1-ios-scan@<SHA>
   ```
3. Commit, push, then add `dist/<slug>/<slug>.sgmodule` to Shadowrocket.

**Caveat:** this only works when the app fetches its catalog from its own
backend host (like `one.google.com`). Apps that read prices through Apple
StoreKit (`buy.itunes.apple.com`, signed payloads) are not MITM-enumerable.

## Checks

```
node tools/build.cjs --check
```
