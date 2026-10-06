import { CircleHelp, Maximize, Search } from "lucide-react";
import { useEffect, useRef } from "react";
import { useUIRoot } from "../../../primitives/GlassRefraction";
import { GraphController } from "../../../../graph/GraphController";
import { NotebookSheet as Sheet } from "../../../components/graph/Sheet";
import type { GeometryKind, GraphState } from "../../../../graph/types";

export function Physics({ c }: { c: GraphController }) {
  const root = useUIRoot();
  const settings = c.document.settings,
    before = useRef<GraphState | null>(null);
  const commit = () => {
    if (before.current) {
      c.remember(before.current);
      before.current = null;
      c.publish();
    }
  };
  useEffect(
    () => () => {
      if (before.current) c.remember(before.current);
    },
    [c],
  );
  return (
    <Sheet title="View settings" onClose={() => c.show(null)}>
      <div className="native-list view-options">
        <button
          onClick={() => {
            c.show(null);
            c.fit();
          }}
        >
          <Maximize size={20} />
          Fit graph
        </button>
        <button
          onClick={() => {
            c.show(null);
            c.actualSize();
          }}
        >
          <Maximize size={20} />
          Actual size
        </button>
        <label>
          <span>Reduce transparency</span>
          <input
            type="checkbox"
            className="ds-checkbox"
            aria-label="Reduce transparency"
            defaultChecked={
              (root?.() || document.documentElement).dataset.transparency ===
              "reduce"
            }
            onChange={(e) => {
              const value = e.target.checked ? "reduce" : "normal";
              (root?.() || document.documentElement).dataset.transparency =
                value;
              try {
                localStorage.setItem("graph-notes-ui-transparency", value);
              } catch {}
            }}
          />
        </label>
        <button onClick={() => c.show({ kind: "search" })}>
          <Search size={20} />
          Find in graph
        </button>
        <button onClick={() => c.show({ kind: "help" })}>
          <CircleHelp size={20} />
          Help
        </button>
      </div>
      <details className="physics-disclosure">
        <summary>Physics</summary>
        <p className="sheet-intro">
          Connections bring ideas together. Give the layout room to settle.
        </p>
        <div className="native-list settings-list">
          {(["spring", "repulsion", "gravity"] as const).map((key) => (
            <label key={key}>
              <span>
                {key === "spring"
                  ? "Connections"
                  : key === "repulsion"
                    ? "Spacing"
                    : "Gravity"}
              </span>
              <select
                value={settings[key]}
                aria-label={key + " geometry"}
                onChange={(e) =>
                  c.command(() => {
                    settings[key] = e.target.value as GeometryKind;
                  })
                }
              >
                <option value="manhattan">Manhattan</option>
                <option value="euclidean">Euclidean</option>
                <option value="chebyshev">Chebyshev</option>
              </select>
            </label>
          ))}
        </div>
        <div className="native-list slider-list">
          {(
            [
              ["speed", "Settling speed", 0.5, 3],
              ["breathing", "Breathing room", 0.5, 2],
              ["curves", "Connection grouping", 0, 2],
            ] as const
          ).map(([key, label, min, max]) => (
            <label key={key}>
              <span>
                {label}
                <output>{settings[key].toFixed(1)}</output>
              </span>
              <input
                aria-label={label}
                type="range"
                min={min}
                max={max}
                step=".1"
                value={settings[key]}
                style={
                  {
                    "--range-progress":
                      ((settings[key] - min) / (max - min)) * 100 + "%",
                  } as React.CSSProperties
                }
                onPointerDown={() => {
                  before.current = c.snapshot();
                }}
                onPointerUp={commit}
                onPointerCancel={commit}
                onBlur={commit}
                onChange={(e) => {
                  const value = +e.target.value;
                  if (before.current) {
                    settings[key] = value;
                    c.publish();
                  } else
                    c.command(() => {
                      settings[key] = value;
                    });
                }}
              />
            </label>
          ))}
        </div>
        <p className="native-footnote">
          These settings affect the whole graph.
        </p>
      </details>
    </Sheet>
  );
}
