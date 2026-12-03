/**
 * PostgreSQL DDL generator: SchemaGraph -> SQL.
 * [SHARED] — src/lib/sql
 *
 * Output layout:
 *   1. CREATE TABLE statements (columns, PRIMARY KEY, UNIQUE, NOT NULL, DEFAULT)
 *   2. Junction tables for N:M relations
 *   3. ALTER TABLE ... ADD CONSTRAINT ... FOREIGN KEY (emitted last so table order / cycles never matter)
 *   4. CREATE INDEX on foreign-key columns
 */
import type { ColumnDef, RelationEdge, SchemaGraph, TableNode } from '@/types/schema';
import { constraintName, quoteIdent } from './identifiers';

export interface GenerateDDLOptions {
  /** Prefix statements with `IF NOT EXISTS` where supported. Default: false. */
  ifNotExists?: boolean;
  /** Emit `CREATE INDEX` for foreign-key columns. Default: true. */
  indexForeignKeys?: boolean;
  /** Emit a header comment. Default: true. */
  header?: boolean;
  /** `ON DELETE` action for generated foreign keys. Default: none (PostgreSQL's NO ACTION). */
  onDelete?: 'CASCADE' | 'SET NULL' | 'RESTRICT' | 'NO ACTION';
}

interface ResolvedRelation {
  relation: RelationEdge;
  source: TableNode;
  sourceColumn: ColumnDef;
  target: TableNode;
  targetColumn: ColumnDef;
}

/** Characters that would let a DEFAULT expression break out of its statement. */
const UNSAFE_DEFAULT = /;|--|\/\*/;

export function formatDefault(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  if (trimmed.length === 0 || UNSAFE_DEFAULT.test(trimmed)) return null;
  return trimmed;
}

/**
 * Type to use for a column that references `type` (serial -> integer, identity clause stripped).
 */
export function referencingColumnType(type: string): string {
  const base = type.replace(/\s+generated\s+.*$/i, '').trim().toLowerCase();
  switch (base) {
    case 'smallserial':
    case 'serial2':
      return 'smallint';
    case 'serial':
    case 'serial4':
      return 'integer';
    case 'bigserial':
    case 'serial8':
      return 'bigint';
    default:
      return type.replace(/\s+generated\s+.*$/i, '').trim() || 'text';
  }
}

function columnLine(column: ColumnDef, inlinePrimary: boolean): string {
  const parts: string[] = [quoteIdent(column.name), column.type.trim() || 'text'];
  if (inlinePrimary) {
    parts.push('PRIMARY KEY');
  } else {
    if (!column.isNullable) parts.push('NOT NULL');
    if (column.isUnique && !column.isPrimary) parts.push('UNIQUE');
  }
  const def = formatDefault(column.defaultValue);
  if (def !== null) parts.push(`DEFAULT ${def}`);
  return parts.join(' ');
}

function createTable(table: TableNode, opts: GenerateDDLOptions): string {
  const pkColumns = table.columns.filter((c) => c.isPrimary);
  const inlinePk = pkColumns.length === 1;
  const lines = table.columns.map((c) => columnLine(c, inlinePk && c.isPrimary));
  if (pkColumns.length > 1) {
    lines.push(
      `CONSTRAINT ${quoteIdent(constraintName(table.name, 'pkey'))} PRIMARY KEY (${pkColumns
        .map((c) => quoteIdent(c.name))
        .join(', ')})`,
    );
  }
  const ine = opts.ifNotExists ? 'IF NOT EXISTS ' : '';
  const body = lines.length > 0 ? `\n  ${lines.join(',\n  ')}\n` : '';
  return `CREATE TABLE ${ine}${quoteIdent(table.name)} (${body});`;
}

function resolveRelations(schema: SchemaGraph): ResolvedRelation[] {
  const tables = new Map(schema.tables.map((t) => [t.id, t]));
  const out: ResolvedRelation[] = [];
  for (const relation of schema.relations) {
    const source = tables.get(relation.sourceTableId);
    const target = tables.get(relation.targetTableId);
    const sourceColumn = source?.columns.find((c) => c.id === relation.sourceColumnId);
    const targetColumn = target?.columns.find((c) => c.id === relation.targetColumnId);
    if (source && target && sourceColumn && targetColumn) {
      out.push({ relation, source, sourceColumn, target, targetColumn });
    }
  }
  return out;
}

function uniquePgName(base: string, taken: Set<string>): string {
  const trimmed = base.slice(0, 63);
  if (!taken.has(trimmed.toLowerCase())) {
    taken.add(trimmed.toLowerCase());
    return trimmed;
  }
  let n = 2;
  for (;;) {
    const suffix = `_${n++}`;
    const candidate = `${trimmed.slice(0, 63 - suffix.length)}${suffix}`;
    if (!taken.has(candidate.toLowerCase())) {
      taken.add(candidate.toLowerCase());
      return candidate;
    }
  }
}

