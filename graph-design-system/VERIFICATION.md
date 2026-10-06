# Verification — 2026-10-05

## Public deployment

The current editor is live at [luca-graph-notebook.netlify.app](https://luca-graph-notebook.netlify.app). Deploy ID: `6ac3a61113c198bf07ea4ca3`. Production JS SHA-256: `a58ab4baede6e0cbf60d993a63fa5e6e73d700d078e91217488cab55b9661be6`. Production CSS SHA-256: `032a7bc7e1323687553f4199cad25dbbeee22ef0f5cd3d14fee2898b8c44216c`. Published asset bytes and immutable caching were verified against the local tested build. Live Chromium and WebKit checks pass for create, undo, redo, Tiptap export, saved-document reload and neutral preferences focus. Release screenshots now require a rendered progressive-blur surface, a completed panel animation and a following shader frame. This avoids accepting an initialization frame as optical verification. The public WebKit material capture was also isolated and visually inspected. Development diagnostics are absent from production.

## Unified Tiptap / ProseMirror history — 2026-10-05

The graph editor now uses one immutable ProseMirror document and its history plugin, built from the Tiptap schema. Controller snapshot undo/redo stacks are removed. Native text edits and graph commands share one timeline; simulation positions never create undo events. Graph commands/drag/editing sessions have explicit event boundaries. Attribute/text delta steps retain untouched text nodes.

Fifteen focused tests cover interleaved text/graph undo/redo, rapid independent edits, redo after physics updates, retained large text nodes, formatted note transactions, live position/velocity/UI preservation, explicit coordinate changes, immutable exported metadata, no-op redo retention, atomic unsupported-extension imports, saved-document quarantine, host-provided text extensions, native registered document attributes and invalid-transaction rollback. Existing 96 model and 13 document checks also pass. The full Chromium/WebKit suite covers visible toolbar history, editing sessions, connections, grouping, modal animation, pixel blur/shadow, Safari viewport regressions and context recovery. [GitHub CI](https://github.com/luca-bovelli/school/actions/runs/37316823562) passes for final application source commit `cc14b7e`. These remain automated browser checks, not physical-device performance evidence.

Proposed workload-specific budgets are in [PERFORMANCE-GOALS.md](PERFORMANCE-GOALS.md). They are acceptance goals for the next performance phase; no hardware targets are claimed achieved by this migration.

## Safari toolbar and visible modal effects — 2026-10-05

The preceding audit missed a stale `.notebook-sheet` exception after the reusable dialog adopted `.ds-sheet`. The shape binder clipped the full-screen progressive shader and panel shadow to the dialog boundary. Reading blur uniforms and activation flags did not establish visible output. The previous build now fails explicit pixel, viewport and keyboard regression checks.

The corrected build uses an unclipped shape container, clips only the surface fill, anchors visible controls to `100dvh` rather than the canvas's `100lvh`, removes keyboard offsets from the toolbar, and explicitly hides it after its exit. The toolbar reappears only after the sheet closes. Neutral dialog focus has no container outline.

`npm run verify:safari` checks Chromium and WebKit at desktop (1100×780), phone (390×844), and tablet (820×1180) sizes. It simulates a large canvas viewport 120px taller than the visible screen and changing keyboard/visualViewport geometry. Screenshot pixels measure progressive loss of fine detail near the panel, weaker blur farther away, and visible shadow outside its boundary. Canvas geometry and camera remain unchanged at 0/80/320ms. Before/after screenshots and reports are in `preview/qa/safari-regressions/`; this suite is part of CI. All 78 viewport/pixel regression checks pass across the two engines, alongside the full existing suite. [GitHub CI](https://github.com/luca-bovelli/school/actions/runs/37306166054) passes for source commit `b07fce5`. The preceding build reproduces all three reported failures. Build and strict TypeScript pass. Run `npm run verify:safari-gallery` to open the [before/after catalogue](http://127.0.0.1:4178/qa/safari-regressions/index.html). These controlled browser checks do not establish physical iPhone/iPad Safari keyboard or browser-chrome behavior.

## Tiptap model, reusable UI and modal isolation — 2026-10-05

- Strict TypeScript, formatting and ESM/declaration builds pass.
- 96 model/controller checks and 13 document checks pass, including actual Tiptap schema validation, rich text/metadata preservation, multiple graphs, migration, atomic capacity failures and cache cleanup.
- 96 desktop/touch flow checks pass across Chromium and WebKit. Both engines also pass modal checks including unchanged camera/layout through four animation stages, continuous blur progress, coordinated toolbar exit, neutral close controls and mobile bottom-edge coverage.
- Chromium and WebKit library checks cover server import/rendering, per-instance SVG IDs and focus, quoted model IDs, modal isolation, Strict Mode cleanup and unmounting either editor. Focus regressions verify recovery from a disabled control while preserving focus in host-page controls and other editors. Native focus restoration during toolbar animations cannot scroll either canvas; embedded camera positions and scroll offsets are checked after closing sheets.
- Four context-loss/recovery checks pass per engine. The approved optical material parameters are unchanged.
- Seventeen modal/isolation screenshots were captured and representative Chromium/WebKit desktop/mobile frames inspected. [Current screenshot catalogue](http://127.0.0.1:4178/qa/current/index.html) records the build hash used for modal captures. Additional Chromium/WebKit focus-isolation and final public-production screenshots were captured and inspected.
- The performance lab successfully produces three reports at 50/150 objects with glass/modal on and off. These headless SwiftShader runs verify the harness; they are not hardware performance baselines. Reports are in `preview/qa/performance/`.
- Clear canvas preserves surrounding text, document attributes and other graph blocks; undo restores the exact original document.
- Production separates JS/CSS into content-hashed assets with immutable caching. Device saves migrate to Tiptap JSON without deleting legacy saves. Text formatting is retained until a note's plaintext body is edited.
- Physical iPhone keyboard/gesture checks, native GPU profiling and a comprehensive accessibility audit remain outstanding. Structural cleanup does not establish those results.

## Historical review-only pass — 2026-10-05

- Current local build SHA-256: `0341d3739cdcb6c59bbc50c28298860a49b9e17e68f55595bc5889d5cc2c7cec`.
- Releasing during an active entry or departure preview commits the new parent immediately, without moving the dropped object. Holding continues to use the 500ms dwell. Cancelled candidates and exact undo are preserved.
- Build and strict TypeScript pass. All 96 model/controller checks pass.
- Chromium and WebKit each pass seven focused checks: entry/departure preview membership, early release at 100ms, exact undo and no runtime errors. Four screenshots per engine were visually inspected.
- Reports and screenshot gallery: [preview release audit](http://127.0.0.1:4178/qa/preview-release/index.html). Reproduce with `node scripts/verify-preview-release.mjs chromium` and `node scripts/verify-preview-release.mjs webkit`, with Playwright dependencies and the preview server available. These controlled-clock fixtures freeze physics to isolate membership; they are not performance measurements.
- [Code review](CODE-REVIEW.md) and [performance test plan](PERFORMANCE-PLAN.md) describe proposed work only. No optimizations/refactors or optical changes were implemented.
- The public Netlify site still serves the preceding build recorded below. Automatic approval review rejected redeployment because this turn is limited to review and the release change. Publishing the tested local change requires a new user approval.

## Netlify deployment and nested-group drag — 2026-10-05

- Public editor: https://luca-graph-notebook.netlify.app
- Uploaded build SHA-256: `f26eda1d1bd941adc608ceec8f04e2270b80b8b56c37ee7caa1559788ed9e686`
- 44px visible glass faces, 20px icons, full 44px touch targets.
- Child groups retain their own geometry during departure; empty group footprints participate in perimeter projection. The 500ms dwell and existing 150%/125% budgets are preserved.
- Strict TypeScript check and 94 model regressions pass, including populated/empty child departure, dwell, world-position preservation and undo.
- 26 passing public-browser checks and 16 screenshots in Chromium/WebKit: `preview/qa/netlify-nesting/`. Phone checks use emulated viewports, not physical iPhone Safari.
- Build inlines CSS imports with either quote style. Publish folder contains only the self-contained editor and response headers.
- The project’s Netlify badge is disabled to keep it clear of the mobile toolbar. Graph storage remains local to each browser; deployment does not add device sync.


## Previous sheet and selection fixes

Final standalone build SHA-256: `a26029686e3ad714b86eb91b49cc73156094313028e27ab8a5398252e3701da2`. Build and strict TypeScript pass. Chromium and WebKit each pass **21 checks**, with **13 screenshots per engine**. The 84 model/controller checks and 25 component/legacy checks also pass. The final change after those suites only moves mobile safe-area spacing into content; the browser suites then verify the panel bottom on the final build.

Open [the current screenshot gallery](http://127.0.0.1:4178/qa/sheet-interactions/index.html). The changed hover, nested selection, menu, slide, shadow and phone states were visually reviewed.

- One persistent hover pill retains its geometry while moving between cells. Native CSS interpolates its position; keyboard focus shares the same pill instead of adding a second stationary fill.
- Groups have separate transparent SVG interior hit paths. Ancestors paint before descendants, so a nested group's free interior receives clicks while notes retain priority.
- Native context-menu events are prevented throughout the editor, including when the custom menu opens under the pointer before the browser emits its event.
- A fixed viewport canvas sits outside the animated `.sheet-panel`. The panel slides completely in from the right/bottom over 320ms at opacity 1, and close/header dismissal slides out over 240ms. Measured camera/world geometry and the canvas origin remain constant at 0/80/160/320ms.
- Mobile panels stay at bottom zero, including their visible surface. Keyboard and safe-area spacing belongs in the scrollable content. A simulated 300px keyboard leaves both panel and dialog flush with the viewport bottom, and adds 328px of content padding.
- The entire phone header accepts dragging, excluding interactive controls. Dragging its title area moves the panel by 100px while the canvas stays at y=0. Chromium uses actual emulated touch input; WebKit exercises the same pointer handlers in a touch-sized viewport. The header remains unmasked so the close/done shadow is visible.
- Touch menus and help hide keyboard hints. Notifications are placed 16px from the desktop top and 12px on phone, plus safe-area spacing.
- Phone toolbar targets measure 44×44 CSS pixels at visualViewport scale 1, with a 40px visible glass surface and 22px icons. No global downscale exists, and the intentional compact visible geometry is preserved.

Run `npm run verify:sheets`, then `npm run verify:sheet-gallery` with the preview server running. Desktop viewport: 1024×800; phone viewport: 390×664 at 3× pixel density. Captures pause one presentation frame for readback; slide snapshots pause native animations at specified times. The short hover capture also pauses shader presentation so Windows software rendering cannot consume the whole transition between automation calls.

Physical iPhone Safari keyboard behavior is **not verified** by this run: the keyboard check simulates visualViewport geometry. Hardware performance profiling and the broader code review remain deferred. Earlier build-specific reports below are historical evidence.

## Previous interaction and material update

Final standalone build SHA-256: `1396fc8721391887708da0cb1cc6a0bab0f1b28329d6e96affe44eef833af9b9`. The build and strict TypeScript check pass. **Both Chromium and WebKit pass all 19 targeted checks**, with **16 screenshots per engine** at 1024 × 800 and 390 × 844. The 84 model/controller checks, 48 Chromium editor regressions and 25 component/legacy checks also pass. Native WebKit focus and press behavior passes eight additional checks in the accessibility fallback; an isolated phone run passes seven checks with the full optical material.

Open [the current screenshot gallery](http://127.0.0.1:4178/qa/interaction-polish/index.html). Desktop and phone captures were visually reviewed, including single-row and multi-row pressed menus, node and group press, long press, arrow zoom, selected contours, the marquee, scrolling toolbar, progressive modal backdrop and flush bottom sheet.

- Arrowhead geometry still follows canvas zoom; its 1.4px stroke stays constant in the SVG and refracted painter.
- Nodes, groups and the marquee share fitted closed-perimeter dot patterns. An integral dot count eliminates truncated seam dashes while retaining approximately six screen pixels between centers.
- Touch selection supports an existing selected anchor and repeated additional taps. The anchor preserves its peers; pinch movement does not toggle selection, and a completed chord clears stale double-tap state.
- GlassContainer and Pressable scale the entire shell by 1.035. Content and hover pills move together; context shells remain unmasked so the enlarged material and shadow are not clipped. Touch presses display the same inset pill as desktop hover. Shared native CSS transitions expose `--control-press-scale` and `--control-press-duration`.
- An unmodified stationary left mouse or touch press starts connection drawing at 450ms. Graph objects briefly enlarge, then return to ordinary size for connection drawing without altering physics or hull budgets.
- Moving surfaces sample their screen bounds before the stationary scene budget. Fourteen toolbar scroll frames and eighteen context-menu entrance frames have matching shader rectangles in each engine.
- Opening a sheet preserves the browser's actual node text line positions and dimensions. Simulation remains live: each engine records 48 real steps and changed positions with the panel open. Sheets enter over 320ms; phone sheets reach the bottom with only their top corners rounded.
- Floating controls have generous shadows outside their optical masks. The approved shader equations, coating and lighting preset remain unchanged.

The isolated context-recovery check passes four cases in each engine on the same unchanged renderer source: loss during shader linking activates the fallback, restoration reuses the original canvas/context, rebuilt shaders remove the fallback, and no browser exception occurs. Its recorded build predates the final CSS-only transition change. Earlier Windows WebKit attempts intermittently lost their graphics context during shader startup; the final full-material runs complete successfully. Native driver/performance profiling remains deferred.

Reproduce with `npm run verify:interactions`, `npm run verify:webkit-fallback`, `node scripts/verify-interaction-polish.mjs webkit --mobile-only` and `npm run verify:recovery`, with the preview server running. `node scripts/build-interaction-gallery.mjs` rejects reports from a different build.

Captures pause a single presented frame only while encoding its pixels. Motion, simulation and the real 450ms connection timer run normally. Transient press capture waits use timer polling because the screenshot intentionally pauses rAF. Emulated touch input does not establish physical iPhone performance. The broad code review and performance work are reserved for the next pass.

The sections below retain evidence from earlier revisions and their own build identities.

## Previous arrow, group and squircle update

Final build SHA-256: `14062e5be5e9cba59204c67df61a9f5b6c6a09155b7153b8023da8d97300a71c`. The standalone build and strict TypeScript compilation pass. The final-build Chromium and WebKit polish suites each pass **19 checks**, with **13 screenshots per engine** in `preview/qa/material-polish/`. Full-size desktop and phone screenshots were visually reviewed, including enlarged and reduced zoom, nested groups, a connected node joining a group, an unnamed-group editor, and the right panel.

- Actual node and bracket outlines have **4-unit** endpoint clearance, measured across nine horizontal, vertical and diagonal connections.
- Arrowheads are explicit paths, shared with the canvas painter, with geometry independent of line stroke thickness. Their eight-unit width appears as 2.8, 8 and 16 screen pixels at zoom 0.35, 1 and 2. This also fixes WebKit's disappearing SVG markers.
- Node and group dots share one SVG component, one configuration and one canvas stroke function. Both have 2.25px selected strokes, 1px dash length and 5px gap in screen space.
- Nested groups have no fill. Matte node contours, native controls, cards and panels follow the glass axis equation; adaptive subdivision keeps long-box corners smooth.
- Connected nodes enter their endpoint group after the unchanged **500ms dwell**, removing the newly internal edge. Ungrouping deletes the group and its endpoint edges without creating a substitute node. Both operations undo correctly.
- New groups start unnamed. Enter and outside clicks accept the empty name without adding a label; the name field has an optional-name placeholder.
- Twenty frames of modal opening show unchanged camera and node coordinates, zero page scrolling, and a backdrop anchored at (0,0).
- The **#4C4C4C/42% coating**, roughness **0.01** and lighting brightness **1** give controlled black #202020 and white #A7A8A9 samples after optical attenuation. Apple documents an adaptive regular material and a separate 35% dimming example, without publishing a fixed regular-material RGBA recipe; see [the source reference](APPLE-COLORS.md).
- The dot grid appears in both the live SVG canvas and the refracted backdrop. Right panels have two generous shadows outside their squircle silhouette. Progressive blur remains localized with a 6px maximum.

The 75 model/controller checks, 96 editor interaction checks and 25 component/legacy checks also passed during this update, before the final replacement of SVG arrow markers with explicit paths. The final polish suite reruns the changed geometry and interaction cases on the final build. All **40 material lifecycle checks** also pass on the final build; their manifests and twelve additional screenshots are in `preview/qa/glass-material/`.

Reproduce with `npm run verify`, `npm run verify:browser`, `npm run verify:glass` and `npm run verify:polish`, with the preview server running. Reports below are retained historical evidence and do not describe the current optical preset. Physical iPhone Safari and hardware performance remain untested; the performance and broader code-cleanliness review is deferred.

## Previous tint, geometry and LAN update

The final standalone build is `e88b62be2eb30afd61d740f112a858b2ffb7b596ca8584cb852b49bd8575d4e3` (SHA-256). Strict TypeScript, the standalone build and 25 component-reference/legacy checks pass. The final-build polish suite passes eight checks in each browser engine; its build-hashed manifests and twelve desktop/phone screenshots are in `preview/qa/material-polish/`. Full-size screenshots were visually reviewed.

- Glass uses the requested #999999 coating at 17%, surface roughness 0.01 and initial lighting brightness 0.5. The controlled black sample is #1A1A1A; white is RGB(220,221,223) after the existing transmission tint and Fresnel attenuation. The requested Figma coating is a trial, not a claim of exact native iOS reproduction.
- Independent measurements against rendered node outlines and group bracket paths give an 18-unit clearance in horizontal, vertical and diagonal directions, with less than 0.01-unit error. Arrowheads have an explicit tip and constant screen size.
- Progressive blur has a 6px maximum and begins near the panel. Dense stripe contrast remains sharp on the far side (RMS 117) and smooth near the panel (RMS 2.22), without visible grid artifacts.
- Dark and increased-contrast palette checks use Apple's current published RGB values. See [the color reference](APPLE-COLORS.md) for provenance and the distinction between fixed web tokens and native adaptive colors.

During this update, the 40 CSS material checks, 96 editor interaction checks and 68 model/controller checks also passed. Those browser runs preceded the final CSS-only palette cleanup; the final-build polish and component-reference suites then passed. The earlier 294-image catalogue below has not been regenerated and is historical evidence only.

Run `npm run verify:glass` and `npm run verify:polish` with the preview server running. See [the material README](src/rendering/glass/README.md) for the CSS opt-in API and frozen preset.

The server listens on loopback and this PC's private LAN address, currently [192.168.178.43:4178](http://192.168.178.43:4178/). LAN HTTP requests return 200. An existing Windows inbound TCP rule already allows the Node executable on the current Wi-Fi profile; this update changed neither firewall rules nor network category. The listening addresses and existing-rule evidence are recorded in `qa/lan-access.json`. A physical phone connection and hardware performance have not been tested.

## Previous CSS glass material integration

**136 passing browser checks:** 20 material/lifecycle checks per engine, plus 96 editor interaction checks across Chromium and WebKit. Strict TypeScript and standalone builds pass. The material manifests in `preview/qa/glass-material/` identify build `57c69c9439ecb14c83ef0961e03f66460e4bf8075526b1c07a294012a721851f`.

Desktop and phone screenshots cover the toolbar, node menu, note editor and a native CSS-only material button. Checks exercise the frozen preset, CSS geometry/radius/brightness changes, content replacement, removal, native clicks and transparency fallback. Both editor engines verify that a graph node moving under the toolbar changes its glass pixels. The approved sharp rim is never frosted. Hardware performance benchmarking remains deferred.

The implementation and reproduction steps are documented in [the material README](src/rendering/glass/README.md) and [rendering pipeline](RENDERING-PIPELINE.md). The screenshots and reports below describe the earlier visual-audit build. They remain historical evidence for unchanged graph behavior; the 294-image catalogue has not been regenerated for this material.

## Previous graph and visual audit

**357 passing checks:** 68 model/controller checks, 48 Chromium checks, 48 WebKit checks, 25 component-reference/legacy checks and 168 screenshot/optical checks (84 per engine). Strict TypeScript compilation and the standalone builds pass. The combined cross-browser report includes the Chromium notebook report; it is counted only once.

## Source integrity

The supplied original remains in `reference/graph-original.html`. Geometry, model, physics, routing and cosmetic-port code were extracted unchanged into `src/graph/runtime/graph-core.js`.

- Extracted-core SHA-256: `f7158a98e2bd6286d6762ca281002f1199527e38a67c4e3c472103bbedd09460`.
- Original inline-script SHA-256: `c6c37d03873ada9196c739e93ca02f1135d1fb8ec0e2853056c1c939c9f28f36`. Legacy adapter scripts match byte for byte.

The revised hull and pinning behavior lives in a subclass. Schema version 1 and `graph-notebook-v1` persistence remain compatible.

## Hulls and membership

A controlled monotonic clock verifies the full half-second entry and departure periods, cancellation/reset, re-entry during preview, expiry before the next frame, rejection of late returns, and exact undo. Geometry checks cover four-corner raw hulls, exclusion of visual padding, 150% perimeter limits, 125% hidden returns, all drag directions and an asymmetric projection compared against nearby feasible alternatives and radial clamping.

Live simulation checks confirm only dragged objects are pinned and siblings continue moving during the preview. Single-member groups can release their last member; nested departure preserves the original containing ancestor's budget. Early release preserves membership and clears provisional geometry.

Data checks cover atomic imports, malformed-save quarantine, exact drag rollback, undo/redo, connected creation, duplicate remapping, forbidden ancestor connections, persistence and one history step per editing session. Internal clipboard APIs retain remapping and asynchronous selection safety.

## Browser flows

Playwright drives the built app at 1440 × 1000 and 390 × 844 in Chromium and WebKit. Both engines pass the same 48 checks covering:

- Pure black canvas, no header, three toolbar segments, nine 44px controls, smaller visible shells and a single scrolling phone row.
- Flat node/group/canvas menus, correct Group/Ungroup behavior, duplication and permanent Undo/Redo.
- Right-drag and Control-drag connections, hotkey destination clicking, creation on empty canvas and stationary right-click menus.
- Plain wheel zoom anchored to the pointer, Shift-wheel pan, View settings with Physics collapsed, File, Help, editing, Find and Quick actions.
- Desktop copy/paste shortcuts with an isolated test clipboard.
- Long press lift followed by connection dragging; hold-and-release context menus with 44px rows.
- Default glass activation, shared menu/toolbar material, live backdrop changes, rounded transparency and reduced-transparency fallback.
- No uncaught browser exceptions.

Chromium uses native CDP touch input. WebKit phone gestures use synthetic pointer events through the actual canvas event handlers; this does not establish physical Safari gesture behavior. Browser fixtures hold physics still for deterministic interaction coordinates; separate model checks exercise live simulation.

The component reference and retained legacy driver verify foundations, selection examples, menus, dialogs, fallback material, touch geometry and original note/physics controls.

## Optical and visual evidence

The material runs by default without forcing browser media preferences. Both browser checks move an actual graph node behind the toolbar and confirm the same sampled glass pixel changes. Rounded outside pixels are transparent. Reduce transparency removes the refracted layer; restoring it reactivates the material. Menu and toolbar backplates share computed tint, blur and radius.

The interaction suite retains these supplemental desktop and phone screenshots. The complete current-build captures are in the screenshot audit below:

- `preview/qa/revised-desktop-chromium.png`, `revised-desktop-webkit.png`.
- `revised-mobile-chromium.png`, `revised-mobile-webkit.png`.
- `revised-node-menu-chromium.png`, `revised-node-menu-webkit.png`.
- `revised-mobile-menu-chromium.png`, `revised-mobile-menu-webkit.png`.
- `revised-glass-chromium.png`, `revised-glass-webkit.png`.
- `revised-mobile-scrolled-chromium.png`, `revised-mobile-scrolled-webkit.png`.
- `revised-touch-hold-chromium.png`, `revised-touch-hold-webkit.png`.
- `revised-view-settings-chromium.png`, `revised-view-settings-webkit.png`.

Machine-readable records in `preview/qa/` are `model-results.json`, `notebook-results.json`, `cross-browser-results.json` and `results.json`. Run `npm run verify`, then `npm run verify:browser`, with the preview running. The latter adds WebKit to the preceding Chromium report.

## Archived complete screenshot audit

The complete audit captures **294 images**: 288 notebook/component screenshots and six optical diagnostics. Each engine has 128 general UI captures, 16 refinement captures and three shader diagnostics. Desktop and phone flows include toolbar idle/selected/hover/pressed/disabled/focus states, node/group/multiple-selection/canvas/edge menus, editing and rename panels, View settings and all Physics rows, File and invalid JSON, all Help sections and their final rows, search and empty results, quick actions, empty state, feedback, recovery and reusable component/foundation specimens. Narrow 320 × 700, landscape 844 × 390 and tablet 820 × 1180 layouts are also captured.

Open [the screenshot report](preview/qa/visual-audit/index.html) to filter by engine, viewport and interaction. Every original PNG has a caption and recorded geometry/controller state. The archived manifests carry the SHA-256 of the build they photographed. The report builder rejects mismatched builds or missing image files. All 38 contact sheets have been visually inspected, with full-size detail review of the changed states. The general catalogue uses reduced motion for stable photographs; the refinement checks use normal motion to verify selection animation and panel movement. Menu measurements wait for the opening animation and viewport clamping to finish.

Controlled-clock screenshots record departure and entry at 0, 250, 499 and 501ms, return during the preview and undo. Additional real-clock captures show a clearly disjoint departure with live siblings and the expired return hull. A drag that still intersects the permitted hull correctly does not start departure. Real-clock screenshots take time to encode; timing assertions use the recorded state before capture, while exact deadline assertions use the controlled clock. The live fixture includes an unsettled pair of unpinned siblings and records their actual engine steps during the departure preview, so equilibrium or PNG encoding time cannot be mistaken for frozen simulation.

The audit found and repaired a hover highlight retained when its graph action became disabled. Keyboard focus now uses the same 32px inset treatment as toolbar hover inside the 44px target. Both regressions are covered with screenshots and checks. Inspection also found long desktop panels clipping their final rows; a flex layout now bounds the scrolling content inside the dialog. Physics and Quick Actions are verified at their final rows on desktop and phone in both engines. The native checkbox and compact pickers were normalized for WebKit; the reusable library also uses the same picker and slider track styling with 44px range targets and consistent note input typography. Desktop and phone optical captures put actual graph content behind both toolbar and context menu, with alternate lighting positions and reduced transparency.

The refinement set covers nested default/selected contours, idle nodes without outlines, larger 2.25-unit selected dots with unchanged dash spacing and animation phase, proper Enter/Backspace shortcut icons, centered note editors and viewport-aligned shader backdrops while panels move. Model checks measure 12-unit margins on all four sides, 30/42-unit nesting radii without altering the raw budget, a complete 144 by 84 placeholder with radius 30 for an empty group, 18-unit connection gaps, rounded bracket corners, preserved bracket anchors and exact 500ms membership deadlines.

Optical checks require a continuous single peak for thin white stripes and for horizontal and vertical lines at large progressive blur radii. Repeating stripes lose high-frequency contrast toward the panel. The densely sampled Gaussian pyramid removes the former grid artifacts, while filtering both axes before downsampling prevents direction-dependent aliasing. The 14px bevel and normal-driven lighting pass both engines; the highlight lobe uses widths of 0.70 along x and 0.085 along outward z. Measured side-corner highlights retain about half the peak contribution while the flatter front-facing portion returns to the dark baseline. Pointer lighting and unrelated panel edits no longer rerun the modal convolution; filtered scene and modal textures are cached separately. See [the rendering pipeline](RENDERING-PIPELINE.md) for the equations and approximations.

Run `npm run verify:visual` with the preview running. Manifests and `summary.json` are in `preview/qa/visual-audit/`. Chromium toolbar swiping uses native CDP touch input; automated mobile WebKit uses a synthetic wheel through the toolbar handler and synthetic canvas pointer events because its Playwright wheel API is unavailable in mobile mode. Physical Safari gesture behavior is not established by those emulated inputs.

## Limits

This web shader is not Apple's native Liquid Glass implementation. Screenshots and browser tests demonstrate the implementation's behavior, not indistinguishability from native iOS. Physical iPhone Safari, device GPU performance, VoiceOver, keyboard and IME behavior remain unverified.

The original context mentioned an 83-test suite which was not supplied and was not run. Current checks are not an exhaustive audit of every physics configuration.
