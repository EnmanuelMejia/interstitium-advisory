/**
 * Interstitium — privacy-friendly first-party analytics (property edition)
 *
 * Adapted 2026-12-08 from the flagship client
 * (apex-audit/docs/assets/il-analytics.js) for the estate's static
 * properties (interstitiumadvisory.com, enmanueldmejia.com). Same wire
 * format ({ n, t, p, lang, props }) to the estate ingest at
 * /api/analytics/ingest — same-origin on each property; the property
 * worker proxies it server-side to the flagship fold in the NOAH_STATS
 * KV namespace, namespacing each event's path as /@<site><path> and
 * stamping props.site, so per-property pageviews stay separable inside
 * the shared per-day aggregates (see TELEMETRY-BASELINE.md).
 *
 * API: ILAnalytics.track(name, props)
 * Ring buffer: localStorage `il.analytics.v1`
 * Attribution: first-touch UTM + referral code persisted in localStorage
 * `il_utm` / `il_ref` and attached to funnel events (flagship semantics,
 * including the affiliate-code derivation).
 *
 * Visitors & sessions: a random first-party id is generated and kept
 * ONLY in this browser's localStorage (`il.vid`) — it is never
 * transmitted. The boot that creates it emits one `visitor_new` event;
 * the first boot of each browser session emits one `session_start`.
 * The store therefore stays aggregates-only, exactly the flagship
 * privacy posture: no ids, no IPs, no raw payloads are stored.
 */
