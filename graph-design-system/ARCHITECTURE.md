# Architecture

## Ownership

- `src/primitives/`: reusable controls, menus, portal, animated Sheet and glass provider. A provider root scopes materials, floating content and focus.
- `src/design/`: colors, motion, typography and shared geometry. Edit `geometry.json`; `generate-geometry.mjs` emits its CSS counterpart.
- `src/shapes/`: analytic squircle equation, contour tracing and native element binding.
- `src/rendering/`: reusable native text rasterization/cache, fractional CSS box measurement and SVG-to-Canvas2D primitive translation. It has no notebook model dependency.
- `src/materials/glass/`: generic WebGL renderer, analytic material and modal blur shaders. It accepts scene painting, local root coordinates, surface bounds and animation progress. It has no notebook selectors or graph model dependency.
- `src/notebook/document.ts`: Tiptap JSON boundary, validation, migration and rich text preservation. `tiptap.ts` declares the graph extensions; `NotebookDocument.ts` owns the ProseMirror state and history built from those extensions and the host text schema.
- `src/notebook/notebookModel.ts`: canonical typed graph operations and hierarchy index.
- `src/notebook/geometry.js`: retained pure geometry algorithms. `graph-core.js`: simulation, curves and routing; imports the typed model rather than maintaining another model implementation.
- `NotebookEngine.ts`: nested hull geometry, raw membership hulls and virtual stretch projection.
- `NotebookController.ts`: graph commands, selection, pointer/keyboard state, drag preview and persistence. Commands commit through `NotebookDocument`; no controller undo/redo stacks remain.
- `GraphCanvas.tsx`: React structure, DOM registries and animation scheduling. `GraphPresentation.ts`: frame DOM writes. `GraphLabels.ts`: cached native HTML/SVG label adapter. `paintGraphBackdrop.ts`: stacking/transforms of shared primitives for the material source.
- `panels/`: independent editor, rename, search, physics, help and file views. `NotebookApp.tsx` composes them with toolbar/menu actions and active-editor shortcuts.
- `performance.ts` and `dev/performance/`: opt-in bounded measurements and repeatable fixtures.

## Data flow

Tiptap JSON → Tiptap schema / ProseMirror document and history → typed working spatial projection → engine / native SVG and DOM / scene adapter → scoped glass renderer. User commands commit delta transactions to the document. Physics positions, unfinished drafts and gesture previews live in the working projection until their boundary; no simulation frame creates a history event.

Commands validate complete changes before history/persistence commit and roll back invalid changes. Limits apply consistently to imports and supported edits. Derived engine caches are pruned on deletion. Hierarchy queries use an index rebuilt on model changes; imperative geometry writes do not create React renders every frame.

Overlay requests have their own presentation state. The canvas subscription excludes panel requests and toasts, so opening a dialog does not remeasure note text. The modal renderer receives a fixed final blur field and independent moving surface rectangle/progress. It never owns graph layout or camera state. Dialogs declare `data-squircle-container` so the shape binder publishes their silhouette to the surface child without clipping full-screen pixels or shadows. Controls anchor to the dynamic browser viewport while the graph retains its stable large viewport; keyboard offsets apply only to panel content padding. Toolbar visibility remains suppressed until the sheet has fully closed. Canvas containers use non-scrolling clipping so native focus restoration cannot shift their contents during toolbar animations.

## History

The document/history authority is `NotebookDocument`, using the same ProseMirror history engine as Tiptap UndoRedo. There is no hidden contenteditable view and no second history. The controller retains temporary snapshots only for cancellation/validation and unfinished editing sessions.

Commands create attribute steps and the smallest changed text/content slice, sharing untouched ProseMirror nodes. Each graph command, completed drag and completed note/physics editing session closes its history boundary; native text transactions retain ProseMirror grouping. Physics positions synchronize as non-history attribute updates at boundaries. Imports and external transactions validate before applying; unsupported text types/attributes are rejected instead of silently stripped.

`controller.history.state` provides the current immutable EditorState. `controller.applyTransaction(transaction)` is the shared entry point for future rich-text edits; it refreshes the spatial projection while preserving the active UI. `controller.history.toJSON()` exports committed content; controller export/save includes live layout and unfinished drafts, preserving existing autosave semantics. Registered root document attributes remain native schema fields. Additional root metadata is held in the reserved `__graphDocumentAttributes` schema attribute and unwrapped at the JSON boundary, so it also participates in undo. Consumers supply `textExtensions` for custom nodes/marks.

See the [Tiptap UndoRedo extension](https://tiptap.dev/docs/editor/extensions/functionality/undo-redo).

## Reuse contract

A `NotebookApp` owns its material root, SVG identifiers and keyboard focus. A reusable focus boundary restores canvas focus when the active control is removed or disabled, and never recovers focus from another editor or a host-page control. Embedded apps fill a sized host; persistent controllers need distinct storage keys. Disposal belongs to the host. Generic glass cannot read arbitrary DOM pixels: callers supply a scene adapter in CSS-pixel coordinates relative to the provider root. Shader failure/reduced transparency leaves usable native content.

The package builds four ESM entry points, declarations and CSS; no entry point mounts the app. Tiptap/ProseMirror dependencies are required by the notebook entry point and optional for controls/glass-only consumers. The standalone bootstrap alone owns page-level canvas styling and development diagnostics.

## Remaining measured work

The controller's gesture state machine is still large, and physics still checks sibling pairs. Do not change force laws or move work to a worker without profile evidence and interaction regression tests. Further candidates include settled-scene sleep, explicit geometry revision caches, endpoint clearance caching, and a GPU timing backend. These are intentionally documented rather than claimed complete. The current harness measures CPU stages, frame intervals and available JS heap; native GPU execution and iPhone keyboard behavior require physical-device tools.
