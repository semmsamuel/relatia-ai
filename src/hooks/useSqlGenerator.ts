'use client';

import { useMemo } from 'react';
import { generateDDL, parseDDL } from '@/lib/sql';
import type { SchemaGraph } from '@/types/schema';

/**
 * Generates clean, runnable PostgreSQL DDL from a SchemaGraph
 * using the shared core-engine generator (@/lib/sql).
 */
export function generatePostgresDDL(schema: SchemaGraph): string {
  if (schema.tables.length === 0) {
    return '-- No tables defined yet.\n-- Use the AI Schema Generator or click "Add Table" to begin.';
  }

  return generateDDL(schema, {
    header: true,
    indexForeignKeys: true,
    onDelete: 'CASCADE',
  });
}

/**
 * Parses PostgreSQL DDL into a SchemaGraph using the shared core-engine parser (@/lib/sql).
 */
export function parsePostgresDDL(sql: string): {
  schema: SchemaGraph;
  warnings: string[];
} {
  const result = parseDDL(sql);
  const warnings = [
    ...result.errors.map((e) => `Statement #${e.statement}: ${e.message}`),
    ...result.warnings.map((w) => `Statement #${w.statement}: ${w.message}`),
  ];

  return {
    schema: result.schema,
    warnings,
  };
}

export function useSqlGenerator(schema: SchemaGraph) {
  const sql = useMemo(() => generatePostgresDDL(schema), [schema]);
  return { sql, parsePostgresDDL };
}
