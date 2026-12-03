import { describe, expect, it } from 'vitest';
import {
  estimateTableSize,
  flowToSchema,
  getLayoutedElements,
  layoutSchemaGraph,
  schemaToFlow,
  TABLE_HEADER_HEIGHT,
  TABLE_NODE_WIDTH,
  TABLE_PADDING_BOTTOM,
  TABLE_ROW_HEIGHT,
} from '@/lib/layout';
import type { SchemaGraph } from '@/types/schema';

const sampleSchema: SchemaGraph = {
  tables: [
    {
      id: 'tbl_users',
      name: 'users',
      position: { x: 0, y: 0 },
      columns: [
        { id: 'col_1', name: 'id', type: 'uuid', isPrimary: true, isNullable: false, isUnique: true },
        { id: 'col_2', name: 'email', type: 'varchar(255)', isPrimary: false, isNullable: false, isUnique: true },
      ],
    },
    {
      id: 'tbl_orders',
      name: 'orders',
      position: { x: 0, y: 0 },
      columns: [
        { id: 'col_3', name: 'id', type: 'uuid', isPrimary: true, isNullable: false, isUnique: true },
        { id: 'col_4', name: 'user_id', type: 'uuid', isPrimary: false, isNullable: false, isUnique: false },
      ],
    },
    {
      id: 'tbl_items',
      name: 'order_items',
      position: { x: 0, y: 0 },
      columns: [
        { id: 'col_5', name: 'id', type: 'uuid', isPrimary: true, isNullable: false, isUnique: true },
        { id: 'col_6', name: 'order_id', type: 'uuid', isPrimary: false, isNullable: false, isUnique: false },
      ],
    },
  ],
  relations: [
    {
      id: 'rel_1',
      sourceTableId: 'tbl_orders',
      sourceColumnId: 'col_4',
      targetTableId: 'tbl_users',
      targetColumnId: 'col_1',
      cardinality: '1:N',
    },
    {
      id: 'rel_2',
      sourceTableId: 'tbl_items',
      sourceColumnId: 'col_6',
      targetTableId: 'tbl_orders',
      targetColumnId: 'col_3',
      cardinality: '1:N',
    },
  ],
};

describe('Auto-Layout Engine (dagre)', () => {
  it('estimates table dimensions deterministically from column count', () => {
    expect(estimateTableSize(0)).toEqual({
      width: TABLE_NODE_WIDTH,
      height: TABLE_HEADER_HEIGHT + TABLE_ROW_HEIGHT + TABLE_PADDING_BOTTOM,
    });
    expect(estimateTableSize(4)).toEqual({
      width: TABLE_NODE_WIDTH,
      height: TABLE_HEADER_HEIGHT + 4 * TABLE_ROW_HEIGHT + TABLE_PADDING_BOTTOM,
    });
  });

  it('lays out SchemaGraph nodes without overlap and does not mutate input', () => {
    const originalPositions = sampleSchema.tables.map((t) => ({ ...t.position }));
    const laidOut = layoutSchemaGraph(sampleSchema, { direction: 'LR' });

    // Input remains unmutated
    expect(sampleSchema.tables.map((t) => t.position)).toEqual(originalPositions);

    // Every table gets finite, non-overlapping coordinates
    const users = laidOut.tables.find((t) => t.id === 'tbl_users')!;
    const orders = laidOut.tables.find((t) => t.id === 'tbl_orders')!;
    const items = laidOut.tables.find((t) => t.id === 'tbl_items')!;

    expect(Number.isFinite(users.position.x)).toBe(true);
    expect(Number.isFinite(orders.position.x)).toBe(true);
    expect(Number.isFinite(items.position.x)).toBe(true);

    // Parent (users) ranks to the left of child (orders), which ranks left of order_items in LR mode
    expect(users.position.x).toBeLessThan(orders.position.x);
    expect(orders.position.x).toBeLessThan(items.position.x);
  });

  it('supports TB direction and handles self-referential & dangling edges safely', () => {
    const { nodes, edges } = schemaToFlow(sampleSchema);
    const extraEdges = [
      ...edges,
      { id: 'self', source: 'tbl_users', target: 'tbl_users' },
      { id: 'dangling', source: 'missing_1', target: 'missing_2' },
    ];

    const result = getLayoutedElements(nodes, extraEdges, { direction: 'TB' });
    expect(result.nodes).toHaveLength(3);

    const users = result.nodes.find((n) => n.id === 'tbl_users')!;
    const orders = result.nodes.find((n) => n.id === 'tbl_orders')!;
    expect(users.position.y).toBeLessThan(orders.position.y);
  });

  it('converts SchemaGraph <-> React Flow nodes/edges cleanly', () => {
    const { nodes, edges } = schemaToFlow(sampleSchema);
    expect(nodes).toHaveLength(3);
    expect(edges).toHaveLength(2);
    expect(nodes[0].type).toBe('table');
    expect(edges[0].type).toBe('relation');

    const roundTripped = flowToSchema(nodes, edges);
    expect(roundTripped.tables).toHaveLength(3);
    expect(roundTripped.relations).toHaveLength(2);
  });
});
