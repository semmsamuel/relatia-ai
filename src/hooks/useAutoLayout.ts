'use client';

import { useCallback } from 'react';
import {
  layoutSchemaGraph,
  type LayoutDirection,
  type LayoutOptions,
} from '@/lib/layout';
import type { SchemaGraph } from '@/types/schema';

export type { LayoutDirection, LayoutOptions };

export function computeAutoLayout(
  schema: SchemaGraph,
  direction: LayoutDirection = 'LR'
): SchemaGraph {
  if (schema.tables.length === 0) return schema;
  return layoutSchemaGraph(schema, {
    direction,
    nodeSep: 64,
    rankSep: 120,
    margin: 40,
  });
}

export function useAutoLayout() {
  const applyLayout = useCallback(
    (schema: SchemaGraph, direction: LayoutDirection = 'LR'): SchemaGraph => {
      return computeAutoLayout(schema, direction);
    },
    []
  );

  return { applyLayout };
}
