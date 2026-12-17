/* ===== RFQ form — Interstitium Advisory intake (2026-12-08) =====
 * Same two-step conversion path as the PF-B portfolio funnel:
 *   Step 1: POST the inquiry to /api/lead on THIS origin; the advisory
 *     worker proxies it server-side to the flagship lead pipeline
 *     (https://interstitiumlabs.dev/api/lead), so no cross-origin CORS
 *     dependency exists. Contract (flagship handleLead): required email,
 *     source in LEAD_SOURCES, consent === true; honeypot -> silent 200
 *     drop; 429 -> rate_limited; unknown fields are stripped, so the
 *     full structured brief does NOT ride this POST —
 *   Step 2 (success panel): a pre-addressed mailto to
 *     rfq@interstitiumadvisory.com carrying the full brief + Calendly.
 * Source: "advisory-domain" is sent first (the assigned source for this
 * property). The flagship enum does not carry it yet, so on a
 * 400 {error:"source"} the handler retries ONCE with "portfolio", then
 * "portfolio-footer" — the PF-B fallback chain — so the inquiry is
 * recorded today; attribution rides utm_campaign "pf-b-consulting" and
 * utm_source "advisory-site" either way. Flagship-side follow-up (add
 * "advisory-domain" to LEAD_SOURCES) is filed in the lane REPORT.md.
 * Success is shown ONLY on a real 200/201. */
(function () {
  "use strict";
  var form = document.getElementById("rfq-form");
  if (!form) return;
  var LEAD_URL = "/api/lead";
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var msgEl = document.getElementById("rfq-msg");
  var doneEl = document.getElementById("rfq-done");
  var btn = document.getElementById("rfq-submit");
  var mailtoEl = document.getElementById("rfq-mailto");

  function val(id) {
    var el = document.getElementById(id);
    return el ? (el.value || "").trim() : "";
  }
  function fail(text) {
    if (msgEl) { msgEl.textContent = text; msgEl.hidden = false; }
    if (btn) { btn.disabled = false; btn.textContent = "Submit work assignment"; }
  }
  function post(payload) {
    return fetch(LEAD_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(payload)
    }).then(function (res) {
      return res.text().then(function (txt) {
        var body = null;
        try { body = JSON.parse(txt); } catch (e) {}
        return { status: res.status, body: body };
      });
    });
  }
  function briefText(f) {
    var lines = [
      "WORK ASSIGNMENT RFQ — submitted at interstitiumadvisory.com/rfq",
      "",
      "Entity type: " + f.entity,
      "Organization: " + f.org,
      "Country: " + f.country,
      "Jurisdiction: " + (f.jurisdiction || "—"),
      "Contact: " + f.name + " <" + f.email + ">" + (f.phone ? " · " + f.phone : ""),
      "Assignment type: " + f.typeLabel,
      "Timeline: " + f.timeline,
      "Budget band: " + f.budget,
      "Solicitation / RFQ reference: " + (f.ref || "—"),
      "",
      "THE ASSIGNMENT:",
      f.scope,
      "",
      "— Sent from the Interstitium Advisory RFQ funnel. Reply to this email to reach the requester."
    ];
    return lines.join("\n");
  }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (msgEl) msgEl.hidden = true;
    var typeSel = document.getElementById("rfq-type");
    var f = {
      entity: val("rfq-entity"),
      org: val("rfq-org"),
      country: val("rfq-country"),
      jurisdiction: val("rfq-jurisdiction"),
      name: val("rfq-name"),
      email: val("rfq-email").toLowerCase(),
      phone: val("rfq-phone"),
      typeTag: typeSel ? typeSel.value : "",
      typeLabel: typeSel && typeSel.selectedIndex >= 0 ? typeSel.options[typeSel.selectedIndex].text : "",
      scope: val("rfq-scope"),
      timeline: val("rfq-timeline"),
      budget: val("rfq-budget"),
      ref: val("rfq-ref")
    };
    var consentEl = document.getElementById("rfq-consent");
    var consent = consentEl ? consentEl.checked : false;
    var hp = val("rfq-hp");

    if (!f.entity) { fail("Select the entity type — it routes the inquiry correctly."); return; }
    if (!f.org || f.org.length > 160) { fail("Name the organization (or yourself, if individual)."); return; }
    if (!f.country) { fail("Add the country — engagements run worldwide and jurisdiction matters."); return; }
    if (!f.name || f.name.length > 120) { fail("Add your name so the reply can be addressed to you."); return; }
    if (!f.email || f.email.length > 254 || !EMAIL_RE.test(f.email)) { fail("That email doesn't look right — check it and try again."); return; }
    if (!f.typeTag) { fail("Select the assignment type."); return; }
    if (!f.scope || f.scope.length > 4000) { fail("Describe the assignment — a few sentences on the deliverable is enough to start."); return; }
    if (!f.timeline) { fail("Select a timeline."); return; }
    if (!f.budget) { fail("Select a budget band — 'To be determined' is a fine answer."); return; }
    if (!consent) { fail("Tick the consent box so the inquiry can be recorded and answered — the send only happens with your consent."); return; }

    if (btn) { btn.disabled = true; btn.textContent = "Recording…"; }
    var payload = {
      name: f.name, email: f.email,
      source: form.getAttribute("data-rfq-source") || "advisory-domain",
      consent: true, honeypot: hp,
      interest_tag: f.typeTag,
      utm_source: "advisory-site", utm_medium: "rfq-form", utm_campaign: "pf-b-consulting",
      referrer: location.href
    };
    var FALLBACKS = ["portfolio", "portfolio-footer"];
    function attempt() {
      return post(payload).then(function (r) {
        if (r.status === 200 || r.status === 201) { succeed(); return null; }
        if (r.status === 400 && r.body && r.body.error === "source" && FALLBACKS.length) {
          payload.source = FALLBACKS.shift();
          return attempt();
        }
        handleErr(r);
        return null;
      });
    }
    attempt().catch(function () {
      fail("Something interrupted the send — check your connection and try again, or email rfq@interstitiumadvisory.com directly.");
    });

    function succeed() {
      var subject = "Work assignment RFQ — " + f.org + " (" + f.entity + ")";
      var href = "mailto:rfq@interstitiumadvisory.com?subject=" +
        encodeURIComponent(subject) + "&body=" + encodeURIComponent(briefText(f));
      if (mailtoEl) mailtoEl.setAttribute("href", href);
      form.hidden = true;
      if (doneEl) doneEl.hidden = false;
      if (doneEl) doneEl.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    function handleErr(r) {
      if (r.status === 429) { fail("Too many submissions right now — wait a minute and try again, or email rfq@interstitiumadvisory.com directly."); return; }
      if (r.status === 400) { fail("The lead system rejected that entry — check the email and try again, or email rfq@interstitiumadvisory.com directly."); return; }
      fail("The lead system is unavailable right now — nothing was recorded. Email rfq@interstitiumadvisory.com or book a call at calendly.com/edmejia instead.");
    }
  });
})();
