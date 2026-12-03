/**
 * Dagre-based auto-layout for React Flow (@xyflow/react) and SchemaGraph.
 * Pure functions, no React dependency at runtime (only type imports), safe for client & server.
 * [SHARED] — src/lib/layout
 */
import dagre from 'dagre';
import type { Edge, Node } from '@xyflow/react';
import type { SchemaGraph, TableNode } from '@/types/schema';

export type LayoutDirection = 'TB' | 'BT' | 'LR' | 'RL';

export interface LayoutOptions {
  /** Rank direction. Default: 'LR' (reads best for ERDs). */
  direction?: LayoutDirection;
  /** Horizontal gap between nodes in the same rank. Default: 80. */
  nodeSep?: number;
  /** Gap between ranks. Default: 140. */
  rankSep?: number;
  /** Graph margin. Default: 40. */
  margin?: number;
  /** Fallback node width when not measured. Default: TABLE_NODE_WIDTH. */
  defaultWidth?: number;
  /** Fallback node height when not measured. Default: TABLE_HEADER_HEIGHT + 3 rows. */
  defaultHeight?: number;
}

/** Visual metrics of a TableNode; keep in sync with the canvas component for best results. */
export const TABLE_NODE_WIDTH = 260;
export const TABLE_HEADER_HEIGHT = 44;
export const TABLE_ROW_HEIGHT = 30;
export const TABLE_PADDING_BOTTOM = 8;

/** Estimate rendered size of a table node from its column count. */
export function estimateTableSize(columnCount: number): { width: number; height: number } {
  return {
    width: TABLE_NODE_WIDTH,
    height: TABLE_HEADER_HEIGHT + Math.max(1, columnCount) * TABLE_ROW_HEIGHT + TABLE_PADDING_BOTTOM,
  };
}

interface LayoutItem {
  id: string;
  width: number;
  height: number;
}

/** Core dagre run. Returns top-left positions keyed by node id. */
function runDagre(
  items: LayoutItem[],
  links: { source: string; target: string }[],
  options: LayoutOptions,
): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  if (items.length === 0) return out;

  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({
    rankdir: options.direction ?? 'LR',
    nodesep: options.nodeSep ?? 80,
    ranksep: options.rankSep ?? 140,
    marginx: options.margin ?? 40,
    marginy: options.margin ?? 40,
  });
  g.setDefaultEdgeLabel(() => ({}));

  const ids = new Set(items.map((i) => i.id));
  for (const item of items) g.setNode(item.id, { width: item.width, height: item.height });
  links.forEach((l, i) => {
    // self-references and dangling edges don't contribute to ranking
    if (l.source !== l.target && ids.has(l.source) && ids.has(l.target)) g.setEdge(l.source, l.target, {}, `e${i}`);
  });

  dagre.layout(g);

  items.forEach((item, i) => {
    const n = g.node(item.id) as { x: number; y: number } | undefined;
    const x = n && Number.isFinite(n.x) ? Math.round(n.x - item.width / 2) : (i % 4) * 320;
    const y = n && Number.isFinite(n.y) ? Math.round(n.y - item.height / 2) : Math.floor(i / 4) * 360;
    out.set(item.id, { x, y });
  });
  return out;
}

/**
 * Layout React Flow nodes with dagre. Uses measured sizes when available (React Flow v12 `node.measured`),
 * otherwise `node.width/height`, otherwise the defaults. Returns new node objects; inputs are not mutated.
 */
export function getLayoutedElements<N extends Node = Node, E extends Edge = Edge>(
  nodes: N[],
  edges: E[],
  options: LayoutOptions = {},
): { nodes: N[]; edges: E[] } {
  const defaultWidth = options.defaultWidth ?? TABLE_NODE_WIDTH;
  const defaultHeight = options.defaultHeight ?? estimateTableSize(3).height;
  const items: LayoutItem[] = nodes.map((n) => ({
    id: n.id,
    width: n.measured?.width ?? n.width ?? defaultWidth,
    height: n.measured?.height ?? n.height ?? defaultHeight,
  }));
  // ERD edges point FK-holder -> referenced table; reverse so referenced (parent) tables rank first.
  const positions = runDagre(
    items,
    edges.map((e) => ({ source: e.target, target: e.source })),
    options,
  );
  return {
    nodes: nodes.map((n) => {
      const p = positions.get(n.id);
      return p ? { ...n, position: p } : n;
    }),
    edges,
  };
}

/** Layout a SchemaGraph directly (size estimated from column count). Returns a new graph. */
export function layoutSchemaGraph(schema: SchemaGraph, options: LayoutOptions = {}): SchemaGraph {
  const items: LayoutItem[] = schema.tables.map((t) => ({ id: t.id, ...estimateTableSize(t.columns.length) }));
  const positions = runDagre(
    items,
    schema.relations.map((r) => ({ source: r.targetTableId, target: r.sourceTableId })),
    options,
  );
  return {
    ...schema,
    tables: schema.tables.map((t): TableNode => {
      const p = positions.get(t.id);
      return p ? { ...t, position: p } : t;
    }),
  };
}
