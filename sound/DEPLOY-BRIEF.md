# Deploy Brief — Advisory site-wide 3D sound layer (2026-12-12)

**For:** the parent site lane. **From:** source implementation pass,
owner order 2026-12-12 19:53 EST. Design of record: `sound/SOUND-DESIGN.md`.
**Status: implemented in source, NOT deployed.** This lane does not deploy.

## What it is

A site-wide spatial sound layer for interstitiumadvisory.com: HRTF-positioned
UI ticks (panned to each element's real on-screen position), a synthesized
ambient pad, a two-note sonic mark on enable, and an RFQ-success settle —
all synthesized in Web Audio, all behind a persistent toggle, default OFF,
zero audio asset files. It extends the homepage hero sound in `hero.js`
(untouched) and ducks its pad while the hero voiceover plays.

## Files changed (all in `~/workspace/advisory-site/`)

| File | Change |
|---|---|
| `sound.js` | **NEW** — the entire sound module (10,551 B; 3,595 B gzip) |
| `styles.css` | Appended `.sound-toggle` block (+867 B; 469 B gzip) |
| `index.html`, `services.html`, `government.html`, `compliance.html`, `rfq.html`, `privacy.html`, `terms.html`, `license.html`, `404.html` | Added `<script src="/sound.js?v=20261212a" defer></script>` after the hero.js tag; stylesheet cache-bust bumped `?v=20261208b` → `?v=20261212a` |
| `sound/SOUND-DESIGN.md` | **NEW** — design of record (exclude from deploy or ship harmless; it sits outside the served root paths either way — see note) |
| `sound/DEPLOY-BRIEF.md` | This file |

**Total added page weight: 11,418 B raw / ≈4.1 KB gzip, one extra request
(the script; the stylesheet was already loaded). Zero media assets.**

Note: `sound/` is a documentation folder inside the assets dir. The deploy
config's `exclude_assets` does not list it, so the two .md files would be
uploaded as static assets (reachable at /sound/SOUND-DESIGN.md). Either add
`sound/` handling at deploy time or accept it — the flagship carries similar
docs; flagging, not blocking.

## Deploy steps (the site's existing route — do not improvise)

1. Build a lane manifest naming every file above with provenance
   (the 2026-12-08 rebuild was **refused by the attribution gate** without
   one; the gated re-run is the deploy of record).
2. Deploy with the canonical config:
   `deploy-worker-assets ~/workspace/advisory-deploy-config.json`
   (worker `interstitium-advisory`, custom domains apex + www;
   `run_worker_first` list form `/*` — unchanged by this work).
3. Add `/sound.js` to the postcheck `core` list in
   `~/workspace/advisory-deploy-config.json` and run the helper postcheck —
   all existing core paths must still 200 and `/_worker.js` must still 404.
4. Two-load live verification (the rebuild standard) against the checklist
   below, desktop + mobile, before reporting done.

## Live-verification checklist

- [ ] **Toggle presence/state** — fixed "Sound off" pill, lower-right, on all
      nine pages; gold dot unlit; in tab order; `aria-pressed="false"`.
- [ ] **No-autoplay proof** — fresh profile, no interaction: total silence,
      no AudioContext running (DevTools: context only appears after enable),
      including with `localStorage ia-sound-v1=on` pre-seeded (sound starts
      only at the first pointer/key gesture, never on load).
- [ ] **Enable** — click toggle: sonic mark plays once, dot lights, label
      reads "Sound on", ambient pad audible at low level on desktop.
- [ ] **Positional proof** — hover nav links left→right: ticks pan
      left→right (headphones). Keyboard-tab through the nav: focus ticks
      follow focus position.
- [ ] **Instant mute** — toggle off mid-pad: silence within ~100 ms, no tail.
- [ ] **Hero coexistence (homepage)** — start hero voice: pad ducks; hero
      voice/bed unaffected; stop hero voice: pad returns.
- [ ] **RFQ settle** — submit a test inquiry (test data, flagged): the
      two-note settle fires only when the success panel actually appears.
- [ ] **Reduced motion** — emulate `prefers-reduced-motion: reduce`: no
      hover ticks, no pad; mark + commit confirm still work.
- [ ] **Mobile Safari + Chrome (Android)** — toggle reachable and ≥48px,
      enable works after tap (gesture resume), no layout overlap with the
      RFQ form or footer, pad stops when tab is backgrounded.
- [ ] **Screen reader spot-check** — toggle announces as a pressed/unpressed
      button named "Site sound…"; no live-region chatter from any sound.
- [ ] **Performance** — added weight ≈4.1 KB gzip total; idle CPU with sound
      on ≈ 0 (three pad oscillators, no rAF/timers); no console errors on
      any page; Lighthouse performance within noise of pre-deploy.
- [ ] **CSP** — no violations: the module is an external same-origin script
      (site CSP is `script-src 'self'`), no inline script, no external
      requests, no media fetches.

## Stack notes (honest, from the source as read)

- **Nothing blocks the design.** The site is static HTML + three small
  same-origin scripts per page with a strict `script-src 'self'` CSP — the
  module fits that exactly (external file, no eval, no inline handlers).
- **Degradation 1 — hero sound is homepage-only by design.** Subpages get
  the full UI/ambient/mark layer but no narration; that matches the firm's
  restraint, it is not a defect.
- **Degradation 2 — two sound systems coexist on the homepage.** hero.js
  builds its own AudioContext for voice+bed; sound.js builds a second for
  the UI layer. They are coordinated (pad ducks under the voice) but not
  unified; a future consolidation could route the hero voice through the
  sound.js master bus. Not required for this ship.
- **Degradation 3 — portal surfaces excluded.** `/portal/*` and `/contract`
  are worker-generated (portal build in `advisory-portal-20261210/`), not
  files in this source tree, so the module does not reach them. Deliberate
  per the design (authenticated work surfaces stay silent); extending there
  is a portal-build change, not part of this unit.
