# Graph Notes design system

## Material hierarchy

Pure **#000000** forms the workspace. Existing Co-Student GlassButton, GlassContainer, ContextMenu, HoverPill, GlassMorph and press behavior form the controls. The graph stays matte graphite. Editor and settings panels use solid surfaces for reading; floating toolbars and context menus share glass, following [Apple's material hierarchy](https://developer.apple.com/design/human-interface-guidelines/materials).

A shared WebGL renderer applies the approved analytic glass material to CSS objects. Rendered width, height and uniform corner radius define each surface; cap height equals the radius. The frozen preset is shape n=2, cap flatness=0.8, lighting z scale=0.04, IOR=1.46, micro-slope roughness=0.01 and zero background gap. Two curved interfaces provide Snell refraction and Fresnel transmission; ray differentials define the frosting footprint. Sharp normal-based rim lighting is added afterward, using the inherited CSS brightness multiplier (initially 1). Menus and toolbar share these optics. Ordinary controls have no drawn perimeter strokes, while focus and selection remain visible. See [the reusable material API](src/rendering/glass/README.md).

One GPU context draws an atlas for all controls with moving surfaces in step with presentation frames and stationary surfaces retaining their 30fps scene budget, capped at 1.5 device pixels per CSS pixel. Unchanged textures and finished surfaces are reused. This avoids reliance on SVG displacement inside CSS backdrop-filter, which has [a WebKit compatibility issue](https://bugs.webkit.org/show_bug.cgi?id=245510).

The app defaults to full glass and exposes Reduce transparency in View settings. Increased contrast selects the opaque material; reduced motion suppresses decorative transitions. CSS blur is the fallback when no app-owned backdrop or WebGL is available. This is a web material, distinct from Apple's native Liquid Glass renderer.

| Role | Value |
| --- | --- |
| Canvas | #000000 |
| Reading sheet | #141416 |
| Grouped rows | #242426 |
| Opaque fallback | #1C1C1E |
| Primary text | #F5F5F7 |
| Secondary text | #B5B5BC |
| Muted text | #98989F |
| Accent | #73B7FF |
| Destructive | #FF7A80 |
| CSS glass fallback | rgb(65 65 70 / 18%) |
| CSS glass filter | blur(8px) saturate(150%) brightness(1.08) |
| Hover/focus fill | white at 15% |
| Matte nodes | #1B1B1E |
| Root hulls | #0E0E10 |
| Connections | #727278 |

## Geometry and type

| Element | Geometry |
| --- | --- |
| Glass shell, context menu, sheet | 20px corner radius |
| Cell, menu highlight, input | 16px corner radius |
| Node | 18px corner radius, 15px type |
| Button and menu row target | 44px minimum height |
| Shell padding | 2px |
| Toolbar shell | 40px visible height inside a 48px layout box |
| Toolbar hover highlight | 32px height, 6px inset within target |
| Menu highlight | 40px height, 2px inset within row |
| Visual hull padding | 12 graph units at each nesting level |
| First group corner | 30 units: node radius 18 + margin 12 |
| Nested corners | Add 12 units per enclosing group |
| Node perimeter | No stroke when idle; larger blue clockwise dots when selected |
| Group perimeter | Subtle gray dots; larger blue clockwise dots on selection, preserving spacing and phase |
| Connections / brackets | 1.75px stroke; 18-unit endpoint gap; 3-unit bracket corner |

Platform system type resolves to SF on Apple devices. Menu labels and panel titles use 17/22px, reading body and inputs 17/24–26px, supporting copy 15/22px and captions 12–13/16–18px. Editor titles use 28/34px. No proprietary font is distributed.

## Controls

The bottom toolbar has one row at every viewport width. Phones scroll horizontally. Its three segments are:

1. File, Preferences.
2. New note, Edit selection, Group/Ungroup, Duplicate, Delete.
3. Undo, Redo.

Unavailable actions are disabled. A single selected group offers Ungroup, and New note adds inside it; other object selections offer Group. There is no header, Link button, tool mode, connection dot, More menu or zoom readout.

File contains import/export, JSON recovery and clear. Preferences opens View settings, with Physics collapsed. Help and Find are available there. Ordinary node context menus are flat: **Edit, Duplicate, Group/Ungroup, Delete**. Blank canvas offers **New note here**. Edge context menus offer label editing, reversal and deletion. No clipboard, Move to, Cut or organisational submenus appear in notebook menus. Desktop Control/Command-C and V retain structured copy/paste.

Right-drag an object to connect it. On touch, hold for 450ms until it lifts, then drag to a destination. Hold and release opens the context menu. Release a connection on empty canvas to create a connected note. Control/Command-drag and Control/Command-Enter remain available. One selected source plus the Enter shortcut arms the canvas for a destination click; two selected objects connect directly. Escape cancels.

The mouse wheel zooms around the pointer. Shift-wheel pans. Middle-drag, right-drag empty canvas and Space-drag pan. Touch uses empty-space pan and pinch; selection supports area dragging and an additive two-finger chord. Help describes these gestures and keyboard routes.

## Group membership

The visible outline is the convex hull of rounded child surfaces offset outward by 12 units. A surrounding group includes the inner group’s painted margin before adding its own, so rounded corners accumulate naturally. Titles get a small additional lift to keep nested labels legible. Subtle dotted perimeters distinguish nested surfaces. Nodes have no idle outline. Selected node, group and marquee dots are 2.25px thick. Their approximately 6px repeat interval is fitted to an integral count around each closed perimeter, eliminating the seam. Selection preserves the contour phase while increasing dot width. Dots move clockwise; reduced motion keeps them still.

The raw convex hull treats each node as four rectangular corner points. Rounded paint and 12-unit padding are excluded from its perimeter, intersection tests and simulation. Every ancestor's starting raw perimeter is recorded on drag start.

If the current hull exceeds **150%** of that perimeter, supporting half-planes find the closest feasible translation for the moving corners. The visual hull uses this virtual position; the real node stays at the pointer. Fixed corners remain unchanged. When the real dragged box completely stops intersecting the bounded hull, the visual hull excludes it.

Departure then previews for **500ms**. Only during that interval, a hidden hull projects the moving box using a **125%** budget. Returning into it restores visible membership and cancels departure. After expiry, departure commits and the hidden hull is no longer computed. Late pointer events cannot revive that preview.

While held, entry requires **500ms of continuous intersection** with the target's raw hull. Moving away cancels the candidate and resets the timer. Releasing during an active entry or departure preview commits the proposed membership immediately, without moving the dropped object.

A dragged child group retains its own full shape during departure: only ancestor hulls exclude its contribution. This also applies to empty child groups, whose complete fallback footprint participates in projection.

Only dragged objects are pinned. Other members and containing groups keep simulating. Nested departure keeps the starting budget of ancestors that still contain the node. Dragging a group's final member uses its starting footprint as a stationary reference, because translating a single box does not increase its perimeter. A whole drag, including simulation and reparenting, remains one undo command.

`GROUP_PREVIEW_MS` defaults to 500. `controller.groupPreviewMs` can be set to 500–1000 for experiments. The original four-corner geometry/model/physics/routing source remains unchanged; the subclass supplies the new hull construction and pinning rules.

## Reusable components

| UI | Implementation |
| --- | --- |
| Buttons and toolbar | GlassButton, GlassTextButton, GlassContainer, GlassCell |
| Hover and press | HoverPill and existing shell response |
| Context menus | ContextMenu, FloatingPortal |
| Variable-size shell | GlassMorph |
| General pressable | Pressable |
| Optical backdrop | GlassBackdrop, GlassBackdropProvider, GlassRefraction |
| Inputs | Field and shared CSS |
| Switch and segments | Switch, SegmentedControl |
| Confirmation | Native ConfirmationDialog |
| Editor, search, preferences, file | NotebookSheet, native dialog |
| Status and empty states | Live notebook status and reference compositions |

Tokens live at document scope so body portals inherit them. The component reference demonstrates hover, pressed, selected, disabled, focus, loading, invalid, empty and success states. The component library still supports submenus for other applications; the notebook uses flat context actions.

Native dialogs contain focus. Scrolling stays inside panels; safe areas and visual viewport changes account for mobile keyboards. Editing, dragging, duplication and connected creation form single undo commands. Invalid imports are atomic; malformed saved JSON is preserved for recovery.

Current browser and screenshot evidence is recorded in `VERIFICATION.md`. Physical iPhone Safari, VoiceOver and native iOS visual equivalence require a device pass.

The optical pipeline, prior ghosting causes, current approximations and diagnostic evidence are explained in [RENDERING-PIPELINE.md](RENDERING-PIPELINE.md).

GlassContainer and Pressable use shared native CSS transitions to scale their whole shell by 1.035 on an enabled press, including contents and the inset pill. Adjust `--control-press-scale` and `--control-press-duration` to tune that feedback. Touch presses use the same pill as desktop hover. The unmasked shell owns the drop shadow. Graph objects use the same presentation enlargement, without changing physics or membership geometry. At 450ms an unmodified stationary mouse or touch press enters connection mode and returns the object to ordinary size.

Sheets slide fully in over 320ms from the right on desktop and bottom on mobile, at full opacity. Close and header-drag dismissal slide out over 240ms. The viewport backdrop stays outside the animated panel; physics and node line positions remain independent. Mobile sheets have square bottom corners and stay at bottom zero while the keyboard is visible; content receives keyboard-height scroll space. The whole header can dismiss the sheet by dragging, except its controls. Header shadows remain unmasked. Reduced motion skips the slide.

Hover and focus share one persistent measured pill, so crossing cells preserves the preceding position and interpolates to the next. Nested group interiors remain transparent but have a separate SVG hit path; ancestors paint first so the deepest free interior receives the pointer. The editor suppresses native context menus, and touch surfaces hide keyboard hints.
