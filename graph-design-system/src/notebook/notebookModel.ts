import { Model as CoreModel, Geometry as G } from "./graph-core.js";
import type { GraphDocument } from "./types";

/** Notebook membership permits moves; edges made internal by a move are removed atomically. */
function reparentError(d: GraphDocument, ids: string[], parent: string | null) {
  if (parent !== null && d.objects[parent]?.type !== "group")
    return "Choose a group.";
  for (const id of ids) {
    if (!d.objects[id]) return "This object no longer exists.";
    if (parent !== null && CoreModel.ancestor(d, id, parent))
      return "A group cannot move into itself.";
  }
  return null;
}
function reparent(d: GraphDocument, ids: string[], parent: string | null) {
  const error = reparentError(d, ids, parent);
  if (error) throw new Error(error);
  const origin =
    parent === null ? ([0, 0] as [number, number]) : CoreModel.world(d, parent);
  const positions = ids.map((id) => CoreModel.world(d, id));
  ids.forEach((id, i) => {
    d.objects[id].parent = parent;
    d.layout.positions[id] = G.sub(positions[i], origin);
  });
  for (const [id, edge] of Object.entries(d.edges))
    if (!CoreModel.canConnect(d, edge.source, edge.target)) delete d.edges[id];
}
function ungroup(d: GraphDocument, id: string) {
  const group = d.objects[id];
  if (group?.type !== "group") return [];
  const members = CoreModel.children(d, id);
  for (const [key, edge] of Object.entries(d.edges))
    if (edge.source === id || edge.target === id) delete d.edges[key];
  reparent(d, members, group.parent);
  delete d.objects[id];
  delete d.layout.positions[id];
  return members;
}
export const NotebookModel = {
  ...CoreModel,
  reparentError,
  reparent,
  ungroup,
  group: (d: GraphDocument, ids: string[], label = "") =>
    CoreModel.group(d, ids, label),
};
