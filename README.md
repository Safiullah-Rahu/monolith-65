# MONOLITH // 65 — 3D storefront concept

<p align="center">
  <a href="docs/monolith-65-tour.mp4"><img src="docs/hero.jpg" alt="MONOLITH // 65 hero: a cream and charcoal 65% keyboard with brass accents on a black reflective floor, the MONOLITH wordmark behind it" width="100%"></a>
  <br>
  <a href="docs/monolith-65-tour.mp4"><b>Watch the 45-second tour (1080p60, MP4)</b></a>
</p>

A scroll-choreographed Three.js landing page for a fictional 65 % custom
mechanical keyboard, written with Claude Opus 5.5.

It is built only from code: the site loads no model, texture, image, HDR or
audio files. The board, its 67 keycaps and knurled knob are generated
geometry; the studio lighting, brushed-metal normals, legends and PCB
silkscreen are drawn at runtime; every keystroke sound is synthesised with Web
Audio. The only packaged assets are three open-source variable fonts (Inter,
Space Grotesk, JetBrains Mono) installed from npm.

`docs/` holds only screenshots and the video of the page; the site never loads them.

| | |
| --- | --- |
| ![Exploded view: six layers of the gasket stack with labels](docs/layers.jpg) | ![Live configurator: E-White case with copper accents beside the options panel](docs/configure.jpg) |
| ![Measured feel: keystrokes send ripples through a particle field under the board](docs/measured.jpg) | ![Reserve: the board flipped to show its brass weight, with the build summary](docs/reserve.jpg) |

> Concept page: the brand, prices, batch numbers and reviews are placeholders,
> and checkout is simulated (nothing is charged or sent).

## Run

```powershell
npm install
npm run dev        # http://localhost:4327
npm run build      # tsc --noEmit, then vite build into dist/
npm run preview    # serves dist/ on http://localhost:4328
npm run typecheck  # types only
```

Node 20+ is recommended.

## Map

| Path | What it holds |
| --- | --- |
| `src/config/product.ts` | Brand, palette, finishes, switches, plates, pricing/SKU, chapter camera states, copy |
| `src/webgl/SceneManager.ts` | Renderer, studio PMREM, key-light shadows, backdrop, lens shift, bloom + film-grade composer, adaptive quality |
| `src/webgl/studioEnvironment.ts` | Procedural product-photo lightbox (graded softbox, strips, bounce card, light table) baked into the PMREM |
| `src/webgl/shaders/backdrop.ts` | Full-screen studio backdrop (light pool, rim haze, smoke) and the film grade pass (aberration, vignette, grain) |
| `src/webgl/KeyboardModel.ts` | Procedural 67-key board: chassis + brass weight, gaskets/foam, PCB, plate, instanced switches and keycaps, rotary encoder, key springs |
| `src/webgl/ScrollChoreographer.ts` | Every 3D property as a pure function of scroll progress, then damped |
| `src/webgl/shaders/*` | Keycap patch, PCB underglow + ripples, acoustic wave, bokeh |
| `src/webgl/Atmosphere.ts` | Acoustic wave field and bokeh dust |
| `src/audio/thockSynth.ts` | Per-keystroke synth tuned by switch and plate |
| `src/core/KeyInteraction.ts` | Keyboard, hover and touch presses; the "Play Sound Test" cascade |
| `src/store/bagStore.ts` | Bag with merge-by-SKU, quantity cap, shipping progress, persistence |
| `src/components/*` | Navbar, chapter rail, drawers, preloader, sections |

## QA hooks

On the dev server (or any build opened with `?qa`), `window.__monolith`
exposes `goTo(i)`, `chapterY(i)`, `scrollTo(y)`, `state()`, `settled()`,
`advance(seconds)` (steps the frame loop on a fixed 60 Hz clock, useful in
throttled tabs), `press(code)`,
`soundTest()`, `audio()`, `bag()` and `build()`. `?quality=high|medium|low`
forces a quality tier.

## Recording the tour video

`tools/record_video.py` films the page frame by frame. It swaps the page's
clock, `requestAnimationFrame` and timers for a virtual clock and steps CSS
animations by hand, so the WebGL scene, Lenis scroll, GSAP reveals and CSS
transitions advance exactly 1/60 s per screenshot however slow the capture is.
The script's header has the ffmpeg line used for `docs/monolith-65-tour.mp4`.

## Rendering notes

- The lightbox rotates with the camera (azimuth and elevation), so the board is lit like a studio shot from every chapter's angle, including the underside.
- Materials: PBT caps (satin sheen, per-cap variation, skirt occlusion, sub-millimetre grain in close-ups), anodized aluminium with brushed anisotropy and diamond-cut outer chamfers, physically based brass.
- `makeKeyOcclusion()` in `textures.ts` bakes ambient occlusion for everything under the caps from the key layout; it fades out as the stack explodes.
- Hero: the board sits on a black acrylic floor (`StudioFloor.ts`). On the high tier it is a half-resolution planar reflection with mipmaps, crisp at the contact line and blurring with distance; every tier gets the analytic contact shadow from the case footprint. The giant `MONOLITH` wordmark behind the board is a canvas texture drawn in the backdrop shader, so it always sits behind the model. Both are scroll-state keys (`floor`, `title`) and are 0 outside the hero.
- The encoder knob is real geometry (`knob.ts`): 40 straight flutes with analytic normals, polished chamfers and a lathe-spun top driven by a radial anisotropy map. three's geometric specular anti-aliasing keeps the flutes calm at a distance, where a bump map shimmered.
- Diamond-cut chamfers are isotropic even on brushed finishes. Brushed anisotropy runs along the edge and smears any light into a full-length neon line.
- The floor reflection renders without the backdrop and particles, with the key and rim lights scaled down (directional glints on chamfers are far hotter than a softbox's), and the hero swaps to a lightbox without the light table, which a black floor would block.
- Chamfers also get a soft knee on indirect specular: the light table's reflection along a polished edge otherwise clips past the bloom threshold and flares in the configurator.
- The underglow is a pool per LED (bright core, soft fall-off), so the exploded PCB shows points of light rather than a solid amber sheet.
- The configurator frames the board inside the space left of its panel. The `panel` state key switches `fit` and `lens.x` from viewport fractions to fractions of that space; App measures the panel's edge on resize, so the board clears the panel at every desktop width.
- Defocus discs dim as they grow (a real bokeh disc spreads the same light), so the background practicals read as haze, not dust on the lens.
- Low tier (`?quality=low`) drops bloom, the grade pass, shadows and the floor reflection; materials and occlusion stay.
