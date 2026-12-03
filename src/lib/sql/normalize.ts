/**
 * Defensive normalizer for untrusted SchemaGraph-like input (AI output, imported JSON).
 * Guarantees: unique ids, every relation references existing tables/columns, valid cardinality,
 * boolean flags present, PK columns non-nullable, safe DEFAULT expressions, finite positions.
 * [SHARED] — src/lib/sql
 */
import type { Cardinality, ColumnDef, RelationEdge, SchemaGraph, TableNode } from '@/types/schema';
import { formatDefault } from './ddl-generator';
import { columnIdFor, tableIdFor, uniqueId } from './identifiers';

const CARDINALITIES: readonly Cardinality[] = ['1:1', '1:N', 'N:M'];
const MAX_NAME = 63;
const MAX_TYPE = 64;
/** PostgreSQL type text: letters, digits, spaces, (), [], commas, underscores, dots, quotes. */
const TYPE_PATTERN = /^[A-Za-z_"][A-Za-z0-9_ ,.()[\]"]*$/;
const UNSAFE_TYPE = /;|--|\/\*/;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined;
}

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function cleanName(v: unknown): string | undefined {
  const s = str(v);
  if (!s) return undefined;
  // strip control chars; PostgreSQL identifiers max 63 bytes
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u001f"]/g, '').slice(0, MAX_NAME) || undefined;
}

function cleanType(v: unknown): string {
  const s = str(v)?.replace(/\s+/g, ' ');
  if (!s || s.length > MAX_TYPE || UNSAFE_TYPE.test(s) || !TYPE_PATTERN.test(s)) return 'text';
  return s;
}

export interface NormalizeResult {
  schema: SchemaGraph;
  warnings: string[];
}

/** Normalize arbitrary input into a valid SchemaGraph. Never throws. */
export function normalizeSchemaGraph(input: unknown): NormalizeResult {
  const warnings: string[] = [];
  const root = isRecord(input) ? input : {};
  const rawTables = Array.isArray(root.tables) ? root.tables : [];
  const rawRelations = Array.isArray(root.relations) ? root.relations : [];

  const tableIds = new Set<string>();
  const columnIds = new Set<string>();
  const tableNames = new Set<string>();
  /** original id -> normalized table, also original table name -> table */
  const tableLookup = new Map<string, TableNode>();
  /** `${tableId}::${originalColumnIdOrName}` -> normalized column */
  const columnLookup = new Map<string, ColumnDef>();

  const tables: TableNode[] = [];
  rawTables.forEach((raw, ti) => {
    if (!isRecord(raw)) return;
    const name = cleanName(raw.name);
    if (!name) {
      warnings.push(`Table #${ti + 1} has no name; skipped`);
      return;
    }
    if (tableNames.has(name.toLowerCase())) {
      warnings.push(`Duplicate table "${name}" skipped`);
      return;
    }
    tableNames.add(name.toLowerCase());
    const originalId = str(raw.id);
    const id = uniqueId(originalId && !tableIds.has(originalId) ? originalId : tableIdFor(name), tableIds);
    const pos = isRecord(raw.position) ? raw.position : {};
    const table: TableNode = {
      id,
      name,
      position: { x: num(pos.x, (ti % 4) * 320), y: num(pos.y, Math.floor(ti / 4) * 360) },
      columns: [],
    };

    const colNames = new Set<string>();
    const rawCols = Array.isArray(raw.columns) ? raw.columns : [];
    rawCols.forEach((rc) => {
      if (!isRecord(rc)) return;
      const colName = cleanName(rc.name);
      if (!colName || colNames.has(colName.toLowerCase())) return;
      colNames.add(colName.toLowerCase());
      const originalColId = str(rc.id);
      const isPrimary = rc.isPrimary === true;
      const col: ColumnDef = {
        id: uniqueId(
          originalColId && !columnIds.has(originalColId) ? originalColId : columnIdFor(name, colName),
          columnIds,
        ),
        name: colName,
        type: cleanType(rc.type),
        isPrimary,
        isNullable: isPrimary ? false : rc.isNullable !== false,
        isUnique: rc.isUnique === true,
        defaultValue: formatDefault(typeof rc.defaultValue === 'string' ? rc.defaultValue : null),
      };
      table.columns.push(col);
      if (originalColId) columnLookup.set(`${id}::${originalColId}`, col);
      columnLookup.set(`${id}::name:${colName.toLowerCase()}`, col);
    });

    tables.push(table);
    if (originalId) tableLookup.set(originalId, table);
    tableLookup.set(`name:${name.toLowerCase()}`, table);
  });

  const findTable = (ref: unknown): TableNode | undefined => {
    const s = str(ref);
    if (!s) return undefined;
    return tableLookup.get(s) ?? tableLookup.get(`name:${s.toLowerCase()}`) ?? tables.find((t) => t.id === s);
  };
  const findColumn = (table: TableNode, ref: unknown): ColumnDef | undefined => {
    const s = str(ref);
    if (!s) return undefined;
    return (
      columnLookup.get(`${table.id}::${s}`) ??
      columnLookup.get(`${table.id}::name:${s.toLowerCase()}`) ??
      table.columns.find((c) => c.id === s)
    );
  };

  const relIds = new Set<string>();
  const seenPairs = new Set<string>();
  const relations: RelationEdge[] = [];
  rawRelations.forEach((rr, ri) => {
    if (!isRecord(rr)) return;
    const source = findTable(rr.sourceTableId);
    const target = findTable(rr.targetTableId);
    if (!source || !target) {
      warnings.push(`Relation #${ri + 1} references a missing table; skipped`);
      return;
    }
    const sourceColumn = findColumn(source, rr.sourceColumnId);
    const targetColumn =
      findColumn(target, rr.targetColumnId) ??
      (target.columns.filter((c) => c.isPrimary).length === 1 ? target.columns.find((c) => c.isPrimary) : undefined);
    if (!sourceColumn || !targetColumn) {
      warnings.push(`Relation #${ri + 1} references a missing column; skipped`);
      return;
    }
    const pair = `${source.id}.${sourceColumn.id}->${target.id}.${targetColumn.id}`;
    if (seenPairs.has(pair)) return;
    seenPairs.add(pair);
    const cardinality = CARDINALITIES.includes(rr.cardinality as Cardinality) ? (rr.cardinality as Cardinality) : '1:N';
    const originalId = str(rr.id);
    relations.push({
      id: uniqueId(originalId && !relIds.has(originalId) ? originalId : `rel_${relIds.size + 1}`, relIds),
      sourceTableId: source.id,
      sourceColumnId: sourceColumn.id,
      targetTableId: target.id,
      targetColumnId: targetColumn.id,
      cardinality,
    });
  });

  // Derive FK flags on columns from relations (N:M edges are logical, not column-level FKs).
  for (const t of tables) for (const c of t.columns) {
    delete c.isForeignKey;
    delete c.references;
  }
  for (const r of relations) {
    if (r.cardinality === 'N:M') continue;
    const col = tables.find((t) => t.id === r.sourceTableId)?.columns.find((c) => c.id === r.sourceColumnId);
    if (col) {
      col.isForeignKey = true;
      col.references = { tableId: r.targetTableId, columnId: r.targetColumnId };
    }
  }

  return { schema: { tables, relations }, warnings };
}
