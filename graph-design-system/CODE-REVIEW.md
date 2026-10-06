# Code review — Graph Notes

Reviewed 2026-10-05. The findings below preserve the original review evidence. The subsequent implementation addresses the correctness and reusable-package boundaries described here.

## Implementation status

Implemented: canonical typed model and atomic limits; Tiptap JSON/schema/migration; scoped materials, portals and active-editor shortcuts; safe DOM/SVG IDs; memoized canvas subscriptions and text measurements; cached hierarchy lookup; deleted-object cache pruning; lazy renderer signatures; 2D atlas packing and transactional GPU cleanup; extracted panels and generic Sheet; shared geometry tokens; ESM/declaration exports; locked dependencies, formatting, CI and an opt-in performance harness. The modal now uses explicit geometry/progress and never changes background layout.

Still subject to measured follow-up: settled simulation sleep, broad-phase physics, repeated hull/endpoint calculations, worker boundaries, atlas paging/memory budgets, GPU timing, comprehensive accessibility review and physical iPhone profiling. These are not claimed solved by structural cleanup. See [architecture](ARCHITECTURE.md) and [verification](VERIFICATION.md).

## Original review

## Verdict and evidence

The project is a capable interactive prototype with useful extracted geometry and a substantial regression suite. I would not publish its current API as a reusable production library yet. The main problems are implicit ownership of the page, competing sources of geometry/style truth, large mutation-oriented controllers, and work repeated before the renderer's caches can help. There are also concrete correctness issues, not just stylistic preferences.

I inspected the runtime paths across the notebook, primitives, shapes, material renderer and shaders, design tokens/CSS, entry points, package/build/deployment scripts, and verification tooling. Retained reference HTML, old QA snapshots and glass-lab pages are development evidence rather than production dependencies. This is not a measured hardware-performance assessment or a completed accessibility audit.

The release change passes strict TypeScript, 96 model/controller checks, and seven focused browser checks in each of Chromium and WebKit. Eight screenshots were reviewed. The current local HTML SHA-256 is `0341d3739cdcb6c59bbc50c28298860a49b9e17e68f55595bc5889d5cc2c7cec`. The public Netlify build remains the preceding revision unless deployment is separately approved.

Priority: **P1** should be fixed before relying on the app for production data; **P2** should be addressed before packaging the library or while doing the measured optimization pass; **P3** is cleanup. “Observed” means source or an isolated functional reproduction establishes the behavior. A predicted performance cost is not a measured bottleneck.

## Findings

### 1. P1 — The editor can save a graph that its own loader rejects

**Observed and reproduced.** Import validation rejects more than 500 objects, but add-note, draft creation, grouping, duplication and clipboard insertion do not apply one consistent capacity policy. In an isolated controller with an in-memory storage adapter, duplicating one note in a 500-object document produced and saved 501 objects. A fresh controller rejected the saved document with “This prototype supports up to 500 objects.” The rejected text is quarantined, which is good, but the user's valid editing session no longer reloads normally.

Sources: [import validation](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/graph/runtime/graph-core.js:184), [creation](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/graph/GraphController.ts:339), [duplication](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/graph/GraphController.ts:520), [startup storage](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/graph/GraphController.ts:76).

**Proposal:** put document invariants and limits in one canonical typed model and apply them atomically to every command, import and reload. Decide whether 500 is the supported product limit or only a prototype guard; do not silently change that decision during optimization. Define edge, text and file-size limits too: 500 objects alone does not bound the cost of an arbitrarily large edge table or note content. Validate table types and budgets before constructing the entire replacement document.

**Acceptance:** every graph produced by supported editing commands round-trips through export, reload and import. Boundary commands either succeed completely or leave the graph unchanged with a clear message.

### 2. P2 — Import IDs are valid model data but unsafe renderer selectors

**Observed and reproduced at the validator/selector boundary.** The validator accepts an ID such as `quote"id`. `paintGraphBackdrop` concatenates IDs into quoted CSS attribute selectors without escaping. Chromium rejects the resulting selector with a `SyntaxError`. During backdrop painting, this can make the whole glass renderer fall back; arbitrary IDs can also make SVG fragment references unreliable.