(function (global) {
  "use strict";

  var BUF_KEY = "il.analytics.v1";
  var UTM_KEY = "il_utm";
  var REF_KEY = "il_ref";
  var VID_KEY = "il.vid";
  var SID_KEY = "il.sid";
  var UTM_FIELDS = ["utm_source", "utm_medium", "utm_campaign", "utm_content"];
  var FUNNEL_EVENTS = {
    page_view: true, session_start: true, visitor_new: true,
    rfq_start: true, rfq_submit: true, rfq_success: true,
    calendly_click: true, contact_click: true, cta_click: true
  };
  var cfg = global.IL_ANALYTICS || {};
  var SITE = typeof cfg.site === "string" ? cfg.site : "";
  var maxBuffer = cfg.maxBuffer || 400;
  var sampleRate = typeof cfg.sampleRate === "number" ? cfg.sampleRate : 1;

  function readBuf() {
    try {
      var raw = global.localStorage.getItem(BUF_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function writeBuf(arr) {
    try {
      global.localStorage.setItem(BUF_KEY, JSON.stringify(arr.slice(-maxBuffer)));
    } catch (e) {}
  }

  function pagePath() {
    try { return global.location.pathname || "/"; } catch (e) { return "/"; }
  }

  function currentLang() {
    try {
      return (global.document.documentElement && global.document.documentElement.lang) || "en";
    } catch (e) { return "en"; }
  }

  /* ---- First-touch attribution (flagship semantics) ---- */
  function cleanAttributionValue(v) {
    if (v == null) return "";
    return String(v).replace(/[\u0000-\u001f\u007f|]/g, " ").trim().slice(0, 64);
  }

  function captureAttribution() {
    try {
      var params = new URLSearchParams(global.location.search || "");
      var utm = {};
      var hasUtm = false;
      for (var i = 0; i < UTM_FIELDS.length; i++) {
        var v = cleanAttributionValue(params.get(UTM_FIELDS[i]));
        if (v) { utm[UTM_FIELDS[i]] = v; hasUtm = true; }
      }
      if (hasUtm && !global.localStorage.getItem(UTM_KEY)) {
        try { global.localStorage.setItem(UTM_KEY, JSON.stringify(utm)); } catch (e) {}
      }
      var ref = cleanAttributionValue(params.get("ref"));
      if (ref && !global.localStorage.getItem(REF_KEY)) {
        try { global.localStorage.setItem(REF_KEY, ref); } catch (e) {}
      }
      /* Affiliate codes ride utm_content (aff_<code>) with
         utm_source=affiliate; derive il_ref from them, last-click for
         affiliate codes only (mirrors the flagship client). */
      var affCode = "";
      if (utm.utm_source === "affiliate" && /^aff_[A-Za-z0-9_-]{10,64}$/.test(utm.utm_content || "")) {
        affCode = utm.utm_content;
      } else if (/^aff_[A-Za-z0-9_-]{10,64}$/.test(ref)) {
        affCode = ref;
      }
      if (affCode) {
        try {
          global.localStorage.setItem(REF_KEY, affCode);
          global.localStorage.setItem("il_ref_at", String(Date.now()));
        } catch (e) {}
      }
    } catch (e) {}
  }

  function getAttribution() {
    var out = { utm: null, ref: "" };
    try {
      var raw = global.localStorage.getItem(UTM_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") out.utm = parsed;
      }
    } catch (e) {}
    try { out.ref = global.localStorage.getItem(REF_KEY) || ""; } catch (e) {}
    return out;
  }

  function enrichAttribution(name, props) {
    if (!FUNNEL_EVENTS[name]) return props;
    captureAttribution();
    var a = getAttribution();
    if (!a.utm && !a.ref) return props;
    var out = {};
    for (var k in props) { if (Object.prototype.hasOwnProperty.call(props, k)) out[k] = props[k]; }
    if (a.utm) {
      for (var i = 0; i < UTM_FIELDS.length; i++) {
        var f = UTM_FIELDS[i];
        if (a.utm[f] && out[f] == null) out[f] = a.utm[f];
      }
    }
    if (a.ref) {
      if (out.ref_code == null) out.ref_code = a.ref;
      if (name !== "page_view" && out.ref == null) out.ref = a.ref;
    }
    return out;
  }

  function beacon(evt) {
    var endpoint = cfg.endpoint;
    if (!endpoint) return;
    var body = JSON.stringify(evt);
    try {
      if (global.navigator && typeof global.navigator.sendBeacon === "function") {
        if (global.navigator.sendBeacon(endpoint, new Blob([body], { type: "application/json" }))) return;
      }
    } catch (e) {}
    try {
      fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: body,
        keepalive: true,
        mode: "cors",
        credentials: "same-origin"
      }).catch(function () {});
    } catch (e2) {}
  }

  function track(name, props) {
    if (!name) return null;
    if (sampleRate < 1 && Math.random() > sampleRate) return null;
    var rawProps = props && typeof props === "object" ? props : {};
    if (SITE && rawProps.site == null) {
      var withSite = {};
      for (var k in rawProps) { if (Object.prototype.hasOwnProperty.call(rawProps, k)) withSite[k] = rawProps[k]; }
      withSite.site = SITE;
      rawProps = withSite;
    }
    var evt = {
      n: String(name),
      t: Date.now(),
      p: pagePath(),
      lang: currentLang(),
      props: enrichAttribution(String(name), rawProps)
    };
    var buf = readBuf();
    buf.push(evt);
    writeBuf(buf);
    beacon(evt);
    try {
      global.document.dispatchEvent(new CustomEvent("il:analytics", { detail: evt }));
    } catch (e) {}
    return evt;
  }

  function getBuffer() { return readBuf(); }
  function clearBuffer() {
    try { global.localStorage.removeItem(BUF_KEY); } catch (e) {}
  }
  function getAttributionPublic() { return getAttribution(); }

  /* ---- Visitor / session markers (id never leaves the browser) ---- */
  function randomId() {
    try {
      var bytes = new Uint8Array(16);
      global.crypto.getRandomValues(bytes);
      var hex = "";
      for (var i = 0; i < bytes.length; i++) {
        hex += ("0" + bytes[i].toString(16)).slice(-2);
      }
      return hex;
    } catch (e) {
      return "v" + Date.now().toString(36) + Math.floor(Math.random() * 1e9).toString(36);
    }
  }

  function visitorIsNew() {
    try {
      if (global.localStorage.getItem(VID_KEY)) return false;
      global.localStorage.setItem(VID_KEY, randomId());
      return true;
    } catch (e) { return false; }
  }

  function sessionIsNew() {
    try {
      if (global.sessionStorage.getItem(SID_KEY)) return false;
      global.sessionStorage.setItem(SID_KEY, randomId());
      return true;
    } catch (e) { return false; }
  }

  /* ---- Auto-bound clicks: conversion surfaces on both properties ---- */
  function bindAuto() {
    global.document.addEventListener("click", function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var el = t.closest("[data-il-track], a[href]");
      if (!el) return;
      var href = el.getAttribute("href") || "";
      var name = el.getAttribute("data-il-track");
      if (!name) {
        if (/calendly\.com/i.test(href)) name = "calendly_click";
        else if (/^mailto:/i.test(href)) name = "contact_click";
        else if (/^tel:/i.test(href)) name = "contact_click";
        else if (el.classList.contains("cta") || el.classList.contains("button") ||
                 el.classList.contains("btn") || el.hasAttribute("data-il-cta")) name = "cta_click";
        else return;
      }
      /* mailto:/tel: hrefs are never transmitted (an RFQ mailto carries
         the sender's whole brief); only the scheme is recorded. */
      var safeHref = /^(mailto|tel):/i.test(href) ? href.split(":")[0].toLowerCase() + ":" : href.slice(0, 200);
      track(name, {
        href: safeHref,
        id: el.id || null,
        text: (el.textContent || "").trim().slice(0, 80)
      });
    }, true);
  }

  /* ---- RFQ form funnel (both properties run the same intake form:
     #rfq-form with a #rfq-done success panel — advisory rfq.js,
     portfolio consulting.js) ---- */
  function bindForms() {
    var form = global.document.getElementById("rfq-form");
    if (!form) return;
    var started = false;
    function start() {
      if (started) return;
      started = true;
      track("rfq_start", {});
    }
    form.addEventListener("focusin", start);
    form.addEventListener("input", start);
    form.addEventListener("submit", function () { track("rfq_submit", {}); });
    var done = global.document.getElementById("rfq-done");
    if (done && typeof global.MutationObserver !== "undefined") {
      var sent = false;
      var mo = new global.MutationObserver(function () {
        if (!sent && !done.hidden) {
          sent = true;
          track("rfq_success", {});
          mo.disconnect();
        }
      });
      mo.observe(done, { attributes: true, attributeFilter: ["hidden"] });
      if (!done.hidden) { sent = true; track("rfq_success", {}); mo.disconnect(); }
    }
  }

  function boot() {
    captureAttribution();
    var isNewVisitor = visitorIsNew();
    var isNewSession = sessionIsNew();
    track("page_view", {
      title: global.document.title || "",
      ref: (global.document.referrer || "").slice(0, 200)
    });
    if (isNewSession) track("session_start", {});
    if (isNewVisitor) track("visitor_new", {});
    bindAuto();
    bindForms();
  }

  global.ILAnalytics = {
    track: track,
    getBuffer: getBuffer,
    clearBuffer: clearBuffer,
    getAttribution: getAttributionPublic
  };

  if (global.document.readyState === "loading") {
    global.document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(typeof window !== "undefined" ? window : this);
