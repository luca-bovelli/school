# Graph Notes

A black-canvas graph editor and reusable glass UI. Published editor: [luca-graph-notebook.netlify.app](https://luca-graph-notebook.netlify.app). Saves are local to each browser; File → Export/Import moves documents between devices.

## Develop

```sh
npm ci
python -m pip install -r requirements-qa.txt
npx playwright install chromium webkit
npm run build
npm run preview
```

The preview prints both `http://127.0.0.1:4178/` and private LAN addresses for phones on the same network. Keep it running in one terminal. In another:

```sh
npm run build:library
npm run verify
npm run format:check
```

`npm run verify` covers module dependency boundaries, shared document sessions, types, model commands, Tiptap schemas/migration and unified text/graph history, two embedded editors, desktop/touch flows, modal animation in Chromium/WebKit, WebGL context recovery, native-versus-shader label geometry and numeric progressive-blur checks. Screenshots and reports go to `preview/qa/`. `verify:glass`, `verify:sheets` and the historical visual suites provide additional focused checks; historical fixtures may describe earlier design revisions.

## Document format

Saved/exported data is Tiptap JSON: a `doc` containing ordinary text blocks and a custom `graph` block. Graph children use `graphNode`, `graphGroup`, and `graphEdge`. Notes contain standard rich text blocks, including text marks. Groups nest their objects; edges reference stable IDs. The editor uses a typed spatial index internally and preserves other document blocks during editing.

[Document format and migration](DOCUMENT-FORMAT.md) specifies the schema, limits and multiple-graph behavior. Existing version-1 saves migrate automatically into `graph-notebook-v2`; the original save stays intact. Invalid loads remain recoverable. The graph's expandable note UI edits plain text; unchanged text retains imported formatting, while a text edit replaces that note's body with paragraphs.

Graph commands and native text transactions share a ProseMirror document/history built from Tiptap extensions. Each completed drag or editing session is one undo step; physics and previews do not create history. Custom text extensions can be supplied by a host. See [architecture](ARCHITECTURE.md) and the proposed [performance goals](PERFORMANCE-GOALS.md). The [rendering pipeline](RENDERING-PIPELINE.md) describes the shared primitives and native label cache.

## Reuse

`npm run build:library` produces ESM entry points and TypeScript declarations in `lib/`. React 19, React DOM, Motion and Lucide remain peer dependencies. The Tiptap schema is an optional entry point requiring `@tiptap/core`.

```tsx
import { NotebookApp, NotebookController } from '@graph-notes/design-system/notebook'
import '@graph-notes/design-system/theme.css'
import '@graph-notes/design-system/sheet.css'
import '@graph-notes/design-system/notebook.css'

// Create once per mount; dispose on teardown. null disables device persistence.
const controller = new NotebookController(null)
// Embedded instances fill their host container and own their focus/material scope.
<NotebookApp controller={controller} embedded />
```

The package also exports controls from its root and `/ui`, `Sheet`, and `GlassBackdrop`. The headless `/document` entry point owns shared document state/history; `/graph` exposes GraphCanvas and a GraphController that receives a host-owned session. Screen and panel layouts are centralized under `src/ui/views`; graph logic, rendering and browser integrations remain separate. Importing it does not mount an application. Multiple persistent editors should use distinct controller `storageKey` options. Apply `data-graph-ui` to a generic UI root for scoped resets/tokens.

```tsx
import { graphExtensions } from "@graph-notes/design-system/tiptap";
// Add graphExtensions alongside StarterKit in a host Tiptap editor.
```

For several graph views inside one note, share the document session:

```ts
import { GraphController, createNotebookSession } from "@graph-notes/design-system/graph";
const session = createNotebookSession(documentJSON);
const firstGraph = new GraphController({ session, graphId: "first" });
const secondGraph = new GraphController({ session, graphId: "second" });
// Native text transactions go through session.dispatch(transaction).
// Dispose controllers when their views unmount; the session remains with the note.
```

The separate rich text prototype is at `/rich-text/index.html`. It uses the full reusable FormattingToolbar, native Tiptap editing and the existing glass shader. It supports headings, marks, colours/highlights, links, nested bullet/number/task lists, quotes, code, dividers, tables, resizable local images with captions, search/replace, device saving and JSON/HTML/Markdown import/export. Prototype images are embedded in JSON and notes live in a separate IndexedDB store. Markdown cannot preserve every visual style. Graph node editing and embedded graphs are deliberately separate until integration; no reduced formatting profile is introduced.

Import `RichTextController`, `RichTextEditor`, `FormattingToolbar` or the composed `RichTextView` from `/rich-text`, and load `theme.css`, `sheet.css` and `rich-text.css`. The host owns controller lifetime and can inject persistence. Run `npm run verify:text` for Chromium/WebKit desktop/touch checks and screenshots. The shape binder never mutates editable document DOM; that belongs to the editor. This package is private; building it does not publish anything to npm.

## Materials and geometry

CSS width, height and radius define the analytic squircle and optical surface. Add `className="glass-material"` or `data-material="glass"` within a scoped `GlassBackdropProvider`. The owner supplies the scene pixels; arbitrary DOM backgrounds require an adapter or use the CSS fallback. [Material API](src/rendering/glass/README.md) and [rendering pipeline](RENDERING-PIPELINE.md) describe this contract.

The approved material remains n=2, cap flatness=.8, lighting z scale=.04, IOR=1.46, roughness=.01, background gap=0, brightness=1, and #4C4C4C at 42%. Refraction/frosting filters transmission; the analytic rim remains sharp. Geometry tokens live in `src/geometry/control-geometry.json`, generating CSS and TypeScript values from one source. Visible control faces are 44px, icons 20px, and shell padding 2px.

The generic sheet receives explicit surface geometry and animation progress. It transforms scene pixels without changing canvas layout. Toolbar exit and panel entry share timing; blur/dimming follow the panel's progress. Mobile sheets have square bottom corners and support header dragging. Preferences keeps Reduce transparency and Help available.

## Interactions

One horizontally scrolling bottom toolbar contains File/Preferences, graph actions, and Undo/Redo. Right-drag or hold for 450ms then drag creates a connection on desktop/touch. Ctrl/Command-drag and Ctrl/Command-Enter are desktop alternatives. Context menus expose edit/rename, duplicate, group/ungroup and delete; clipboard shortcuts remain desktop-only. Wheel zooms at the pointer; Shift-wheel pans. Touch supports pinch, pan, additive two-finger selection and area selection.

Group membership uses rectangular node corners, separate from visual hull padding. A 150% perimeter budget limits the visible stretch; a 125% hidden return hull exists during a 500ms departure preview. Entry also requires 500ms while held. Releasing during either preview immediately commits the candidate state, with exact undo and preserved drop position. Only dragged objects are pinned. Nested/empty child groups participate correctly. `controller.groupPreviewMs` is configurable.

## Performance and architecture

[Architecture](ARCHITECTURE.md) maps ownership and extension points. [Code review](CODE-REVIEW.md) records findings and implementation status. [Performance plan](PERFORMANCE-PLAN.md) covers loading, frames/input, CPU/GPU, memory, scale and device testing. [First optimization results](PERFORMANCE-RESULTS.md) records the measured changes and remaining targets.

Open `http://127.0.0.1:4178/performance/index.html` for repeatable fixtures (5–500 objects, nested groups, 0–2000 edges), glass/modal toggles and downloadable stage timings. Profiling is opt-in; production omits the diagnostic global. CPU submission times are not GPU execution times. Physical iPhone/Safari profiling remains necessary before claiming a hardware performance budget.

## Publish

`npm run build:netlify` produces the graph editor, separate rich text prototype and hashed JS/CSS assets in `dist/`, with immutable asset caching. QA and local saves are excluded. Run `npm run verify:production` after the production build to validate its local server without debug globals; `npm run verify:netlify` checks the deployed assets and UI. `npm run deploy:netlify` updates the linked site using an environment token or the existing CLI login; credentials are never embedded in the app. `netlify.toml` supports a Git-connected build with this directory as its base.

The standalone `graph-notebook-dark.html`, component gallery `design-system.html`, and retained original geometry reference are development artifacts. They are regenerated by the build and are not required by consumers.