Sources: [accepted IDs](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/graph/runtime/graph-core.js:188), [group selector](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/rendering/graph/paintGraphBackdrop.ts:41), [node selector](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/rendering/graph/paintGraphBackdrop.ts:126), [SVG IDs](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/ui/components/graph/GraphCanvas.tsx:429).

**Proposal:** use the existing element registries instead of querying the document by interpolated IDs. Give SVG resources stable per-editor DOM IDs independent of imported model IDs. Where selectors are unavoidable, escape them correctly. Do not retroactively reject existing user IDs just to simplify the renderer.

**Acceptance:** imported IDs containing quotes, spaces, punctuation and Unicode render and select correctly; two editors with identical model IDs do not share SVG resources.

### 3. P2 — The material and UI library implicitly own the whole document

**Observed; especially consequential for the planned reuse.** `GlassBackdropProvider` binds CSS materials across `document`. The material renderer looks up `.notebook-toolbar`, `.notebook-sheet[open]`, `.sheet-panel` and `.sheet-surface__fill` directly. The app binds squircles to the first `.notebook-app`, changes body/html state, and installs page-wide shortcuts. The graph backdrop caches the first notebook font globally. The floating portal always targets `document.body` and determines the active submenu through a global query.

A second editor or an unrelated consumer can therefore get another instance's modal, font, SVG IDs, material ownership or shortcut handling. Unmounting one instance can alter global page state still needed by another. Today's single-editor page hides these assumptions.

Sources: [provider](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/ui/primitives/GlassRefraction.tsx:18), [toolbar repaint](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/rendering/glass/GlassBackdrop.ts:350), [modal lookup](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/rendering/glass/GlassBackdrop.ts:481), [app setup](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/ui/views/notebook/NotebookView.tsx:887), [shortcuts](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/ui/views/notebook/NotebookView.tsx:936), [portal](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/ui/primitives/FloatingPortal.tsx:65).

**Proposal:** the generic material accepts a backdrop source, scoped host registry and explicit modal geometry/color. A notebook scene adapter supplies graph and toolbar painting. A UI provider supplies its root, portal root and theme; shortcuts belong to the active editor. The one-app bootstrap may still deliberately set page-level styles.

The CSS “this object has glass” contract remains useful. It needs an honest backdrop contract: this renderer redraws an app-provided scene; it does not automatically obtain arbitrary DOM pixels behind a component. A reusable library should offer a scene/texture adapter and a documented CSS fallback when no source exists.

**Acceptance:** mount two independent editors plus ordinary host-page controls and glass components; edit, open menus, change themes and unmount either editor without affecting the others. Test React Strict Mode setup/cleanup as well.

### 4. P2 — Full-document work occurs before the glass cache can skip rendering

**Observed work; impact needs profiling.** Every graph presentation frame constructs JSON for all objects and edges, including note bodies, plus strings for positions, paths and press scales. The glass renderer's 30fps stationary budget is checked only after these strings and target geometry have been computed. The graph loop continues physics and SVG/DOM updates even for a settled scene. Autosave serializes the document every two seconds without a dirty flag. Every React commit remeasures all node faces and group labels in a layout effect.

Sources: [frame loop and measurements](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/ui/components/graph/GraphCanvas.tsx:49), [save and signature](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/ui/components/graph/GraphCanvas.tsx:251), [renderer budget](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/rendering/glass/GlassBackdrop.ts:511).

**Proposal:** explicit document, geometry, camera, theme and material revisions; a dirty persistence flag; cached element references; batched reads, computation and writes. Keep separate invalidation for a changed source image and glass moving across that image. A moving menu must still sample the current screen position each presentation frame. Let physics sleep only after a tested equilibrium threshold, and wake it on relevant edits or gestures. Animated selected dots and an open sheet must not incorrectly freeze live simulation.

Do not replace imperative frame updates with React renders at 60/120Hz. The present split between React structure and direct geometry updates is a sensible foundation.

### 5. P2 — Simulation and endpoint geometry have expensive scaling paths

