/**
 * Convert the model's intermediate output into a SchemaGraph, merging with the current schema so that
 * existing table/column ids and positions survive iterative edits.
 * [BACKEND] — src/lib/ai
 */
import type { SchemaGraph } from '@/types/schema';
import { layoutSchemaGraph } from '@/lib/layout/auto-layout';
import { normalizeSchemaGraph } from '@/lib/sql/normalize';
import { columnIdFor, tableIdFor } from '@/lib/sql/identifiers';

interface RawRef {
  table?: unknown;
  column?: unknown;
  cardinality?: unknown;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

const lower = (v: unknown): string => (typeof v === 'string' ? v.trim().toLowerCase() : '');

/**
 * Build a SchemaGraph from raw model JSON. Unknown/invalid parts are dropped (see `warnings`).
 * - Tables/columns matched by name (case-insensitive) to `currentSchema` keep their ids & positions.
 * - Existing N:M relations whose endpoints still exist are preserved (the model only expresses FKs).
 * - New tables are auto-laid-out (whole graph when starting from empty, otherwise placed beside existing ones).
 */
export function aiOutputToSchemaGraph(raw: unknown, currentSchema: SchemaGraph): { schema: SchemaGraph; warnings: string[] } {
  const rawTables = isRecord(raw) && Array.isArray(raw.tables) ? raw.tables.filter(isRecord) : [];
  const mergeWarnings: string[] = [];

  // Guard against an iterative response that accidentally drops all tables.
  if (rawTables.length === 0 && currentSchema.tables.length > 0) {
    return {
      schema: currentSchema,
      warnings: ['Model returned no tables; preserved current schema'],
    };
  }

  const existingTables = new Map(currentSchema.tables.map((t) => [t.name.toLowerCase(), t]));

  const draftTables: Record<string, unknown>[] = [];
  const draftRelations: Record<string, unknown>[] = [];
  const isNewTable = new Set<string>();
  const includedExistingLower = new Set<string>();

  for (const rt of rawTables) {
    const name = typeof rt.name === 'string' ? rt.name.trim() : '';
    if (!name) continue;
    const existing = existingTables.get(name.toLowerCase());
    if (existing) includedExistingLower.add(name.toLowerCase());
    const tableId = existing?.id ?? tableIdFor(name);
    if (!existing) isNewTable.add(tableId);
    const existingCols = new Map((existing?.columns ?? []).map((c) => [c.name.toLowerCase(), c]));
    let rawCols = Array.isArray(rt.columns) ? rt.columns.filter(isRecord) : [];

    // Guard against partial/glitchy response wiping columns of an existing table
    if (rawCols.length === 0 && existing && existing.columns.length > 0) {
      mergeWarnings.push(`Table "${name}" returned with no columns; preserved existing columns`);
      rawCols = existing.columns.map((c) => ({
        name: c.name,
        type: c.type,
        isPrimary: c.isPrimary,
        isNullable: c.isNullable,
        isUnique: c.isUnique,
        defaultValue: c.defaultValue ?? null,
      }));
    }

    draftTables.push({
      id: tableId,
      name,
      position: existing?.position,
      columns: rawCols.map((rc) => {
        const colName = typeof rc.name === 'string' ? rc.name.trim() : '';
        const prev = existingCols.get(colName.toLowerCase());
        const ref = isRecord(rc.references) ? (rc.references as RawRef) : undefined;
        if (ref && lower(ref.table)) {
          const isOneToOne =
            ref.cardinality === '1:1' || (ref.cardinality !== '1:N' && rc.isUnique === true);
          draftRelations.push({
            sourceTableId: tableId,
            sourceColumnId: `name:${colName}`,
            targetTableId: `name:${lower(ref.table)}`,
            targetColumnId: lower(ref.column) ? `name:${lower(ref.column)}` : '',
            cardinality: isOneToOne ? '1:1' : '1:N',
          });
        }
        return {
          id: prev?.id ?? (colName ? columnIdFor(name, colName) : undefined),
          name: colName,
          type: rc.type,
          isPrimary: rc.isPrimary,
          isNullable: rc.isNullable,
          isUnique: rc.isUnique,
          defaultValue: rc.defaultValue,
        };
      }),
    });
  }

  // If the model emitted only new/modified tables and omitted an existing table that is referenced
  // by a FK in the response, restore that referenced table from currentSchema instead of dropping the FK.
  for (const r of draftRelations) {
    const tgtName = String(r.targetTableId).replace(/^name:/, '');
    if (includedExistingLower.has(tgtName)) continue;
    const omitted = existingTables.get(tgtName);
    if (omitted) {
      includedExistingLower.add(tgtName);
      draftTables.push({
        id: omitted.id,
        name: omitted.name,
        position: omitted.position,
        columns: omitted.columns.map((c) => ({ ...c })),
      });
      mergeWarnings.push(`Preserved referenced existing table "${omitted.name}" omitted by model`);
    }
  }

  // Resolve `name:` references against the draft (normalizer understands table-name lookups;
  // column refs are rewritten to the draft's column ids here).
  const draftByName = new Map(
    draftTables.map((t) => [String(t.name).toLowerCase(), t] as const),
  );
  const draftById = new Map(draftTables.map((t) => [String(t.id), t] as const));
  const colIdByName = (table: Record<string, unknown> | undefined, colName: string): string | undefined => {
    const cols = table && Array.isArray(table.columns) ? table.columns.filter(isRecord) : [];
    if (colName) {
      const col = cols.find((c) => lower(c.name) === colName.toLowerCase());
      if (col && typeof col.id === 'string') return col.id;
    }
    // Fallback to single primary key when references.column is omitted/ambiguous
    const pks = cols.filter((c) => c.isPrimary === true);
    if (pks.length === 1 && typeof pks[0]!.id === 'string') return pks[0]!.id;
    return undefined;
  };
  const resolvedRelations = draftRelations.flatMap((r) => {
    const src = draftById.get(String(r.sourceTableId));
    const tgt = draftByName.get(String(r.targetTableId).replace(/^name:/, ''));
    if (!src || !tgt) return [];
    const sourceColumnId = colIdByName(src, String(r.sourceColumnId).replace(/^name:/, ''));
    const targetColumnId = colIdByName(tgt, String(r.targetColumnId).replace(/^name:/, ''));
    if (!sourceColumnId || !targetColumnId) return [];
    return [{ sourceTableId: src.id, sourceColumnId, targetTableId: tgt.id, targetColumnId, cardinality: r.cardinality }];
  });

  // Reuse ids of existing FK relations with identical endpoints; keep surviving N:M relations.
  const relKey = (r: { sourceColumnId: unknown; targetColumnId: unknown }) => `${String(r.sourceColumnId)}->${String(r.targetColumnId)}`;
  const existingRelByKey = new Map(currentSchema.relations.map((r) => [relKey(r), r]));
  const relations: unknown[] = resolvedRelations.map((r) => ({ ...r, id: existingRelByKey.get(relKey(r))?.id }));
  for (const r of currentSchema.relations) {
    if (r.cardinality !== 'N:M') continue;
    const src = draftById.get(r.sourceTableId);
    const tgt = draftById.get(r.targetTableId);
    const hasCol = (t: Record<string, unknown> | undefined, id: string) =>
      !!t && Array.isArray(t.columns) && t.columns.some((c) => isRecord(c) && c.id === id);
    if (hasCol(src, r.sourceColumnId) && hasCol(tgt, r.targetColumnId)) relations.push(r);
  }

  const { schema, warnings } = normalizeSchemaGraph({ tables: draftTables, relations });
  const allWarnings = [...mergeWarnings, ...warnings];

  // Positioning
  if (currentSchema.tables.length === 0 || schema.tables.every((t) => isNewTable.has(t.id))) {
    return { schema: layoutSchemaGraph(schema), warnings: allWarnings };
  }
  const newIds = new Set(schema.tables.filter((t) => isNewTable.has(t.id)).map((t) => t.id));
  if (newIds.size === 0) return { schema, warnings: allWarnings };

  const laid = layoutSchemaGraph(schema);
  const laidById = new Map(laid.tables.map((t) => [t.id, t.position]));
  const kept = schema.tables.filter((t) => !newIds.has(t.id));
  const maxX = Math.max(...kept.map((t) => t.position.x));
  const minY = Math.min(...kept.map((t) => t.position.y));
  const newLaid = laid.tables.filter((t) => newIds.has(t.id));
  const minNewX = Math.min(...newLaid.map((t) => t.position.x));
  const minNewY = Math.min(...newLaid.map((t) => t.position.y));
  return {
    schema: {
      ...schema,
      tables: schema.tables.map((t) => {
        if (!newIds.has(t.id)) return t;
        const p = laidById.get(t.id) ?? { x: 0, y: 0 };
        return { ...t, position: { x: maxX + 400 + (p.x - minNewX), y: minY + (p.y - minNewY) } };
      }),
    },
    warnings: allWarnings,
  };
}
