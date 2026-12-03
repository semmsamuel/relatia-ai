/**
 * Identifier helpers shared by the PostgreSQL DDL parser & generator.
 * [SHARED] — src/lib/sql
 */

/** Subset of PostgreSQL reserved keywords that must be quoted when used as identifiers. */
const RESERVED = new Set<string>([
  'all', 'analyse', 'analyze', 'and', 'any', 'array', 'as', 'asc', 'asymmetric', 'authorization',
  'binary', 'both', 'case', 'cast', 'check', 'collate', 'collation', 'column', 'concurrently',
  'constraint', 'create', 'cross', 'current_catalog', 'current_date', 'current_role',
  'current_schema', 'current_time', 'current_timestamp', 'current_user', 'default', 'deferrable',
  'desc', 'distinct', 'do', 'else', 'end', 'except', 'false', 'fetch', 'for', 'foreign', 'freeze',
  'from', 'full', 'grant', 'group', 'having', 'ilike', 'in', 'initially', 'inner', 'intersect',
  'into', 'is', 'isnull', 'join', 'lateral', 'leading', 'left', 'like', 'limit', 'localtime',
  'localtimestamp', 'natural', 'not', 'notnull', 'null', 'offset', 'on', 'only', 'or', 'order',
  'outer', 'overlaps', 'placing', 'primary', 'references', 'returning', 'right', 'select',
  'session_user', 'similar', 'some', 'symmetric', 'system_user', 'table', 'tablesample', 'then',
  'to', 'trailing', 'true', 'union', 'unique', 'user', 'using', 'variadic', 'verbose', 'when',
  'where', 'window', 'with',
]);

const SIMPLE_IDENT = /^[a-z_][a-z0-9_$]*$/;

/** Quote a PostgreSQL identifier only when required (mixed case, special chars, reserved words). */
export function quoteIdent(name: string): string {
  if (SIMPLE_IDENT.test(name) && !RESERVED.has(name)) return name;
  return `"${name.replace(/"/g, '""')}"`;
}

/** Turn an arbitrary name into a safe, stable id fragment (`Order Items` -> `order_items`). */
export function slugifyId(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return slug.length > 0 ? slug : 'x';
}

export function tableIdFor(tableName: string): string {
  return `tbl_${slugifyId(tableName)}`;
}

export function columnIdFor(tableName: string, columnName: string): string {
  return `col_${slugifyId(tableName)}_${slugifyId(columnName)}`;
}

/** Truncate a constraint/index name to PostgreSQL's 63-byte NAMEDATALEN limit. */
export function constraintName(...parts: string[]): string {
  const raw = parts.map(slugifyId).join('_');
  return raw.length <= 63 ? raw : raw.slice(0, 63);
}

/** Generate a unique id that does not collide with `taken`; registers the result in `taken`. */
export function uniqueId(base: string, taken: Set<string>): string {
  let candidate = base;
  let n = 2;
  while (taken.has(candidate)) candidate = `${base}_${n++}`;
  taken.add(candidate);
  return candidate;
}