**Observed algorithms; no throughput claim.** Physics checks every sibling pair in every scope at a fixed 120Hz, with 12 solver sweeps per step. Hierarchy queries repeatedly scan the object table. The subclass rebuilds raw and visual hulls around each step, and the controller rebuilds them again. At a nominal 60Hz presentation rate with two simulation steps, that can mean five full rebuilds per ordinary frame, with additional rebuilds while dragging.

Every frame also regenerates edge clearance: each endpoint can scan 128 curve positions and bisect 22 times, with each distance evaluation scanning its contour segments. This deserves profiling alongside physics, rather than assuming the shader is the only expensive part.

Sources: [simulation](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/graph/runtime/graph-core.js:357), [subclass rebuilds](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/graph/runtime/GraphEngine.ts:186), [frame orchestration](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/graph/GraphController.ts:1207), [clearance search](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/graph/runtime/visualGeometry.ts:108).

**Proposal:** index children and ancestors, cache stable geometry and endpoint clearances, and make raw/visual rebuild ownership explicit. Profile broad-phase spatial indexing or bounded far-field approximations if pairwise forces dominate; skipping distant repulsion blindly changes the simulation. Consider a worker only after main-thread physics is established as a bottleneck and serialization/input latency has been measured.

The hull projection and numerical solver are legitimately mathematical. Replacing them with superficially shorter heuristics would not be a quality improvement. Preserve invariants and golden cases while making the orchestration easier to understand.

### 6. P2 — Renderer capacity and failure recovery need a production contract

**Observed.** All target canvases are stacked in one vertical shelf. Individual target resolution is capped against the texture limit, but the sum of target heights can still exceed that limit. The resulting exception sets a sticky failure flag; unregistering the offending target does not clear it. Recovery currently relies on context restoration or disposal. Shader initialization can also throw before `this.gl` is assigned, leaving partially allocated resources outside the normal disposal path.

Sources: [initialization](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/rendering/glass/GlassBackdrop.ts:104), [target shelf](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/rendering/glass/GlassBackdrop.ts:438), [atlas limit](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/rendering/glass/GlassBackdrop.ts:551), [failure state](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/rendering/glass/GlassBackdrop.ts:228), [disposal](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/rendering/glass/GlassBackdrop.ts:730).

**Proposal:** capability data cached at initialization, atlas packing/paging with an explicit memory budget, failure categories distinguishing temporary capacity from lost context, and transactional resource initialization/cleanup. Keep the CSS fallback, but let recoverable layout failures recover when the layout becomes valid. Injected failures should verify the contract without requiring an actual GPU crash.

### 7. P2 — The GPU pipeline needs measurement before simplification

**Observed cost paths.** A changed graph is repainted into a full viewport 2D canvas, uploaded to WebGL, converted into a power-of-two linear texture and mipmapped. Material tiles are copied from the GPU atlas into separate 2D canvases. The context uses `preserveDrawingBuffer`; capability queries occur in the frame path. Modal blur adds a separate texture pyramid. These are reasonable compatibility choices but plausible bandwidth, synchronization and memory costs.

Sources: [context](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/rendering/glass/GlassBackdrop.ts:74), [linear scene](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/rendering/glass/GlassBackdrop.ts:293), [upload](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/rendering/glass/GlassBackdrop.ts:527), [tile transport](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/rendering/glass/GlassBackdrop.ts:635), [blur pyramid](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/rendering/glass/GlassBackdrop.ts:705).

**Proposal:** first measure scene painting, upload, material GPU time, modal GPU time and canvas transport separately. Then evaluate tighter source regions, reusing texture storage, avoiding unnecessary copies and lazy modal-program initialization. Do not reduce frosting taps or change approved optical math as the first optimization. Some WebGL getters can stall; cache capabilities outside the hot path. [Mozilla WebGL guidance](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices).

### 8. P2 — Shape binding can retain stale geometry after a style change

