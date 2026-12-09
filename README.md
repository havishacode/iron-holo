# HoloHand (gesture-agent-3d)

Control exploded 3D models with your bare hands. Your webcam is the background, a hand skeleton and a gold ring follow your hand,
and each model is a glowing point cloud that pulls apart into labelled parts so you can see what is inside.

Hand tracking runs entirely in the browser (MediaPipe + Three.js): the camera feed is never uploaded.
Optional extras (voice, AI answers, object scan) are described under **JARVIS** and **Privacy** below.

## Run

Needs Node.js 18+ and Chrome, Edge or Safari.

```bash
npm install
npm run dev
```

Open the URL Vite prints (normally http://localhost:5173) and click **Start camera**. Camera only works on `http://localhost` or `https`.
`npm install` copies the MediaPipe WASM and downloads the hand model into `public/`. If that download is blocked, the app fetches both from a CDN at runtime.

## Deploy to Vercel

Fully static, no server, no environment variables. `vercel.json` already pins everything, so any of these work:

```bash
npm run build          # → dist/  (23 files, ~27 MB mostly MediaPipe WASM)
npx vercel             # or push and import the repo on vercel.com
```

| Setting | Value |
|---|---|
| Framework preset | Vite |
| Install command | `npm ci` |
| Build command | `npm run build` |
| Output directory | `dist` |
| Node version | default (18+) |

The build output contains `index.html`, hashed `assets/`, plus `models/hand_landmarker.task` and `wasm/` copied from `public/`.
Those two folders are **not in the zip** — `npm ci` runs `scripts/setup.mjs`, which copies the WASM out of `node_modules` and downloads the
hand model into `public/`. If that download is blocked during a Vercel build the app simply fetches both from the CDN in the browser.

HTTPS on `*.vercel.app` is what lets the camera start there; `http://localhost` is the only other origin browsers allow it on.

## Models

Iron Man Armor (prototype: helmet, faceplate, eye optics, arc reactor, chest plate, power conduits, waist and pelvis, pauldrons, upper arms, gauntlets, repulsors, thighs, shins, boots, boot thrusters, joint actuators) ·
Turbofan Jet Engine (fan, guide vanes, compressors, combustor, turbines, shaft, nozzle) ·
Radial Aircraft Engine (crankcase, 9 cylinders, pistons, rods, crankshaft, exhaust ring, supercharger) ·
Sports Car (body panels, chassis, engine, drivetrain, seats, wheels, brakes) ·
Human Brain (4 lobes, cerebellum, brainstem, corpus callosum, thalamus, hippocampus, amygdala, hypothalamus)

## Gestures

| Gesture | Effect |
|---|---|
| Open hand slowly | Explode the model. The white arc on the gold ring shows how far. |
| Close your hand / fist | Pull it back together |
| Move or twist your hand | Rotate and tilt the model |
| Point (index finger) | Highlight the part under your fingertip. Hold still to lock it. |
| Pinch while over a part | Grab it, drag it out, release to snap it back |
| Two hands | Move them apart or together to zoom |
| Peace sign (hold ~0.3 s) | Jump to the next model |

## Mouse and keyboard

Drag = rotate · scroll = zoom · click a part = inspect it · `Space` = explode / assemble · `←` `→` or `1`–`5` = switch model (or previous/next step in the assembly guide) · `R` = reset view · `H` = HUD · `V` = microphone · `A` = assembly guide · `Esc` = leave the guide.
Sliders in the left panel control the explosion and its intensity. The top-right buttons toggle camera background, hand skeleton, labels and fullscreen.


## JARVIS, HUD and the smart features

**HUD** (`H`, or the top-right button). A cyan overlay in the style of the suit's display: heading tape and pitch ladder that follow the model's rotation, a reticle around the model, an explode gauge, live telemetry (model, parts, assembly %, tracking, voice, FPS), a target-lock bracket with a callout on the highlighted part, and a scan-in sweep whenever a model loads. All numbers are real, nothing is faked. It respects `prefers-reduced-motion`.

**Voice** (`V`, or the mic button). Chrome, Edge and Safari. Say "Jarvis" followed by a command, or press the mic and just talk. After a command you have about six seconds to follow up without repeating the wake word. JARVIS answers aloud (toggle with the speaker button) and pauses listening while he talks so he never hears himself. Pick a voice and a style (Natural, Robot, Deep machine, Chirpy droid) in the JARVIS panel; styles change pitch and pacing, and pick a built-in robotic voice if your device has one (macOS and iOS do). Chrome's online Google voices ignore pitch, so for the strongest robot effect choose a local voice from the list. Typing in the JARVIS box works in every browser and uses the same commands.

| Say | Does |
|---|---|
| "explode", "explode to 40 percent", "put it back together" | explode / collapse |
| "start assembly", "next", "back", "repeat", "play", "pause", "go to step three", "exit assembly" | assembly guide |
| "show the helmet", "highlight the arc reactor" | select a part |
| "what does the repulsor do?" | reads the part card |
| "why is the faceplate gold?", "how does it work?" | asks Claude, with the model and selected part as context |
| "load the jet engine", "next model", "suit up" | switch models |
| "zoom in", "rotate left", "show me the back", "stop spinning", "reset" | camera |
| "hide the labels", "HUD off", "mute", "full screen" | interface |
| "scan this" | identify what the camera sees, and load a matching model |
| "add note: check the seal", "clear the note", "copy the share link" | notes and sharing |
| "status", "help" | status readout, command list |

**Teach JARVIS your own phrases.** Say "Jarvis, when I say movie time, say enjoy the show", or "when I say party, do explode and rotate left". "Forget movie time" removes one, and "what have I taught you" lists them. There is also a **Teach JARVIS** form in the panel. A phrase can reply, run commands (anything from the table above, in order; add `wait 2000` to pause), or both. Taught phrases are saved in that browser only. For phrases everyone should have, edit `src/custom-commands.js`: it already holds a few ("what time is it", "tell me a joke", "who are you", and "showtime", a short automatic demo). A taught or built-in phrase wins over a normal command with the same words.

**Assembly guide.** Parts fly in one step at a time, in the order the suit is built, with JARVIS narrating. The not-yet-built parts stay as a faint blueprint. Play runs the whole sequence. In camera mode the peace sign advances a step. Other models get a generic guide (one part per step, in listed order). To write a custom one, add an `assembly: [{ parts: ['Part name'], title, text }]` array to a model.

**Notes and share links.** Notes are saved per part in your browser (`localStorage`). "Copy share link" puts the model, explode level, angle, zoom, selected part and your notes for that model into the URL hash, so there is nothing to host. Opening such a link restores the view and shows the notes as read-only "shared notes".

### Enabling AI answers and object scan

Questions and scan call an AI model through two small server routes, `api/ask.js` and `api/scan.js`, so the key is never in the browser. Without a key, "what does X do" still works from the part cards and everything else works as before.

Pick one provider (Gemini has a free tier, no billing needed):

| Provider | Variable | Notes |
|---|---|---|
| Google Gemini (free tier) | `GEMINI_API_KEY` | Either a key from https://aistudio.google.com/apikey (starts `AIza`) or a Vertex AI express-mode key from Google Cloud (starts `AQ.`). The server picks the right Google endpoint from the prefix; override with `GEMINI_BACKEND=gemini` or `vertex`. Optional `GEMINI_MODEL` takes a comma-separated list, tried in order. |
| Anthropic Claude (paid) | `ANTHROPIC_API_KEY` | Optional `ANTHROPIC_MODEL`. |

If both are set, Gemini is used unless `AI_PROVIDER=anthropic`.

```bash
cp .env.example .env     # paste your key after GEMINI_API_KEY=
npm run dev              # the Vite dev server serves /api/* from the same code
```

On Vercel, add the variable under Project, Settings, Environment Variables, then redeploy. `.env` is git-ignored. Never prefix a key with `VITE_`.

Free tiers have low limits (a handful of requests per minute) and their models and quotas change. If JARVIS says the language core is at its limit, wait a minute. If every model fails, open AI Studio, see which models your key can use, and list them in `GEMINI_MODEL`. The routes also have their own small rate limit (20 questions and 6 scans per minute per IP, best effort on serverless).

### Privacy

- Hand tracking: local. The camera video never leaves the browser.
- Voice recognition: Chrome and Edge send microphone audio to their speech service while the mic is on (Safari may use on-device or Apple servers). If that matters to you, leave the mic off and type instead.
- Questions: the question, the model name, the part names and descriptions, and your last few exchanges go to your server and on to the AI provider you configured (Google or Anthropic).
- Scan: one downscaled JPEG frame goes to your server and on to that provider, only when you press Scan or say "scan this".
- Free tiers: providers' free tiers may use submitted content to improve their products. Read your provider's terms before scanning anything private, or use a paid key.

### Tests

`npm test` runs unit tests for the command parser, taught phrases and the share-link codec (Node 18+, no extra packages).

## Tips

- Even light and a plain background help. Keep your hand 40–80 cm from the camera, palm facing it.
- Open and close your hand slowly. The peace sign needs a short hold so it does not trigger by accident.
- If tracking feels twitchy, the thresholds are single numbers: pinch `0.42` in `src/gestureEngine.js`, and the openness mapping in `applyHands()` in `src/main.js`.

## Files

```
src/main.js          app loop, hand overlay, gesture -> action, labels, UI, JARVIS wiring, assembly guide, notes, share
src/hud.js           the heads-up display canvas
src/voice.js         wake word, speech recognition, JARVIS voice
src/commands.js      utterance -> intent (pure, unit-tested)
src/ai.js            client for /api/ask and /api/scan, offline fallback
src/share.js         share-link encode / decode (pure, unit-tested)
src/custom.js        taught-phrase matching and parsing (pure, unit-tested)
src/custom-commands.js  built-in phrases you can edit
api/                 Vercel functions (ask, scan) + shared logic in _core.js
src/handTracking.js  MediaPipe wrapper (2 hands, local files then CDN, GPU then CPU)
src/gestureEngine.js landmarks -> gesture, openness, smoothed palm / fingertip / pinch, wrist roll
src/scene.js         Three.js point-cloud renderer: explode, scatter transition, picking, part dragging
src/models/          shapes.js (point sampling) + jet / radial / car / brain definitions
```

To add a model: write a `build()` returning parts (`P(name, description, color, [I(cloud, explodeDirection)])`) and register it in `src/models/index.js`.
