import type { GraphState } from "../types";
/** Preserve simulation coordinates unless a transaction explicitly changed that axis or parent. */
export function preserveLiveLayout(
  next: GraphState,
  before: GraphState,
  live: GraphState,
) {
  for (const [id, object] of Object.entries(next.objects)) {
    if (
      live.objects[id]?.parent !== object.parent ||
      before.objects[id]?.parent !== object.parent
    )
      continue;
    for (const axis of [0, 1])
      if (before.layout.positions[id][axis] === next.layout.positions[id][axis])
        next.layout.positions[id][axis] = live.layout.positions[id][axis];
  }
  return next;
}