**Observed.** The squircle observer sees class changes, but its scan skips already-bound elements. Those elements only update on resize. Changing a radius through a class while keeping dimensions unchanged can therefore leave the old clip path. The binder also scans every descendant and reads computed styles; the glass binder rescans its entire root and invalidates the renderer even when its registry is unchanged.

Sources: [shape scan](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/rendering/shapes/binding.ts:102), [shape mutation observer](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/rendering/shapes/binding.ts:128), [material scan](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/rendering/glass/binding.ts:35).

**Proposal:** explicit shape/material registration or opt-in attributes, scoped observation, update affected hosts when geometry tokens change, and invalidate only what changed. Preserve support for newly inserted controls and portals. The material currently supports a uniform circular corner parameter; document that limitation or intentionally expand it rather than implying arbitrary CSS corner configurations are optically identical.

### 9. P2 — State ownership and transaction boundaries are too broad

**Observed.** The roughly 1,200-line controller owns model mutation, history, persistence, clipboard, selection, camera, gesture timers, UI requests and frame orchestration. The roughly 1,300-line app contains several panels, shortcuts and command descriptions. UI code can mutate controller fields and call `publish()` manually. `Gesture` is one bag of optional fields, with many non-null assertions needed to express state-dependent invariants. Membership timing reads the global clock, requiring tests to replace `performance.now`.

There are two model policies: the original JS model forbids certain reparenting and preserves a connected group as a node on ungroup; `NotebookModel` correctly overrides those rules for the requested product. This layering helped preserve the reference behavior, but the public production model should have one clear source of truth. Strict checking covers the TypeScript declaration of `graph-core.js`, not its JavaScript implementation.

Sources: [controller](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/graph/GraphController.ts:29), [gesture type](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/graph/types.ts:51), [model policy](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/graph/model/GraphModel.ts:39), [type check](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/scripts/typecheck.mjs:27).

**An additional lifecycle bug was reproduced:** delete a note with velocity `[100, 0]`, then create a new note. `Model.id` reuses the deleted ID, and the new note inherits that velocity because deletion does not prune the engine maps. The deleted shape also remains cached until reset. This is a state-ownership correctness issue as well as a memory concern. [Deletion](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/graph/GraphController.ts:497), [engine maps](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/graph/runtime/graph-core.js:307), [ID allocation](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/graph/runtime/graph-core.js:248).

**Proposal:** prune object-owned engine caches when objects are removed; verify that ID reuse cannot transfer old state. Then establish a canonical typed graph model and command/transaction service; a gesture state machine with discriminated states and an injected clock; a persistence adapter with configurable key/document identity; a small app coordinator. Extract panels and shortcut bindings by responsibility. Keep one transaction for a drag or note-edit session. Snapshot history is acceptable initially; measure its memory and stringify cost before replacing it with patches, and preserve exact position undo if that replacement is justified.

The hardcoded `graph-notebook-v1` key also means multiple controllers sharing storage overwrite one document. Future library configuration must make document identity explicit.

### 10. P2/P3 — Tokens, component defaults and CSS overrides disagree

**Observed.** CSS renders 20px icons, while `sizes.icon` is 22. `controlGeometry` is exported but its values are not consumed by the actual implementations. Node radius is repeated in the engine and design/CSS tokens. Historical selector blocks repeatedly set pill and menu radii before later blocks override them. `GlassButton` retains an unused `CELL` calculation and a 40px comment; `ContextMenu` has unused radius constants, a position-dependent helper that always returns 16, and a documented default width of 200 versus the actual 160. `useHoverPill` retains a second unused implementation while other modules only import its types. Formatting and comment accuracy vary; `GlassMorph` even refers to a design document absent from this package.

Sources: [spatial tokens](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/ui/design/spatial.ts:72), [CSS overrides](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/ui/theme.css:780), [button defaults](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/ui/primitives/GlassButton.tsx:24), [menu defaults](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/ui/primitives/ContextMenu.tsx:21), [unused hover hook](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/primitives/useHoverPill.ts:20).

