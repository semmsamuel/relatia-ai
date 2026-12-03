/**
 * Conversions between SchemaGraph and React Flow nodes/edges.
 * [SHARED] — src/lib/layout
 *
 * Conventions (override via options if the canvas uses different ids):
 *   - node.type = 'table', node.id = table.id, node.data = { table }
 *   - edge.type = 'relation', edge.id = relation.id, edge.data = { relation }
 *   - edge.source = relation.sourceTableId (FK holder), edge.target = relation.targetTableId (referenced)
 *   - edge.sourceHandle = `${sourceColumnId}-source`, edge.targetHandle = `${targetColumnId}-target`
 */
import type { Edge, Node } from '@xyflow/react';
import type { RelationEdge, SchemaGraph, TableNode } from '@/types/schema';
import { layoutSchemaGraph, type LayoutOptions } from './auto-layout';

export type TableNodeData = { table: TableNode } & Record<string, unknown>;
export type RelationEdgeData = { relation: RelationEdge } & Record<string, unknown>;
export type TableFlowNode = Node<TableNodeData, 'table'>;
export type RelationFlowEdge = Edge<RelationEdgeData, 'relation'>;

export interface SchemaToFlowOptions {
  sourceHandleId?: (columnId: string) => string;
  targetHandleId?: (columnId: string) => string;
}

export const defaultSourceHandleId = (columnId: string): string => `${columnId}-source`;
export const defaultTargetHandleId = (columnId: string): string => `${columnId}-target`;

export function schemaToFlow(
  schema: SchemaGraph,
  options: SchemaToFlowOptions = {},
): { nodes: TableFlowNode[]; edges: RelationFlowEdge[] } {
  const sourceHandle = options.sourceHandleId ?? defaultSourceHandleId;
  const targetHandle = options.targetHandleId ?? defaultTargetHandleId;
  const nodes: TableFlowNode[] = schema.tables.map((table) => ({
    id: table.id,
    type: 'table',
    position: { ...table.position },
    data: { table },
  }));
  const edges: RelationFlowEdge[] = schema.relations.map((relation) => ({
    id: relation.id,
    type: 'relation',
    source: relation.sourceTableId,
    target: relation.targetTableId,
    sourceHandle: sourceHandle(relation.sourceColumnId),
    targetHandle: targetHandle(relation.targetColumnId),
    data: { relation },
  }));
  return { nodes, edges };
}

/** Rebuild a SchemaGraph from flow state; node positions win over the positions stored in node data. */
export function flowToSchema(nodes: TableFlowNode[], edges: RelationFlowEdge[]): SchemaGraph {
  return {
    tables: nodes.map((n) => ({ ...n.data.table, position: { x: n.position.x, y: n.position.y } })),
    relations: edges.flatMap((e) => (e.data?.relation ? [e.data.relation] : [])),
  };
}

/** Copy node positions back into a SchemaGraph (e.g. after drag or auto-layout). */
export function applyNodePositions(schema: SchemaGraph, nodes: Pick<Node, 'id' | 'position'>[]): SchemaGraph {
  const byId = new Map(nodes.map((n) => [n.id, n.position]));
  return {
    ...schema,
    tables: schema.tables.map((t) => {
      const p = byId.get(t.id);
      return p ? { ...t, position: { x: p.x, y: p.y } } : t;
    }),
  };
}

/** Convenience: SchemaGraph -> laid-out React Flow elements in one call. */
export function layoutSchemaToFlow(
  schema: SchemaGraph,
  layout: LayoutOptions = {},
  options: SchemaToFlowOptions = {},
): { nodes: TableFlowNode[]; edges: RelationFlowEdge[] } {
  // Sizes are estimated from column counts, so this works before React Flow has measured the DOM.
  return schemaToFlow(layoutSchemaGraph(schema, layout), options);
}
