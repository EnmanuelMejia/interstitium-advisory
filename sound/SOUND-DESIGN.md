# Interstitium Advisory — 3D Sound Design

Owner order 2026-12-12 19:53 EST: "add 3D sound effects and 3D sound to my
advisory website." Implemented in source 2026-12-12; deploy staged via
`sound/DEPLOY-BRIEF.md` (the site lane deploys; this document is the design
of record).

## What already existed (read before designing)

The homepage already carried a hero sound system in `hero.js`: an ElevenLabs
voiceover (`/assets/hero-voice.mp3`, "the practice in twenty seconds") plus a
looping ambient bed (`/assets/hero-bed.mp3`), behind an explicit toggle
button, with the voice routed through an HRTF `PannerNode`. That system is
homepage-only and narration-only. This design **extends** it into a site-wide
spatial sound layer — it does not replace it, and it ducks its own ambient
layer while the hero voice is playing so the two never compete.

## Design language

Interstitium Advisory is the paid consulting practice. The sound language is
therefore **restrained and premium** — the acoustic equivalent of the site's
deep-navy / gold / platinum visual system. It is deliberately *not* the Labs
cinematic treatment: no stingers, no sweeps, no trailer hits, nothing that
performs. Every sound is short, warm, low in the mix, and easy to ignore.
If a visitor never turns sound on, they miss nothing.

Three layers, in descending order of importance:

### 1. The sonic mark — "the fifth"

A two-note rising perfect fifth (A4 → E5), warm triangle + sine partials with
a soft sub-octave foundation, ~1.1 s, swelling in and decaying naturally.
A fifth is the interval of competence and resolve — no melody, no jingle.
It plays exactly once per enable: when the visitor turns sound on. It is
never used as a notification, never repeated, never attached to errors.

### 2. Positional UI feedback (HRTF spatialized)

- **Hover tick** — a 45 ms filtered blip (≈1240 Hz, −30 dB under the mark),
  panned in 3D space to the *actual on-screen position* of the element being
  hovered: an element on the left of the viewport sounds from the left.
  Fine-pointer devices only; suppressed entirely under
  `prefers-reduced-motion`.
- **Focus tick** — a slightly lower, softer blip (≈880 Hz) on keyboard
  focus-visible, panned to the focused element's position. This is the
  keyboard user's equivalent of the hover tick and gives spatial orientation
  without ever speaking over a screen reader (it is a tone, not speech, and
  carries no information the focus outline doesn't already carry visually).
- **Commit confirm** — a quiet two-partial settle (E5 + B5) on primary
  actions only: `.button`, `a.cta`, form submit buttons. Ordinary links do
  not confirm; the sound is reserved for commitment, so it keeps meaning.
- **RFQ success settle** — a gentle two-note descent (E5 → A4) when the RFQ
  success panel appears, confirming the inquiry landed. Fires only on the
  real success state (the panel becoming visible), matching rfq.js's own
  "success only on a real 200/201" rule.

### 3. Ambient layer

A synthesized low pad — A2/E3/A3 partials through a 420 Hz lowpass, breathing
on a ~14 s LFO cycle, sitting ≈ −33 dB under the mark — present only while
sound is on, only on the page the visitor is reading. It pauses when the tab
is hidden and ducks to near-silence while the hero voiceover plays. It is
atmosphere, not music: no rhythm, no melody, nothing to follow. Suppressed
under `prefers-reduced-motion` (a visitor who asked for less stimulation
gets none of it).

## Hard constraints (non-negotiable, all implemented)

1. **No autoplay, ever.** Browsers block it and the design doesn't want it.
   The `AudioContext` is created and resumed only inside a real user
   gesture. On a first visit, sound is **OFF**.
2. **Obvious, persistent toggle.** A fixed pill at the lower-right of every
   page — gold dot lit when on, "Sound on/off" text, a real `<button>` with
   `aria-pressed`. It is in the tab order and reachable on every page.
3. **Returning-visitor opt-in.** A stored "on" preference never starts audio
   by itself: it *arms* the system, and the visitor's first interaction
   (pointer or key) starts it — still gesture-gated, still one click of the
   toggle away from silence.
4. **Instant mute.** Toggling off ramps the master bus to zero in ~50 ms
   and suspends the context. There is no fade-out tail to wait through.
5. **`prefers-reduced-motion` respected.** Reduced-motion visitors get no
   hover ticks and no ambient pad — only deliberate, action-linked feedback
   (mark on enable, commit confirm) at reduced level.
6. **Screen-reader safe.** All sounds are non-speech tones; no state is
   carried by sound alone (the toggle's state is its `aria-pressed` and its
   visible label/dot); nothing is injected into live regions; the toggle is
   a native button with a clear accessible name.
7. **Fail-open.** The whole module is wrapped so any error — no Web Audio,
   a blocked context, a missing element — leaves the page exactly as it was,
   matching the site's existing `hero.js` discipline.
8. **Zero audio assets.** Every sound is synthesized with the Web Audio API
   (oscillators + filtered noise-free partials). No downloads, no licensed
   audio, no spend, nothing to add to the postcheck asset list.

## Technical shape

- One module: `/sound.js` (root, alongside `hero.js` / `rfq.js`), loaded
  `defer` on all nine pages. Styles appended to `styles.css` (`.sound-toggle`).
- Chain per voice: `OscillatorNode → GainNode (envelope) → PannerNode
  (HRTF, position from the element's viewport rect) → master GainNode →
  DynamicsCompressor → destination`. Element position maps to panner
  position: x = viewport-relative centre (−0.85…+0.85), y = 0.15, z = −1.3.
- The context is created lazily on first enable; short-lived panners are
  created per blip and garbage-collected with the envelope.
- Performance: no timers except the pad's LFO (an `OscillatorNode`, not JS),
  no rAF loop, event delegation only. CPU when idle-with-sound-on is the
  pad's three oscillators — negligible. Added page weight: see
  DEPLOY-BRIEF.md (measured, not estimated).

## What this design refuses

- No sound on page load, scroll, or reveal animations (motion already
  carries those; sound would be noise).
- No hover sound on touch devices (there is no hover; taps get the commit
  confirm where applicable).
- No error buzzes, no form-field keypress sounds, no sound on the portal's
  authenticated surfaces (the module ships on the nine public pages only —
  a client working in the portal is working, not browsing).
