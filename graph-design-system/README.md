# Graph Notes — dark design system

A working graph notebook and reusable Co-Student controls. The canvas is pure black; graph content is matte graphite. Floating controls share a live glass refraction renderer.

## Open

Public editor: https://luca-graph-notebook.netlify.app/ . The app is available over HTTPS on any network. Graph saves are local to each browser and origin; use File → Export/Import to move a graph between devices or from localhost.

- `graph-notebook-dark.html`: complete offline React notebook, in one HTML file.
- `design-system.html`: interactive component reference and foundations.
- `preview/index.html`: app served at http://127.0.0.1:4178/.
- `DESIGN-SYSTEM.md`: tokens, materials, controls and hull behavior.
- `VERIFICATION.md`: current checks, screenshots and device limitations.
- `preview/qa/glass-material/`: current material screenshots and build-hashed Chromium/WebKit manifests.
- `preview/qa/visual-audit/index.html`: historical full-interface audit, before the approved lab material was integrated.
- `graph-notebook-legacy.html`: original interface with a CSS theme, retained for comparison.

## Interaction

The bottom toolbar is always one row, with three glass segments: **File / Preferences**, **New note / Edit / Group or Ungroup / Duplicate / Delete**, and **Undo / Redo**. Narrow screens scroll the toolbar horizontally. Visible glass faces are 44px high, icons are 20px, and every control retains a 44px touch target. There is no header or zoom readout.

**Right-drag a note or group to connect it.** On touch or desktop, hold for 450ms until connection mode starts, then drag to a destination. The initial press enlargement returns to normal when that mode starts. Holding and releasing opens its context menu. Releasing a connection on empty canvas creates a connected note. Control/Command-drag remains available; Control/Command-Enter connects two selected objects or arms a single source for a destination click. Escape cancels. There is no Link control or destination sheet.

A note's context menu is **Edit note, Duplicate, Group, Delete**. A single selected group offers **Rename group, Duplicate, Ungroup, Delete**. Multiple selected objects offer Group. Blank canvas offers only New note here. Desktop Control/Command-C and V retain structured copy/paste; clipboard commands are absent from menus and toolbars.

The mouse wheel zooms at the pointer. Shift-wheel pans. Touch supports drag, pinch, empty-space pan, additive two-finger selection, hold-and-drag area selection and three-finger undo/redo. Preferences opens View settings, with Physics collapsed and Help available there. File holds import, export, JSON recovery and clear.

## Group membership

The real convex hull uses each node's **four rectangular corners**. Its 12-unit visual padding does not affect membership, perimeter or simulation. Each ancestor's raw starting perimeter is recorded when a drag begins. When the hull would exceed **150%**, the engine computes the closest allowed virtual position for the dragged corners; the actual node stays under the pointer.

Once the actual node completely stops intersecting that bounded raw hull, the visual hull excludes it and a **half-second departure preview** starts. During that half-second only, a hidden **125%** hull uses the same closest-position calculation. Returning into it cancels departure. Otherwise membership commits after the full half-second and the hidden hull expires, even if the next pointer event arrives late.

While held, an outside node must continuously intersect a group's raw perimeter for **half a second** to join. Moving away resets the timer. Releasing during an active entry or departure preview commits that new membership immediately and preserves the drop position. Only dragged objects are pinned, so other members continue simulating. The entire drag remains one undo transaction.

For a group whose last member is being dragged, its starting footprint provides a stationary perimeter reference; translation alone cannot increase a one-member hull's circumference. Nested departures preserve the original budget of any ancestor still containing the node. Dragging a child group excludes its contribution only from containing hulls, while preserving the child’s own geometry. Empty child groups contribute their complete fallback footprint, so their parent cannot follow them indefinitely.

Default timing is `GROUP_PREVIEW_MS = 500`. For experimentation, set `controller.groupPreviewMs` to 500–1000; the same value drives entry, departure and the hidden return window.

## Netlify

