# Architecture

## Structure and dependency direction

This is one browser application with independently importable library entry points. Screens are not services. UI composition, document authority, graph behavior, rendering and platform integrations have separate owners.

```text
src/
  app/                       Bootstrap and standalone composition
  document/                  Shared document session, JSON types and storage port
  graph/
    model/                   Topology, hierarchy, validation, JSON projection
    nodes/                   Persisted Tiptap graph element definitions
    runtime/                 Physics, hulls, routing and spatial calculations
    GraphController.ts       Graph commands and temporary interaction state
    GraphDocument.ts         Graph adapter over the shared document session
  text/                      Rich text extensions, native editing adapter and search
  ui/
    views/                   Screen and panel layouts, grouped by screen
      notebook/              NotebookView and its editor/file/help panels
      gallery/               Design system preview styles
    components/graph/        GraphCanvas, contour component, graph UI helpers
    components/rich-text/    RichTextEditor and the reusable FormattingToolbar
    primitives/              Reusable controls, menus, sheets and material provider
    hooks/                   UI focus and pointer helpers
    design/                  Color, typography and motion tokens
  rendering/
    native/                  Shared native text cache and canvas primitives
    glass/                   Reusable GPU materials and progressive blur
    graph/                   Graph DOM presentation and shader scene adapter
    shapes/                  Native squircle shape binding
  geometry/                  Pure vectors, squircles and shared geometry tokens
  integrations/browser/     Local storage loading/migration and clipboard adapter
  diagnostics/              Opt-in measurements
  entries/                   Public library export surfaces
```

`ui/views` is the overview of the application's screens and panels. Future dashboard, settings, document and chat layouts belong here. Views compose primitives and reusable components and can own presentation state. They do not implement physics, mutate saved topology themselves or own a second document engine.

The graph canvas is a complex reusable component, not another screen. `ui/components/graph/GraphCanvas.tsx` owns React structure, element registration, lifecycle and event forwarding. `rendering/graph/GraphPresentation.ts` owns native frame presentation and measurements; `GraphLabels.ts` and `paintGraphBackdrop.ts` adapt those same native labels and SVG paths for shaders. No independent typography layout engine is introduced.

`document`, `geometry` and `diagnostics` do not import graph/UI/rendering/platform implementations. Graph logic depends on the document API and pure geometry, never UI or browser integration implementations. Renderers do not import React or view components. Only the graph scene adapter depends on graph types; generic glass/native rendering remains model-independent. Generic UI primitives cannot import application views or graph logic. The host in `app` composes the layers and injects platform ports.

`npm run verify:architecture` checks these import boundaries. `npm run verify:session` verifies shared ownership, history, sibling preservation, graph view disposal and graph-independent text documents.

## Document authority and graph projection

`document/DocumentSession.ts` owns the immutable ProseMirror state and its history, using a Tiptap schema assembled from host-supplied extensions. It accepts native transactions or atomic state transformations, validates before publishing, creates minimal delta steps for completed commands and exports shared document JSON. It does not know graph object types, physics, DOM elements or local storage. The reserved internal metadata attribute retains its historical name for compatibility; exported root metadata remains ordinary JSON attributes.

`graph/documentSession.ts` is the notebook schema-composition helper. It registers standard text extensions and graph schemas, preserves graph attributes and validates every graph block, including graph ID uniqueness. A text-only host can instantiate `DocumentSession` without graph extensions. The separate rich text prototype uses `text/RichTextController.ts`: Tiptap supplies the native editing view, input/paste rules and plugins, while its exact schema, immutable state and history are shared with DocumentSession. Official beforeTransaction/transaction events validate and publish editing changes; session-originated changes update the same view. There is no second history or JSON synchronization loop. Graph embedding and editing graph-node bodies remain future integration work.

`graph/GraphDocument.ts` translates a selected graph block into the typed spatial projection and commits only that block into the latest document. A stale projection cannot replace surrounding paragraphs or sibling graphs. Explicit whole-document import is a separate commit path. Root metadata participates in the shared transaction/history. Default attributes and unsupported types/marks/attributes retain the existing import/export policy.

`GraphController` requires a host-owned session and optional graph ID. Several graph controllers can share the same session. They retain their own camera, selection, pointers, drafts, hull caches and live physics. Session subscriptions update affected graphs and shared history controls. ProseMirror structural sharing lets an unrelated paragraph transaction leave the graph's canvas snapshot unchanged. Disposal unsubscribes a graph view; it never destroys the host session.

Physics positions remain working coordinates until a boundary. `model/liveLayout.ts` preserves those coordinates when a native transaction did not change the corresponding axis or parent. Layout synchronization is non-history; completed graph commands and drags are separate undoable transactions. Native text transactions retain normal ProseMirror grouping. Invalid changes reject before document state or history changes.

