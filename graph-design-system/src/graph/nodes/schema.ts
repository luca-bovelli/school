import { Graph } from "./Graph";
import { GraphNode } from "./GraphNode";
import { GraphGroup } from "./GraphGroup";
import { GraphEdge } from "./GraphEdge";
export { Graph, GraphNode, GraphGroup, GraphEdge };
/** Register saved graph elements alongside the host's text extensions. No UI dependency. */
export const graphExtensions = [Graph, GraphNode, GraphGroup, GraphEdge];