function junctionTable(
  r: ResolvedRelation,
  takenNames: Set<string>,
  takenIndexes: Set<string>,
  opts: GenerateDDLOptions,
): {
  create: string;
  fks: string[];
  indexes: string[];
} {
  let name = `${r.source.name}_${r.target.name}`;
  let n = 2;
  while (takenNames.has(name.toLowerCase())) name = `${r.source.name}_${r.target.name}_${n++}`;
  takenNames.add(name.toLowerCase());

  let leftCol = `${r.source.name}_${r.sourceColumn.name}`;
  let rightCol = `${r.target.name}_${r.targetColumn.name}`;
  if (leftCol === rightCol) {
    leftCol = `source_${leftCol}`;
    rightCol = `target_${rightCol}`;
  }
  const ine = opts.ifNotExists ? 'IF NOT EXISTS ' : '';
  const q = quoteIdent;
  const takenConstraints = new Set<string>();
  const pkName = uniquePgName(constraintName(name, 'pkey'), takenConstraints);
  const fkLeftName = uniquePgName(constraintName(name, leftCol, 'fkey'), takenConstraints);
  const fkRightName = uniquePgName(constraintName(name, rightCol, 'fkey'), takenConstraints);
  const idxRightName = uniquePgName(constraintName(name, rightCol, 'idx'), takenIndexes);

  const create =
    `-- Junction table for N:M relation ${r.source.name} <-> ${r.target.name}\n` +
    `CREATE TABLE ${ine}${q(name)} (\n` +
    `  ${q(leftCol)} ${referencingColumnType(r.sourceColumn.type)} NOT NULL,\n` +
    `  ${q(rightCol)} ${referencingColumnType(r.targetColumn.type)} NOT NULL,\n` +
    `  CONSTRAINT ${q(pkName)} PRIMARY KEY (${q(leftCol)}, ${q(rightCol)})\n` +
    `);`;
  const onDelete = ' ON DELETE CASCADE';
  const fks = [
    `ALTER TABLE ${q(name)} ADD CONSTRAINT ${q(fkLeftName)} FOREIGN KEY (${q(
      leftCol,
    )}) REFERENCES ${q(r.source.name)} (${q(r.sourceColumn.name)})${onDelete};`,
    `ALTER TABLE ${q(name)} ADD CONSTRAINT ${q(fkRightName)} FOREIGN KEY (${q(
      rightCol,
    )}) REFERENCES ${q(r.target.name)} (${q(r.targetColumn.name)})${onDelete};`,
  ];
  const indexes = [
    `CREATE INDEX ${opts.ifNotExists ? 'IF NOT EXISTS ' : ''}${q(idxRightName)} ON ${q(
      name,
    )} (${q(rightCol)});`,
  ];
  return { create, fks, indexes };
}

/** Generate PostgreSQL DDL from a SchemaGraph. */
export function generateDDL(schema: SchemaGraph, options: GenerateDDLOptions = {}): string {
  const opts: GenerateDDLOptions = { indexForeignKeys: true, header: true, ...options };
  const q = quoteIdent;
  const sections: string[] = [];

  if (opts.header) {
    sections.push('-- Generated by Relatia AI\n-- Dialect: PostgreSQL');
  }

  const creates = schema.tables.map((t) => createTable(t, opts));
  const fks: string[] = [];
  const indexes: string[] = [];
  const takenNames = new Set(schema.tables.map((t) => t.name.toLowerCase()));
  const takenIndexes = new Set<string>();
  const constraintsByTable = new Map<string, Set<string>>();
  for (const t of schema.tables) {
    const set = new Set<string>();
    if (t.columns.filter((c) => c.isPrimary).length > 1) {
      set.add(constraintName(t.name, 'pkey').toLowerCase());
    }
    constraintsByTable.set(t.id, set);
  }
  const indexed = new Set<string>();

  for (const r of resolveRelations(schema)) {
    if (r.relation.cardinality === 'N:M') {
      const j = junctionTable(r, takenNames, takenIndexes, opts);
      creates.push(j.create);
      fks.push(...j.fks);
      indexes.push(...j.indexes);
      continue;
    }
    const tableConstraints = constraintsByTable.get(r.source.id) ?? new Set<string>();
    constraintsByTable.set(r.source.id, tableConstraints);
    const fkName = uniquePgName(constraintName(r.source.name, r.sourceColumn.name, 'fkey'), tableConstraints);
    const onDelete = opts.onDelete ? ` ON DELETE ${opts.onDelete}` : '';
    fks.push(
      `ALTER TABLE ${q(r.source.name)} ADD CONSTRAINT ${q(fkName)} FOREIGN KEY (${q(r.sourceColumn.name)}) REFERENCES ${q(r.target.name)} (${q(
        r.targetColumn.name,
      )})${onDelete};`,
    );
    const key = `${r.source.id}.${r.sourceColumn.id}`;
    const alreadyIndexed =
      r.sourceColumn.isPrimary || r.sourceColumn.isUnique || indexed.has(key);
    if (opts.indexForeignKeys && !alreadyIndexed) {
      indexed.add(key);
      const idxName = uniquePgName(constraintName(r.source.name, r.sourceColumn.name, 'idx'), takenIndexes);
      indexes.push(
        `CREATE INDEX ${opts.ifNotExists ? 'IF NOT EXISTS ' : ''}${q(idxName)} ON ${q(r.source.name)} (${q(r.sourceColumn.name)});`,
      );
    }
  }

  if (creates.length > 0) sections.push(creates.join('\n\n'));
  if (fks.length > 0) sections.push(`-- Foreign keys\n${fks.join('\n')}`);
  if (opts.indexForeignKeys && indexes.length > 0) sections.push(`-- Indexes\n${indexes.join('\n')}`);

  return `${sections.join('\n\n')}\n`;
}