The spatial projection still includes surrounding JSON for compatibility with existing standalone codecs. Those fields are not the authority for graph commands, saving or exporting: the graph adapter merges into the current session document. Removing those compatibility fields can accompany a future versioned codec change rather than forcing a data migration in this restructuring.

## UI, materials and overlays

The existing approved behavior and material parameters are retained. Native labels remain visible throughout modal animation. UI measurements use committed content/font revisions, not overlay progress. The canvas subscription excludes panel requests and toasts. Opening a sheet cannot own or modify graph layout, camera or text formatting.

A scoped `GlassBackdropProvider` receives scene painting, CSS-pixel coordinates, glass surface bounds and modal animation progress. The shader processes that scene; it cannot sample arbitrary HTML without a scene adapter. `rendering/glass` contains the generic shader and browser/GPU implementation, while the React provider lives in `ui/primitives`. Generic shape math lives in `geometry`; DOM shape binding lives in `rendering/shapes`.

The modal receives a fixed final blur field and an independent moving surface rectangle/progress. Controls anchor to the dynamic browser viewport while the graph retains its stable large viewport; keyboard offsets apply only to panel content padding. Toolbar visibility remains suppressed through sheet exit. Shadows and full-screen blur are not clipped by the material silhouette. Shader failure/reduced transparency leaves usable native content.

## Public libraries and compatibility

The package builds ESM entry points, declarations and CSS without mounting an application:

- Root and `/ui`: reusable controls, design tokens, providers and native primitives.
- `/document`: the headless session and document types; no graph or React imports.
- `/graph`: GraphCanvas, GraphController, graph adapter, types and notebook schema composition.
- `/notebook`: the composed NotebookView plus the existing NotebookApp/NotebookController/NotebookDocument API names.
- `/glass`: generic GPU material renderer and CSS material binding.
- `/tiptap`: persisted graph element extensions, without graph UI.
- `/rich-text`: rich text controller, editor, formatting toolbar and separate prototype view; load theme.css, sheet.css and rich-text.css. It has no graph dependency or graph-node editing profile.

`app/createNotebookController.ts` is the standalone compatibility facade. It supplies browser storage/clipboard and a session to the core GraphController. `NotebookApp` aliases NotebookView and `NotebookDocument` aliases the graph adapter. These are API aliases/convenience construction, not duplicate implementations. Existing import paths and named exports remain usable; new embedded components can receive an explicitly shared session.

A host owns component disposal, sized containers and material/focus roots. Multiple independent persisted notes need distinct storage keys. Shared-session embedded graphs normally leave persistence to their host. No backend code exists yet. The browser entry points must never import a future Node/Codex server implementation.

## Adding future capabilities

A new graph node kind has two responsibilities: its saved content, validation and graph behavior under `graph/nodes`/`graph/model`, and its visual/editor component under `ui/components/graph/nodes`. The host composes their definitions explicitly. `graphObject` hierarchy type (node or group) and display kind (note, text block, timeline) are distinct concepts; adding a timeline should not duplicate grouping, selection, connection or history engines. We do not add unused kinds or a speculative registry before their schemas are defined.

The rich text component lives under `ui/components/rich-text`; the containing note screen stays under `ui/views/rich-text`. Text extensions and editing/search behavior live in `text`. FormattingToolbar is the full toolbar to reuse later, including for expandable node content; there is no reduced Format-button variant. ElementBackdrop snapshots committed native block styles/layout using the shared rasterization cache, supplying pixels to the existing glass shader while the HTML stays visible and editable. Browser persistence is injected from the standalone app, using a separate IndexedDB store. Prototype image files are embedded in the saved JSON; an external asset service can replace this at integration time. A graph Tiptap NodeView should reuse GraphCanvas and a controller over the parent document session. A detached sidebar editing a node body needs scoped transactions mapped into that same session; it must not create an independently saved document/history. Stable paragraph and graph-qualified object references belong in document/domain definitions, not DOM coordinates.

AI chat is a view; AI proposal creation/approval/rejection are validated document commands. A future Codex bridge is an actual backend process outside browser `src`, with a browser client under `integrations`. Transport contracts should remain headless and server-safe. Rendering, network transport and AI code do not own alternate document authorities.

Keep these as module boundaries inside the existing package until separate distribution is useful. Turning each folder into an independently published package now would add build/dependency overhead without changing the ownership rules. No architecture can eliminate every future refactor, but screens, node kinds and backend integrations can be added without moving the existing layers again.

## Remaining measured work

The graph gesture controller is still large, and physics still checks sibling pairs. This restructuring changes ownership and module boundaries, not force laws or shader quality. Further gesture extraction, workers, geometry caches or GPU backend changes need profile evidence and interaction tests. The performance harness measures CPU stages, frame intervals and available JS heap; native GPU execution and iPhone keyboard behavior require physical-device tools.