Run `npm run build:netlify` to build the self-contained editor into `dist/`. Only the editor HTML and response headers are published; QA, reference files and saved graphs are excluded. `netlify.toml` supports a future Git-connected build.

Run `npm run deploy:netlify` to update the linked project using `NETLIFY_AUTH_TOKEN` or the existing Windows Netlify CLI login. The project ID lives in ignored `.netlify/state.json`; public deployment metadata is recorded in `qa/netlify-deployment.json`. No credentials are embedded in the app.

## Reuse

Peer dependencies: React 19, React DOM 19, Motion 12 and Lucide React. No Tailwind or Co-Student application services are required.

```tsx
import {GlassButton, ContextMenu, Field, Switch} from './graph-design-system/src'
import './graph-design-system/src/theme.css'
```

The notebook is exported separately:

```tsx
import {useEffect, useState} from 'react'
import {MotionConfig} from 'motion/react'
import {NotebookApp, NotebookController} from './graph-design-system/src/notebook'
import './graph-design-system/src/theme.css'
import './graph-design-system/src/notebook/notebook.css'

export function App() {
  const [controller] = useState(() => new NotebookController())
  useEffect(() => () => controller.dispose(), [controller])
  return <MotionConfig reducedMotion="user"><NotebookApp controller={controller}/></MotionConfig>
}
```

`NotebookSheet`, `NotebookEngine` and the hull constants are exported. Importing the library does not mount an app. Controllers accept a storage adapter or `null`. Text saves while typing, with one undo step per editing session. Invalid imports are atomic; malformed saved data remains recoverable. Schema version 1 and the `graph-notebook-v1` storage key remain compatible.

## Glass and tokens

CSS tokens and generated `tokens.json` define shared geometry: 20px shells, 16px cells, 18px matte nodes, 44px targets and 2px shell padding. The toolbar backplate has a 2px optical inset within its 48px layout box. Toolbar hover pills are 32px high; menu highlights are 40px within 44px rows. Theme tokens must be loaded at document scope so portals inherit them. Reusable range inputs use `className="ds-range"` and a `--range-progress` percentage for their fill; the specimens show this binding.

Glass controls now use the approved analytic material: n=2, flatness=0.8, lighting z scale=0.04, IOR=1.46, roughness=0.01 and zero background gap. A #4C4C4C/42% coating gives the material a visible gray body and suppresses bright text underneath. CSS width, height and uniform corner radius define each surface. Set `--glass-lighting-brightness` globally or per element; the initial multiplier is 1.

Use `class="glass-material"` or `data-material="glass"` inside the existing provider. The automatic binding supplies the shader canvas and follows geometry changes; content stays native and sharp. Existing buttons, menus, morphs and toast surfaces share the same renderer. [Material API and shader equations](src/materials/glass/README.md) document reuse, source ownership and the pipeline.

One GPU context renders an atlas, using a cached linear-light scene pyramid and a ray-derived elliptical frosting filter. The normal-based rim is added after transmission and remains unblurred. The progressive modal backdrop remains separate. Screen bounds are measured on every presentation frame so scroll and entrance motion do not carry stale backdrop pixels. Unchanged scenes and finished surfaces are reused; hardware performance benchmarking is deferred.

For another graph renderer:

```tsx
import {GlassBackdrop, GlassBackdropProvider} from './graph-design-system/src'
// Wrap controls in <GlassBackdropProvider backdrop={backdrop}>.
backdrop.update(width, height, performance.now(), ctx => {
  paintYourScene(ctx) // CSS-pixel screen coordinates, including camera transforms.
}, sceneVersion)
```

Change `sceneVersion` when content or camera changes. Call `backdrop.dispose()` on teardown. Without an app-owned backdrop, controls use their CSS material. The app defaults to full transparency; Preferences offers a persistent Reduce transparency choice. Increased contrast, reduced motion, unavailable WebGL and unsupported blur have fallbacks. Platform fonts resolve to SF on Apple devices without distributing Apple's fonts.

## Build and verify

