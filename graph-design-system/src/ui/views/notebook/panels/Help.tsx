import { useState } from "react";
import { GraphController } from "../../../../graph/GraphController";
import { NotebookSheet as Sheet } from "../../../components/graph/Sheet";
import { Shortcut } from "../../../components/graph/Shortcut";

const shortcuts = [
  ["New note", "N"],
  ["Edit selected note", "Enter"],
  ["Rename / label", "F2"],
  ["Connect selected notes", "Ctrl / ⌘ Enter"],
  ["Find", "Ctrl / ⌘ F"],
  ["Quick actions", "Ctrl / ⌘ K"],
  ["Undo", "Ctrl / ⌘ Z"],
  ["Redo", "Shift Ctrl / ⌘ Z"],
  ["Group", "Ctrl / ⌘ G"],
  ["Ungroup", "Shift Ctrl / ⌘ G"],
  ["Duplicate", "Ctrl / ⌘ D"],
  ["Copy / paste", "Ctrl / ⌘ C / V"],
  ["Delete selection", "Delete"],
  ["Reverse connections", "R"],
  ["Context menu", "Shift F10 / Menu key"],
  ["Move selection", "Arrow keys"],
  ["Move further", "Shift + arrows"],
  ["Fit graph", "Ctrl / ⌘ 0"],
  ["Actual size", "Ctrl / ⌘ 1"],
  ["Cancel / deselect", "Escape"],
];
export function Help({ c }: { c: GraphController }) {
  const [section, setSection] = useState(() =>
    matchMedia("(pointer:coarse)").matches ? "Touch" : "Mouse",
  );
  return (
    <Sheet title="Help" onClose={() => c.show(null)}>
      <div className="native-tabs" role="group" aria-label="Help section">
        {["Touch", "Mouse", "Keyboard"].map((t) => (
          <button
            className={t === "Keyboard" ? "shortcut-hint" : undefined}
            aria-pressed={section === t}
            key={t}
            onClick={() => setSection(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {section === "Touch" ? (
        <div className="help-list">
          <div>
            <b>Tap to select.</b>
            <p>
              Tap empty space to clear the selection. Double tap a note to edit
              it, or empty space to add one.
            </p>
          </div>
          <div>
            <b>Drag to move. Pinch to explore.</b>
            <p>
              Drag a note or group to move it. Drag empty space to pan. Use two
              fingers to pan and zoom together.
            </p>
          </div>
          <div>
            <b>Draw a connection.</b>
            <p>
              Hold a note until it lifts, then drag to another note or group.
              Release in empty space to create a connected note.
            </p>
          </div>
          <div>
            <b>Hold for more.</b>
            <p>
              Hold and release a note for its menu. Hold empty space, then drag
              to select an area.
            </p>
          </div>
          <div>
            <b>Select together.</b>
            <p>
              Touch one item and tap another with a second finger. The selection
              stays when you let go.
            </p>
          </div>
          <div>
            <b>Undo with three fingers.</b>
            <p>Swipe left with three fingers to undo. Swipe right to redo.</p>
          </div>
          <div>
            <b>Drop into a group.</b>
            <p>
              Keep a note touching a group for half a second to join. Drag it
              outside for half a second to leave. During this preview you can
              move back into its smaller return hull.
            </p>
          </div>
        </div>
      ) : section === "Mouse" ? (
        <div className="help-list">
          <div>
            <b>Click, double click, right click.</b>
            <p>
              Select, edit, and open a context menu. Shift-click or Control /
              Command-click adds to the selection.
            </p>
          </div>
          <div>
            <b>Drag a box to select.</b>
            <p>
              Drag empty space with the left mouse button. Shift adds items to
              your current selection.
            </p>
          </div>
          <div>
            <b>Pan and zoom.</b>
            <p>
              Middle-drag, right-drag empty space, or hold Space and drag.
              Scroll to zoom. Shift-scroll pans.
            </p>
          </div>
          <div>
            <b>Connect and duplicate.</b>
            <p>
              Right-drag from a note to connect it. Control / Command-drag also
              connects. Alt / Option-drag duplicates the selection.
            </p>
          </div>
        </div>
      ) : (
        <div className="shortcut-list">
          {shortcuts.map(([label, key]) => (
            <div key={label}>
              <span>{label}</span>
              <Shortcut text={key} />
            </div>
          ))}
        </div>
      )}
      <p className="native-footnote shortcut-hint">
        Quick actions are available with Control / Command K.
      </p>
    </Sheet>
  );
}