**Proposal:** one token source generating CSS and typed values; one final rule per component/state, with app-specific layout separated from primitive styling. Share interaction types and one press/hover implementation where the behavior is identical. Make the container-versus-interactive-button distinction explicit rather than merging everything into a mega-component. Remove dead code and stale comments after screenshot baselines exist. Consistent formatting, linting and import-direction rules should run in CI.

### 11. P2 — Package and verification workflow are still prototype-oriented

**Observed.** Package exports point at raw TS/TSX, and consumers of the material need a custom GLSL loader. There is no emitted ESM/type-declaration library artifact, dependency lockfile or checked-in CI pipeline. The build creates the gallery and legacy comparison on every app build, then embeds the editor in one HTML file. The app exposes a mutable `window.notebookDebug` even in production. Verification is spread across many historical scripts and opt-in suites, making the required release gate unclear. The frame loop has no exception boundary: an uncaught physics/geometry exception prevents scheduling the next frame.

Sources: [package exports](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/package.json:7), [build](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/scripts/build.mjs:53), [debug entry point](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/app/main.tsx:6), [verification runner](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/scripts/verify.mjs:5), [frame scheduling](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/src/ui/components/graph/GraphCanvas.tsx:64).

**Proposal:** separate app, library and development-preview builds. Emit ordinary ESM, CSS and declarations, compiling shader imports to strings internally; keep React dependencies external and document peers. Verify `npm pack` in a clean consumer project, declaration resolution, tree shaking and CSS asset paths. Keep the self-contained HTML as an optional export if useful. Gate debug access to development/tests, provide frame-error containment and graph recovery, and add reproducible CI with clearly separated functional, visual and hardware-performance suites.

Accessibility has a good starting point: real buttons, named dialogs, keyboard menu navigation and reduced-motion/transparency paths already exist. Before publishing, require accessible names for icon-only APIs, expose submenu expanded state consistently, and test focus restoration and keyboard/screen-reader workflows on real devices. Do not substitute an automated accessibility scan for VoiceOver testing.

## Architecture I would aim for

Start with logical boundaries in this repository; separate npm packages only when their APIs settle.

| Boundary | Owns | Must not depend on |
|---|---|---|
| `geometry` | Pure squircle math, contour/path primitives and shared units | React, document, notebook state |
| `glass` | Approved preset, shaders, GPU resources, scoped target registry and backdrop-source contract | Notebook selectors, graph controller, toolbar markup |
| `ui` | Glass surfaces, buttons, menus, popovers, sheet presentation, focus/press/hover behavior and tokens | Graph documents, physics, persistence |
| `graph` | Typed document/model, transactions/history, hierarchy, physics, membership/gesture policies | React controls, CSS material classes |
| `app` | Graph DOM renderer, graph backdrop adapter, panels, active-editor shortcuts, file/storage integration | Development gallery and historical QA |
| `dev` / `tests` | Glass lab, component showcase, fixtures, screenshots, benchmark harness and reference comparisons | Public production entry points importing these tools |

Dependencies should flow from the app into graph/UI/glass, with UI using glass and both using pure geometry as needed. The material renderer receives scene data rather than importing graph/UI code. The graph remains matte; the current optical preset and interaction requirements stay unchanged.

I would keep the existing pure geometry extractions, shared arrowhead and dotted-contour helpers, single GPU context, model rollback/quarantine behavior and React-structure/imperative-frame split. They are useful decisions to preserve.

## Suggested order for the next implementation pass

1. Record the performance baseline described in [the plan](C:/Users/luca/Documents/ChatGPT/School/graph-design-system/PERFORMANCE-PLAN.md), and fix model round-trip limits and renderer ID handling with focused regressions.
2. Establish root/portal/scene ownership and two-instance tests; define the public material API.
3. Replace whole-document frame signatures with revisions and dirty persistence, then remove redundant rebuilds and cache measured geometry. Compare traces after each change.
4. Optimize the dominant CPU/GPU stage shown by those traces. Preserve optical screenshots and interaction latency while evaluating alternatives.
5. Consolidate tokens and CSS, extract panels/state-machine boundaries, type the model core, and produce/test a distributable library build.

No optimization, architecture extraction, shader change or general cleanup proposed above was implemented in this review pass.
