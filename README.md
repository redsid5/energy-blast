# Energy Blast

Real-time visual effects driven by your hands, face and voice, running entirely in the browser.
Charge an energy ball between your hands, clap for a shockwave, snap for roses, wave to launch sky rockets, smile for a flower crown.
Every effect is triggered live by what you do in front of the webcam. Nothing is pre-recorded.

**Live:** https://redsid5.github.io/energy-blast/

## Gestures

| You do | It does |
|---|---|
| ⚡ Make a fist and twist your wrist back and forth (palm side, then back side) | An energy ball charges in your fist with lightning, sparks and a glowing aura around your body. About three twists fill it. Open your hand to fire. (Circling both open hands also works.) |
| 💥 Fire the charge | A beam shoots into the sky, the screen ripples, flowers burst out, the room goes dark and fireworks write a message in the sky |
| 👏 Clap | Shockwave and sparks where your hands meet. Three claps in a row launch sky shots. |
| 🫰 Snap your fingers | Pink wave, roses burst from your fingers, petals rain down |
| 👋 Wave | Sky rockets launch from your hand |
| 😊 Smile | A flower crown grows on your head and your cheeks blush |
| 🫶 Heart hands | Hold it: the heart beats and fills with stars. After four beats: slow-motion petal burst, floating lanterns, a heart in the sky, then the message |
| ☝️ Point with one finger | Draw with light |
| 🌸 Hold up your open hand with your forearm in view | You're holding a bouquet of lilies made of glowing points and lines; they bloom, sway and turn in 3D and stay in your hand when you close it |
| 👌 Hold an OK sign (thumb and index touching, other fingers up) | A rose forms between your fingers, made entirely of the words "I love you" in 60+ languages. The words fly in from all over the screen, the petals open and the rose turns in 3D. Let go and the words drift away. |
| 🤍 Sign "I miss you" (ASL: index finger touches your chin, then pulls away) | Fireworks reply with a message |

The two sky messages can be changed on the start screen or with `?msg=...&reply=...` in the URL.

No webcam? Use **Try with mouse & keyboard**: drag circles to charge, then `C` clap, `S` snap, `W` wave, `M` smile, `J` heart, hold `K` for the heartbeat, `N` for the finale, hold `P` to draw, `I` for the sign, `L` for the lilies, `O` for the rose, `Space` to fire.

Your room is removed by default, so only you show against a night sky (body segmentation runs every frame). Press `B` or the Background button to bring the room back.

While running: `H` hides the UI, `D` shows the tracking skeleton, `F` fullscreen, `R` reset. **Record** saves a video of the effects with sound.

## How it works

```
webcam ──► MediaPipe Hands (21 pts × 2) ─┐
       ├─► MediaPipe Face Mesh (468 pts) ─┼─► One Euro filter ─► gesture engine ─► effects
       └─► Selfie segmentation (mask) ────┘                          ▲
mic ─────► transient detector + spectral centroid ───────────────────┘
```

- **Liquid light**: a real-time incompressible fluid solver on the GPU (Stam's Stable Fluids: semi-Lagrangian advection, vorticity confinement, 20-iteration Jacobi pressure solve, projection) over half-float ping-pong render targets. Every fingertip's velocity is injected each frame, and all of a frame's splats are batched into one pass. The solver goes idle when nothing is moving, so it costs nothing at rest.
- **Tracking**: three MediaPipe models run on every frame (hands every frame; with background removal on, the body mask every frame and the face every 3rd). Landmarks are mapped to mirrored screen space and smoothed with a [One Euro filter](https://gery.casiez.net/1euro/), so effects stay steady when you hold still but don't lag when you move fast.
- **Gesture engine** (`src/gestures/engine.ts`): hand shapes, motion and sound are fused. A sharp sound counts as a clap if your palms are close together, or a snap if your thumb and middle finger just touched; with no mic it falls back to vision only. The twist is detected by the index and pinky knuckles swapping sides as your forearm rotates; circling both hands is measured by accumulating angle around their moving centre. A clap still counts when the tracker loses a hand at the moment your palms touch. The smile is measured relative to your own neutral face, which is learned during the first seconds, so it works for different faces.
- **Rendering** (`src/fx/`): three.js with custom GLSL, 4× MSAA on a half-float HDR target, full device-pixel-ratio, and an optional 4K (3840 px) render mode while recording.
  - Background removal composites you over a minimal procedural night sky (fine twinkling stars, the odd shooting star, random sky rockets). Your face outline from Face Mesh is always merged into the body mask, so your face is never cut out. The body mask is temporally smoothed per pixel (fast where you move, slow where it's noise) to stop edge flicker.
  - Relighting: a rim light wraps the edges of your body in a soft tint after a snap or when the energy fires; while charging, the light stays in your hands.
  - Post: heat haze around the energy ball, volumetric light shafts and an anamorphic lens streak from the brightest light, shockwave distortion, bloom, highlight roll-off, split-tone grade, chromatic aberration, vignette and grain.
  - The camera feed is composited in a shader: the body mask creates the flame-like aura and lets the room darken behind you at night while you stay visible.
  - Particles are stateless on the GPU. Each one stores its spawn state once, and the vertex shader computes its position at any time in closed form (drag, gravity, or homing toward a target for the sky writing). Up to 69,000 particles live at once with no per-particle CPU work.
  - The energy ball and beam are procedural noise shaders. Post-processing adds a screen-space shockwave distortion, bloom, chromatic aberration, vignette and grain.
  - Performance: each camera frame is processed once (`requestVideoFrameCallback`), the body mask is smoothed with canvas blending (no GPU readback), effects follow hands eased at screen rate, and resolution adapts if the frame rate drops.
  - Claps and snaps are heard by an AudioWorklet on the audio thread, which only accepts sharp transients, so frame-rate dips don't drop them.
  - Roses, tulips, sunflowers, daisies, lotus, cherry blossom, hibiscus, asters, marigolds, petals and hearts are drawn procedurally into a texture atlas at startup. There are no image assets.
- **Audio** (`src/audio/`): all sounds are synthesized with Web Audio. Mic input goes through a high-pass filter into an onset detector. Recording mixes the canvas, the effect sounds and the mic with `MediaRecorder`.

## Run it locally

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # gesture detection unit tests (Vitest)
npm run build    # type-checks, then outputs to docs/ (served by GitHub Pages)
```

Camera access needs `localhost` or HTTPS. A laptop or desktop with a GPU works best.

## Privacy

Video and audio are processed on your device. Nothing is uploaded or stored unless you press Record, which saves the file to your own computer.

## Stack

TypeScript · Vite · three.js (WebGL, GLSL) · MediaPipe Hands / Face Mesh / Selfie Segmentation · Web Audio API · MediaRecorder

Built by [Siddartha Reddy Munugala](https://github.com/redsid5). MIT licensed.
