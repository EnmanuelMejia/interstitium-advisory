/**
 * First-party analytics config (public, client-side) — Interstitium Advisory.
 *
 * Endpoint is same-origin: the advisory worker proxies POST
 * /api/analytics/ingest server-side to the flagship ingest (the fold in
 * the NOAH_STATS KV namespace), the same pattern as /api/lead — so no
 * cross-origin dependency exists and the site's CSP stays 'self'.
 * Aggregates only: no IPs, no user ids, no raw payloads are stored.
 * Data-location contract: estate TELEMETRY-BASELINE.md.
 */
window.IL_ANALYTICS = {
  endpoint: "/api/analytics/ingest", // same-origin; worker proxies to flagship ingest
  site: "advisory",
  sampleRate: 1,
  maxBuffer: 400,
  version: 1
};
