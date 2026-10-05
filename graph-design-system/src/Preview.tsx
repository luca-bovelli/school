import { useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "motion/react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowUpRight,
  ArrowLeftRight,
  Check,
  CheckCheck,
  Copy,
  ChevronDown,
  CircleHelp,
  FileJson,
  Folder,
  FolderOpen,
  Group,
  Link,
  LoaderCircle,
  MoreHorizontal,
  Network,
  Pencil,
  Plus,
  Settings2,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Redo2,
  Unlink,
  X,
  Search,
} from "lucide-react";
import {
  GlassButton,
  GlassTextButton,
  ContextMenu,
  FloatingPortal,
  Field,
  Switch,
  SegmentedControl,
  ConfirmationDialog,
} from "./index";

function SectionLabel({
  number,
  title,
  detail,
}: {
  number: string;
  title: string;
  detail?: string;
}) {
  return (
    <div className="section-label">
      <span className="section-number">{number}</span>
      <h2>{title}</h2>
      {detail && <span className="section-detail">{detail}</span>}
    </div>
  );
}
function Sample({
  label,
  children,
  className = "",
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={"sample " + className}>
      <div className="sample-label">{label}</div>
      {children}
    </div>
  );
}
function App() {
  const [tab, setTab] = useState("Components");
  const [selection, setSelection] = useState("Node");
  const [segment, setSegment] = useState("Euclidean");
  const [reduced, setReduced] = useState(false);
  const [switchOn, setSwitchOn] = useState(true);
  const [speed, setSpeed] = useState(1.8);
  const [room, setRoom] = useState(1);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [toast, setToast] = useState("");
  const [dialog, setDialog] = useState(false);
  const [sheet, setSheet] = useState("");
  const [title, setTitle] = useState("A connected idea");
  const [content, setContent] = useState(
    "Good ideas rarely arrive alone.\n\nGive each thought a little space, then connect what belongs together.",
  );
  const [search, setSearch] = useState("");
  const [checks, setChecks] = useState(true);
  const sheetRef = useRef<HTMLDialogElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const notify = (message: string) => setToast(message);
  useEffect(() => {
    document.documentElement.dataset.transparency = reduced
      ? "reduce"
      : "normal";
  }, [reduced]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 3200);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (sheet && !sheetRef.current?.open) sheetRef.current?.showModal();
    else if (!sheet) sheetRef.current?.close();
  }, [sheet]);
  const tool = (label: string) => () => {
    setMenu(null);
    notify(label + " · component preview");
  };
  const openSheet = (name: string) => {
    setMenu(null);
    setSheet(name);
  };
  const nodeItems = [
    {
      icon: Pencil,
      label: "Edit note",
      onClick: () => openSheet("Edit note"),
      accessory: <kbd>↵</kbd>,
    },
    {
      icon: Copy,
      label: "Duplicate",
      onClick: tool("Duplicate"),
      accessory: <kbd>Ctrl D</kbd>,
    },
    {
      icon: Group,
      label: "Group",
      onClick: tool("Group"),
      accessory: <kbd>Ctrl G</kbd>,
    },
    {
      icon: Trash2,
      label: "Delete",
      color: "red" as const,
      onClick: () => {
        setMenu(null);
        setDialog(true);
      },
      accessory: <kbd>⌫</kbd>,
    },
  ];
  const toolbarItems =
    selection === "Connection"
      ? [
          {
            icon: Pencil,
            label: "Edit label",
            onClick: () => openSheet("Edit label"),
          },
          {
            icon: ArrowLeftRight,
            label: "Reverse direction",
            onClick: tool("Direction reversed"),
          },
          {
            icon: Trash2,
            label: "Delete connection",
            color: "red" as const,
            onClick: () => setDialog(true),
          },
        ]
      : [
          {
            icon: Plus,
            label: selection === "Group" ? "Add inside group" : "New node",
            onClick: () => openSheet("New node"),
          },
          {
            icon: Pencil,
            label: selection === "Group" ? "Rename group" : "Edit note",
            disabled: selection === "Multiple",
            onClick: () =>
              openSheet(selection === "Group" ? "Rename group" : "Edit note"),
          },
          {
            icon: selection === "Group" ? Unlink : Group,
            label: selection === "Group" ? "Ungroup" : "Group selection",
            onClick: tool(selection === "Group" ? "Ungroup" : "Group"),
          },
          {
            icon: Copy,
            label: "Duplicate selection",
            onClick: tool("Duplicate"),
          },
          {
            icon: Trash2,
            label: "Delete selection",
            color: "red" as const,
            onClick: () => setDialog(true),
          },
        ];
  return (
    <>
      <header className="site-header">
        <a href="#main" className="identity">
          <span className="identity-mark">
            <Network size={19} strokeWidth={1.6} />
          </span>
          <span>
            Graph notes
            <span className="identity-sub">Co-Student design system</span>
          </span>
        </a>
        <nav aria-label="Design system sections">
          {["Components", "Foundations", "In context"].map((item) => (
            <button
              key={item}
              aria-pressed={tab === item}
              onClick={() => setTab(item)}
            >
              {item}
            </button>
          ))}
        </nav>
        <a
          className="open-notebook"
          href="graph-notebook-dark.html"
          target="_blank"
          rel="noreferrer"
        >
          Open notebook <ArrowUpRight size={16} />
        </a>
      </header>
      <main id="main">
        <div className="intro">
          <div>
            <div className="eyebrow">
              <span /> DARK / 01
            </div>
            <h1>
              {tab === "Components" ? (
                <>
                  Familiar controls.
                  <br />
                  <span>A quieter kind of glass.</span>
                </>
              ) : tab === "Foundations" ? (
                <>
                  Black is the canvas.
                  <br />
                  <span>Light defines the controls.</span>
                </>
              ) : (
                <>
                  Room for your ideas.
                  <br />
                  <span>Everything else steps back.</span>
                </>
              )}
            </h1>
            <p>
              {tab === "Components"
                ? "The Co-Student interface, distilled for Graph notes. Soft glass, precise details, and a true black background."
                : tab === "Foundations"
                  ? "One material language, a small type scale, and a shared set of tokens. Made to carry your existing interface into the dark."
                  : "Your working graph notebook, with the dark theme applied. The controls float; the graph stays matte."}
            </p>
          </div>
          <div className="intro-aside">
            <span className="version">DESIGN SYSTEM / V1.0</span>
            <div className="ds-badge">
              <span className="ds-dot" /> Interactive specimens
            </div>
            <span className="aside-note">
              System type · 44px controls · Co-Student primitives
            </span>
          </div>
        </div>
        {tab === "Components" && (
          <>
            <section className="section">
              <SectionLabel
                number="01"
                title="Actions & navigation"
                detail="The existing controls, in dark glass"
              />
              <div className="showcase-top">
                <div className="toolbar-specimens">
                  <Sample label="WORKSPACE CONTROLS">
                    <div className="workspace-bar">
                      <span className="notebook-title">
                        Graph notes <ChevronDown size={13} />
                      </span>
                      <div className="workspace-actions">
                        <GlassButton
                          groupLabel="History example"
                          items={[
                            {
                              icon: Undo2,
                              label: "Undo",
                              onClick: tool("Undo"),
                            },
                            { icon: Redo2, label: "Redo", disabled: true },
                          ]}
                        />
                        <GlassTextButton
                          label="File"
                          onClick={() => openSheet("File")}
                        />
                        <GlassButton
                          icon={SlidersHorizontal}
                          label="Physics"
                          onClick={() => openSheet("Physics")}
                        />
                        <GlassButton
                          icon={CircleHelp}
                          label="Help"
                          onClick={() => openSheet("Help")}
                        />
                      </div>
                    </div>
                    <p className="sample-note">
                      One glass shell per group. Shared hover highlights and a
                      soft press response.
                    </p>
                  </Sample>
                  <Sample
                    label="SELECTION TOOLBAR"
                    className="selection-specimen"
                  >
                    <SegmentedControl
                      label="Selection type"
                      value={selection}
                      options={["Node", "Group", "Connection", "Multiple"]}
                      onChange={setSelection}
                    />
                    <div className="toolbar-stage">
                      <div className="selection-caption">
                        <span className="selection-tick" />
                        {selection === "Multiple"
                          ? "3 selected"
                          : selection + " selected"}
                      </div>
                      <GlassButton
                        groupLabel={selection + " actions"}
                        items={toolbarItems}
                      />
                    </div>
                    <p className="sample-note">
                      Actions follow the selection. Existing node, group,
                      connection, and multiselect states.
                    </p>
                  </Sample>
                </div>
                <Sample label="CONTEXT MENU" className="menu-specimen">
                  <ContextMenu items={nodeItems} width={232} />
                  <p className="sample-note">
                    The existing menu uses flat actions, shared 44px rows and an
                    inset highlight.
                  </p>
                </Sample>
              </div>
            </section>
            <section className="section">
              <SectionLabel
                number="02"
                title="Buttons & states"
                detail="Same geometry. One interaction language."
              />
              <div className="button-grid">
                <Sample label="ICON BUTTONS">
                  <div className="specimen-row">
                    <GlassButton
                      icon={Plus}
                      label="New node"
                      onClick={() => openSheet("New node")}
                    />
                    <GlassButton
                      icon={Group}
                      label="Active group action"
                      active
                      onClick={tool("Group action")}
                    />
                    <GlassButton icon={Redo2} label="Disabled redo" disabled />
                    <div ref={moreRef}>
                      <GlassButton
                        icon={MoreHorizontal}
                        label="Open context menu"
                        onClick={() => setMenu(moreRef.current)}
                      />
                    </div>
                  </div>
                  <p className="sample-note">
                    Default · selected · disabled · menu
                  </p>
                </Sample>
                <Sample label="TEXT ACTIONS">
                  <div className="specimen-row">
                    <GlassTextButton label="Cancel" onClick={tool("Cancel")} />
                    <GlassTextButton
                      label="Done"
                      tone="accent"
                      color="accent"
                      onClick={tool("Done")}
                    />
                    <GlassTextButton
                      label="Delete"
                      color="red"
                      onClick={() => setDialog(true)}
                    />
                  </div>
                  <p className="sample-note">Neutral · primary · destructive</p>
                </Sample>
                <Sample label="GROUPED CONTROLS">
                  <div className="specimen-row">
                    <GlassButton
                      groupLabel="Grouped example"
                      items={[
                        [
                          {
                            icon: Undo2,
                            label: "Undo grouped",
                            onClick: tool("Undo"),
                          },
                          {
                            icon: Redo2,
                            label: "Redo grouped",
                            onClick: tool("Redo"),
                          },
                        ],
                        [
                          {
                            icon: FolderOpen,
                            label: "File actions",
                            dropdownPosition: "below",
                            dropdown: [
                              {
                                icon: ArrowUpFromLine,
                                label: "Import",
                                onClick: () => openSheet("File"),
                              },
                              {
                                icon: ArrowDownToLine,
                                label: "Export",
                                onClick: () => openSheet("File"),
                              },
                            ],
                          },
                        ],
                      ]}
                    />
                  </div>
                  <p className="sample-note">One surface, multiple groups</p>
                </Sample>
              </div>
            </section>
            <section className="section">
              <SectionLabel
                number="03"
                title="Panels & input"
                detail="Glass around the actions. Solid surfaces for reading."
              />
              <div className="panels-grid">
                <div className="panel-column">
                  <div className="sample-label">PHYSICS POPOVER</div>
                  <div className="ds-panel material-panel">
                    <div className="ds-panel-header">
                      <h3>Physics</h3>
                      <Settings2 size={18} color="var(--muted)" />
                    </div>
                    <div className="ds-panel-body">
                      <Field label="Spring geometry">
                        <select className="ds-select" defaultValue="Manhattan">
                          <option>Euclidean</option>
                          <option>Manhattan</option>
                          <option>Chebyshev</option>
                        </select>
                      </Field>
                      <Field label="Settling speed" value={speed.toFixed(1)}>
                        <input
                          className="ds-range"
                          type="range"
                          min=".5"
                          max="3"
                          step=".1"
                          value={speed}
                          style={
                            {
                              "--range-progress":
                                ((speed - 0.5) / 2.5) * 100 + "%",
                            } as React.CSSProperties
                          }
                          onChange={(e) => setSpeed(+e.target.value)}
                        />
                      </Field>
                      <Field label="Breathing room" value={room.toFixed(1)}>
                        <input
                          className="ds-range"
                          type="range"
                          min=".5"
                          max="2"
                          step=".1"
                          value={room}
                          style={
                            {
                              "--range-progress":
                                ((room - 0.5) / 1.5) * 100 + "%",
                            } as React.CSSProperties
                          }
                          onChange={(e) => setRoom(+e.target.value)}
                        />
                      </Field>
                      <hr className="ds-divider" />
                      <div className="ds-control-row">
                        <div>
                          Switch specimen
                          <small>Reusable on / off control</small>
                        </div>
                        <Switch
                          label="Switch specimen"
                          checked={switchOn}
                          onChange={setSwitchOn}
                        />
                      </div>
                    </div>
                  </div>
                </div>
                <div className="panel-column">
                  <div className="sample-label">NOTE EDITOR</div>
                  <div className="ds-panel material-panel">
                    <div className="ds-panel-header">
                      <h3>Note</h3>
                      <Pencil size={16} color="var(--muted)" />
                    </div>
                    <div className="ds-panel-body">
                      <Field label="Title">
                        <input
                          className="ds-input"
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                        />
                      </Field>
                      <Field label="Content">
                        <textarea
                          className="ds-textarea"
                          value={content}
                          onChange={(e) => setContent(e.target.value)}
                        />
                      </Field>
                      <div className="panel-footer">
                        <span className="ds-badge">Editable specimen</span>
                        <GlassTextButton
                          label="Done"
                          onClick={() =>
                            notify("Specimen changes kept for this session")
                          }
                        />
                      </div>
                    </div>
                  </div>
                </div>
                <div className="panel-column utility-column">
                  <div className="sample-label">SEARCH & CHOICE</div>
                  <label className="search-box">
                    <Search size={16} />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Find a component…"
                      aria-label="Find a component"
                    />
                    <span aria-hidden="true">⌕</span>
                  </label>
                  <div className="search-results" aria-live="polite">
                    {search
                      ? [
                          "GlassButton",
                          "ContextMenu",
                          "GlassContainer",
                          "GlassMorph",
                          "Field",
                          "Switch",
                          "ConfirmationDialog",
                        ]
                          .filter((x) =>
                            x.toLowerCase().includes(search.toLowerCase()),
                          )
                          .join(" · ") || "No components found"
                      : "Search the reusable component names."}
                  </div>
                  <Field label="Geometry control">
                    <SegmentedControl
                      label="Geometry example"
                      value={segment}
                      options={["Euclidean", "Manhattan"]}
                      onChange={setSegment}
                    />
                  </Field>
                  <label className="ds-control-row">
                    <span>Checkbox specimen</span>
                    <input
                      type="checkbox"
                      className="ds-checkbox"
                      checked={checks}
                      onChange={(e) => setChecks(e.target.checked)}
                    />
                  </label>
                  <hr className="ds-divider" />
                  <Field label="Invalid input">
                    <input
                      className="ds-input"
                      aria-invalid="true"
                      aria-describedby="invalid-message"
                      defaultValue="Unfinished JSON…"
                    />
                    <span id="invalid-message" className="ds-field-error">
                      Check the JSON before importing.
                    </span>
                  </Field>
                  <div className="ds-control-row">
                    <div>
                      Reduce transparency
                      <small>Try the solid material fallback</small>
                    </div>
                    <Switch
                      label="Reduce transparency"
                      checked={reduced}
                      onChange={setReduced}
                    />
                  </div>
                </div>
              </div>
            </section>
            <section className="section">
              <SectionLabel
                number="04"
                title="Feedback & overlays"
                detail="Small signals, clear outcomes"
              />
              <div className="feedback-grid">
                <Sample label="STATUS">
                  <div className="feedback-stack">
                    <div className="ds-toast material-panel">
                      <Check size={16} color="var(--green)" /> Changes saved{" "}
                      <span className="toast-meta">just now</span>
                    </div>
                    <div className="inline-status">
                      <LoaderCircle size={16} className="ds-spinner" /> Opening
                      graph…
                    </div>
                    <div className="inline-status error-copy">
                      <CircleHelp size={16} /> Import could not be read. Your
                      graph is intact.
                    </div>
                  </div>
                </Sample>
                <Sample label="EMPTY STATE">
                  <div className="ds-empty">
                    <Network size={24} strokeWidth={1.4} />
                    <h3>A place to begin</h3>
                    <p>
                      Use New note or double click empty canvas to add your
                      first thought.
                    </p>
                  </div>
                </Sample>
                <Sample label="DIALOGS & SHEETS">
                  <div className="overlay-examples">
                    <GlassTextButton
                      label="New node"
                      onClick={() => openSheet("New node")}
                    />
                    <GlassTextButton
                      label="File panel"
                      onClick={() => openSheet("File")}
                    />
                    <GlassTextButton
                      label="Delete selection"
                      color="red"
                      onClick={() => setDialog(true)}
                    />
                  </div>
                  <p className="sample-note">
                    Try the overlays. Escape dismisses them and returns keyboard
                    focus.
                  </p>
                </Sample>
              </div>
            </section>
          </>
        )}
        {tab === "Foundations" && (
          <>
            <section className="section">
              <SectionLabel number="01" title="A hierarchy of materials" />
              <div className="material-grid">
                <div className="material-spec">
                  <div className="material-block black">
                    <span>00</span>
                  </div>
                  <h3>Canvas</h3>
                  <code>#000000</code>
                  <p>
                    The entire background. No gradient, texture, tint, or
                    visible grid.
                  </p>
                </div>
                <div className="material-spec">
                  <div className="material-block matte">
                    <span>01</span>
                  </div>
                  <h3>Content</h3>
                  <code>#1C1C1E</code>
                  <p>
                    Opaque graphite for the graph. This is a palette contract,
                    not a graph component.
                  </p>
                </div>
                <div className="material-spec">
                  <div className="material-block material-glass">
                    <span>02</span>
                  </div>
                  <h3>Controls</h3>
                  <code>Refraction + light / 18% CSS fallback</code>
                  <p>
                    The existing shell gains live scene refraction and curved
                    optical lighting in the notebook.
                  </p>
                </div>
                <div className="material-spec">
                  <div className="material-block material-panel">
                    <span>03</span>
                  </div>
                  <h3>Overlays</h3>
                  <code>20px radius / 44px rows</code>
                  <p>
                    Menus and toolbars share one glass material; reading panels
                    use solid surfaces.
                  </p>
                </div>
              </div>
            </section>
            <section className="section">
              <SectionLabel number="02" title="Color & typography" />
              <div className="foundations-two">
                <div className="swatch-list">
                  {[
                    ["Primary", "#F5F5F7"],
                    ["Secondary", "#B5B5BC"],
                    ["Muted", "#98989F"],
                    ["Selection", "#73B7FF"],
                    ["Destructive", "#FF7A80"],
                    ["Success", "#75D99A"],
                  ].map(([label, color]) => (
                    <div className="swatch-row" key={label}>
                      <span className="swatch" style={{ background: color }} />
                      <span>{label}</span>
                      <code>{color}</code>
                    </div>
                  ))}
                </div>
                <div className="type-list">
                  <div>
                    <span className="type-sample-title">
                      A connected thought
                    </span>
                    <code>Title / 28 · 34 / 650</code>
                  </div>
                  <div>
                    <span className="type-sample-panel">
                      Physics & connections
                    </span>
                    <code>Panel / 17 · 22 / 600</code>
                  </div>
                  <div>
                    <span className="type-sample-body">
                      Familiar controls, with room to breathe.
                    </span>
                    <code>Body / 17 · 24 / 400</code>
                  </div>
                  <div>
                    <span className="type-sample-caption">
                      Changes are saved in this browser
                    </span>
                    <code>Caption / 13 · 18 / 400</code>
                  </div>
                  <p>
                    Platform system type. SF on Apple devices, familiar system
                    fallbacks elsewhere. Inputs use 17px.
                  </p>
                </div>
              </div>
            </section>
            <section className="section">
              <SectionLabel number="03" title="Geometry & motion" />
              <div className="rules-grid">
                <div>
                  <h3>A 4px rhythm</h3>
                  <div className="spacing-scale">
                    {[4, 8, 12, 20, 24, 40].map((n) => (
                      <div key={n}>
                        <span style={{ height: n }} />
                        <code>{n}</code>
                      </div>
                    ))}
                  </div>
                  <p>
                    2px shell padding. 44px targets with 40px shells and 32px
                    toolbar highlights.
                  </p>
                </div>
                <div>
                  <h3>Rounded with purpose</h3>
                  <div className="radius-row">
                    {[16, 18, 20].map((n) => (
                      <div key={n} style={{ borderRadius: n }}>
                        {n}
                      </div>
                    ))}
                  </div>
                  <p>
                    16px cells and inputs, 18px matte nodes, 20px shells and
                    panels.
                  </p>
                </div>
                <div>
                  <h3>Quick, quiet feedback</h3>
                  <div className="motion-values">
                    <span>
                      Micro <b>120ms</b>
                    </span>
                    <span>
                      Menu <b>140ms</b>
                    </span>
                    <span>
                      Fade <b>160ms</b>
                    </span>
                  </div>
                  <p>
                    Existing Co-Student springs for glass morphs. Respect
                    reduced motion and reduced transparency.
                  </p>
                </div>
              </div>
            </section>
            <section className="section">
              <SectionLabel number="04" title="The material contract" />
              <div className="contract">
                <p>
                  <strong>Glass belongs to the controls.</strong> Toolbars,
                  buttons, menus, and temporary overlays share the glass
                  material. Persistent reading surfaces use solid fills and
                  separators.
                </p>
                <p>
                  <strong>The graph stays quiet.</strong> Matte dark grey nodes,
                  subtle group fills, and muted connecting lines. Selection gets
                  a narrow outline. No glass, glow, refraction, or blurred graph
                  labels.
                </p>
                <p>
                  <strong>The inspiration is a direction.</strong> This is a web
                  interpretation of{" "}
                  <a
                    href="https://developer.apple.com/design/human-interface-guidelines/materials"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Apple’s Liquid Glass guidance
                  </a>
                  , using your existing Co-Student controls.
                </p>
              </div>
            </section>
          </>
        )}
        {tab === "In context" && (
          <section className="section">
            <SectionLabel
              number="01"
              title="The working notebook"
              detail="Original graph engine · React interface"
            />
            <div className="notebook-preview">
              <iframe
                src="graph-notebook-dark.html"
                title="Graph notebook with the dark design system"
              />
            </div>
            <div className="context-caption">
              <p>
                Use the notebook normally: add, select, edit, connect, and
                group. Use File or Preferences; View and Help reveal secondary
                controls.
              </p>
              <a
                href="graph-notebook-dark.html"
                target="_blank"
                rel="noreferrer"
              >
                Open full screen <ArrowUpRight size={16} />
              </a>
            </div>
            <div className="contract compact">
              <p>
                <strong>UI only.</strong> The original simulation, routing and
                JSON schema remain compatible. Rounded node outlines and bounded
                hulls improve dragging; React owns the interface and gestures.
              </p>
              <p>
                <strong>Portable.</strong> The notebook is a standalone HTML
                file. The React primitives and CSS tokens are separate, reusable
                source files.
              </p>
            </div>
          </section>
        )}
        <footer className="site-footer">
          <span>Co-Student → Graph notes</span>
          <span>Pure black. Soft glass. Matte graph.</span>
          <a href="tokens.css" download="graph-notes-tokens.css">
            Download tokens <ArrowDownToLine size={14} />
          </a>
        </footer>
      </main>
      {menu && (
        <FloatingPortal
          anchorEl={menu}
          position="below"
          onClose={() => setMenu(null)}
        >
          <ContextMenu items={nodeItems} width={232} />
        </FloatingPortal>
      )}
      {toast && (
        <div className="live-toast ds-toast material-panel" role="status">
          <CheckCheck size={16} />
          {toast}
          <button
            aria-label="Dismiss notification"
            onClick={() => setToast("")}
          >
            <X size={14} />
          </button>
        </div>
      )}
      <ConfirmationDialog
        open={dialog}
        title="Delete this selection?"
        message="This is a component preview. In the notebook, deletion can be reversed with Undo."
        onCancel={() => setDialog(false)}
        onConfirm={() => {
          setDialog(false);
          notify("Deletion confirmed · component preview");
        }}
      />
      <dialog
        className="ds-dialog demo-sheet"
        ref={sheetRef}
        onCancel={() => setSheet("")}
        aria-label={sheet || "Panel"}
      >
        <div className="ds-panel-header">
          <h2>{sheet}</h2>
          <GlassButton
            icon={X}
            label="Close panel"
            tone="transparent"
            onClick={() => setSheet("")}
          />
        </div>
        {["Edit note", "Rename group", "New node", "Edit label"].includes(
          sheet,
        ) ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              setSheet("");
              notify(
                sheet === "New node"
                  ? "Node created · component preview"
                  : "Changes kept · component preview",
              );
            }}
          >
            <Field label={sheet === "Edit label" ? "Label" : "Title"}>
              <input
                autoFocus
                className="ds-input"
                required
                defaultValue={sheet === "New node" ? "" : title}
                placeholder="A new thought"
              />
            </Field>
            {sheet === "Edit note" && (
              <Field label="Content">
                <textarea className="ds-textarea" defaultValue={content} />
              </Field>
            )}
            <div className="ds-dialog-actions">
              <GlassTextButton label="Cancel" onClick={() => setSheet("")} />
              <button className="form-submit material-accent" type="submit">
                {sheet === "New node" ? "Add node" : "Done"}
              </button>
            </div>
          </form>
        ) : sheet === "Physics" ? (
          <div className="ds-panel-body">
            <Field label="Spring geometry">
              <select className="ds-select">
                <option>Manhattan</option>
                <option>Euclidean</option>
                <option>Chebyshev</option>
              </select>
            </Field>
            <Field label="Repulsion geometry">
              <select className="ds-select">
                <option>Euclidean</option>
                <option>Manhattan</option>
                <option>Chebyshev</option>
              </select>
            </Field>
            <Field label="Gravity geometry">
              <select className="ds-select">
                <option>Euclidean</option>
                <option>Manhattan</option>
                <option>Chebyshev</option>
              </select>
            </Field>
            <Field label="Settling speed" value={speed.toFixed(1)}>
              <input
                type="range"
                className="ds-range"
                min=".5"
                max="3"
                step=".1"
                value={speed}
                style={
                  {
                    "--range-progress": ((speed - 0.5) / 2.5) * 100 + "%",
                  } as React.CSSProperties
                }
                onChange={(e) => setSpeed(+e.target.value)}
              />
            </Field>
            <p>
              These are preview values. Open the notebook to adjust the live
              graph.
            </p>
          </div>
        ) : sheet === "File" ? (
          <div className="ds-panel-body">
            <p>
              Use the standalone notebook to import, export, and edit your graph
              JSON. Its existing File actions are preserved.
            </p>
            <div className="file-specimen">
              <FileJson size={26} />
              <div>
                <strong>graph-notebook-dark.html</strong>
                <small>Single file · works offline</small>
              </div>
            </div>
            <a
              className="file-link"
              href="graph-notebook-dark.html"
              target="_blank"
              rel="noreferrer"
            >
              Open notebook <ArrowUpRight size={16} />
            </a>
          </div>
        ) : (
          <div className="help-copy">
            <p>
              <b>Add.</b> Double click empty canvas to create a note.
            </p>
            <p>
              <b>Select.</b> Click a node. Shift-click to select more.
            </p>
            <p>
              <b>Connect.</b> Right-drag a note, or hold until it lifts and then
              drag to a destination.
            </p>
            <p>
              <b>Navigate.</b> Right-drag empty space or Space-drag to pan.
              Scroll to zoom.
            </p>
            <p>
              <b>Undo.</b> Ctrl / ⌘ Z. Escape dismisses overlays.
            </p>
            <p>
              Touch: drag empty space to pan; use two fingers to pan and zoom.
            </p>
          </div>
        )}
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <MotionConfig reducedMotion="user">
    <App />
  </MotionConfig>,
);