```powershell
npm install
npx playwright install chromium webkit
npm run build
npm run preview
# The server prints its current private LAN address for phone access.
# In another terminal, with the preview running:
npm run verify
npm run verify:browser
npm run verify:glass
npm run verify:polish
# The previous full visual audit is retained separately:
npm run verify:visual
```

The main suite covers model/controller behavior, Playwright Chromium, the component reference and the retained legacy interface. The gallery/legacy driver uses installed Chrome on Windows. The optional browser script adds WebKit and combines its report with the preceding Chromium result. Profiles are isolated; clipboard integration tests use an isolated test clipboard. Phone WebKit uses synthetic pointer events, while Chromium also uses CDP touch input.

Existing dependencies were reused read-only during this task:

```powershell
$env:GRAPH_DS_MODULE_ROOT = 'C:\Users\luca\Documents\co-student\node_modules'
$env:GRAPH_DS_BROWSER_MODULE_ROOT = 'C:\Users\luca\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\node_modules'
node scripts/build.mjs
node scripts/serve.mjs
# In another terminal:
node scripts/verify.mjs
node scripts/verify-webkit.mjs
npm run verify:glass
node scripts/verify-visual-all.mjs
```

The shipped HTML files are self-contained and require no CDN or runtime network service.

## Source

Co-Student reference: commit `e140bb9d5d03349333ca719887936f53bf04aa83` and working files inspected on 2026-09-28. Its application was not modified. The supplied graph is preserved in `reference/graph-original.html`; its geometry, model, simulation and routing core was extracted unchanged into `src/notebook/graph-core.js`. `NotebookEngine` supplies the revised hull and pinning behavior through a subclass. `NotebookModel` supplies notebook-specific group semantics: names may be empty, joining a connected group deletes newly internal edges, and ungrouping removes the group and its endpoint edges without converting it into a node.

The material is inspired by [Apple's Liquid Glass guidance](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass). This web renderer does not use Apple's native material. Automated WebKit and Chromium evidence is available; physical iPhone Safari and visual equivalence to native iOS remain unverified.

The optical pipeline, prior ghosting causes, current approximations and diagnostic evidence are explained in [RENDERING-PIPELINE.md](RENDERING-PIPELINE.md).

## Phone preview

The server binds loopback and private LAN IPv4 addresses and prints a phone URL. Open the printed URL on the same Wi-Fi. The current address is `http://192.168.178.43:4178/`; DHCP can change it. Only the `preview` directory is served. Windows firewall access must be allowed separately. This PC already has an active inbound TCP allow rule for its Node executable on the current Wi-Fi profile, so no firewall or network-profile changes were made. Evidence is recorded in `qa/lan-access.json`. Device saves are local to each browser origin, so phone and desktop notebooks are separate.

Shift-click adds or removes an item on desktop. On touch, hold one object and tap others; touching an already selected anchor preserves its peers, and further taps can extend the same selection. Pinching still navigates the camera. All closed selection outlines, including the marquee, fit a whole number of screen-space dot intervals and share their continuous phase with the shader backdrop.

The latest sheet/selection pass and its desktop/phone captures are in [the screenshot gallery](http://127.0.0.1:4178/qa/sheet-interactions/index.html) and [verification notes](VERIFICATION.md). `npm run verify:interactions` covers both engines; `npm run verify:webkit-fallback` checks native focus/press behavior with increased contrast. Press scale and duration are shared CSS variables, `--control-press-scale` (1.035) and `--control-press-duration` (120ms).

`npm run verify:sheets` checks smooth hover travel, deepest nested group hit areas, native context-menu prevention, fully opaque slides with a stationary viewport backdrop, whole-header dragging, simulated keyboard coverage, touch hints, notification position, and 44px hit geometry in Chromium and WebKit. `npm run verify:sheet-gallery` builds its current-build screenshot gallery. Physical iPhone keyboard behavior remains a device verification step; the automated phone geometry test simulates a visualViewport resize.
