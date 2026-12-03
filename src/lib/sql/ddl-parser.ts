/**
 * PostgreSQL DDL parser: SQL -> SchemaGraph.
 * [SHARED] — src/lib/sql
 *
 * Supported:
 *   - CREATE [TEMP|UNLOGGED] TABLE [IF NOT EXISTS] [schema.]name (...)
 *       column: name type [CONSTRAINT n] [NOT NULL | NULL | PRIMARY KEY | UNIQUE | DEFAULT expr |
 *               REFERENCES t [(c)] [ON DELETE/UPDATE ...] | CHECK (...) | GENERATED ... | COLLATE x]
 *       table : [CONSTRAINT n] PRIMARY KEY (...) | UNIQUE (...) | FOREIGN KEY (...) REFERENCES t [(...)] | CHECK (...)
 *   - ALTER TABLE [IF EXISTS] [ONLY] t ADD [CONSTRAINT n] PRIMARY KEY/UNIQUE/FOREIGN KEY ...,
 *       ADD [COLUMN] ..., ALTER [COLUMN] c SET/DROP NOT NULL, SET/DROP DEFAULT
 *   - CREATE UNIQUE INDEX ... ON t (single_column)  -> marks column UNIQUE
 * Everything else is skipped with a warning (never throws).
 */
import type { Cardinality, ColumnDef, RelationEdge, SchemaGraph, TableNode } from '@/types/schema';
import { columnIdFor, tableIdFor, uniqueId } from './identifiers';
import { splitStatements, tokenize, type Token } from './lexer';

export interface ParseIssue {
  /** 1-based statement index in the input. */
  statement: number;
  message: string;
}

export interface ParseDDLResult {
  schema: SchemaGraph;
  warnings: ParseIssue[];
  errors: ParseIssue[];
  /** Parsed PostgreSQL ENUM definitions keyed by enum type name. */
  enums: Record<string, string[]>;
}

export interface ParseDDLOptions {
  /** Columns per row when assigning initial grid positions. Default: 4. */
  gridColumns?: number;
}

interface PendingFK {
  statement: number;
  sourceTable: string;
  sourceColumns: string[];
  targetTable: string;
  targetColumns: string[];
}

class ParseError extends Error {}

const COLUMN_CONSTRAINT_START = new Set([
  'constraint', 'not', 'null', 'primary', 'unique', 'default', 'references', 'check', 'generated', 'collate',
]);
const TABLE_CONSTRAINT_START = new Set(['constraint', 'primary', 'unique', 'foreign', 'check', 'exclude']);
const REF_ACTIONS = new Set(['cascade', 'restrict']);

/** Cursor over a token slice. */
class Cursor {
  pos = 0;
  constructor(
    readonly tokens: Token[],
    readonly src: string,
  ) {}

  get done(): boolean {
    return this.pos >= this.tokens.length;
  }
  peek(offset = 0): Token | undefined {
    return this.tokens[this.pos + offset];
  }
  next(): Token {
    const t = this.tokens[this.pos];
    if (!t) throw new ParseError('Unexpected end of statement');
    this.pos++;
    return t;
  }
  isWord(...words: string[]): boolean {
    const t = this.peek();
    return !!t && t.kind === 'word' && words.includes(t.value);
  }
  isWordAt(offset: number, ...words: string[]): boolean {
    const t = this.peek(offset);
    return !!t && t.kind === 'word' && words.includes(t.value);
  }
  isPunct(p: string): boolean {
    const t = this.peek();
    return !!t && t.kind === 'punct' && t.value === p;
  }
  acceptWord(...words: string[]): boolean {
    if (this.isWord(...words)) {
      this.pos++;
      return true;
    }
    return false;
  }
  expectWord(word: string): void {
    if (!this.acceptWord(word)) throw new ParseError(`Expected ${word.toUpperCase()} near "${this.context()}"`);
  }
  acceptPunct(p: string): boolean {
    if (this.isPunct(p)) {
      this.pos++;
      return true;
    }
    return false;
  }
  expectPunct(p: string): void {
    if (!this.acceptPunct(p)) throw new ParseError(`Expected "${p}" near "${this.context()}"`);
  }
  /** Read an identifier (bare or quoted). */
  ident(): string {
    const t = this.next();
    if (t.kind === 'word' || t.kind === 'qident') return t.value;
    throw new ParseError(`Expected identifier near "${this.src.slice(t.start, t.start + 30)}"`);
  }
  /** Read a possibly schema-qualified name; returns the final component. */
  qualifiedName(): string {
    let name = this.ident();
    while (this.isPunct('.')) {
      this.pos++;
      name = this.ident();
    }
    return name;
  }
  /** Read `( ident, ident, ... )`. */
  identList(): string[] {
    this.expectPunct('(');
    const names: string[] = [];
    while (!this.isPunct(')')) {
      names.push(this.ident());
      // skip ASC/DESC/opclass etc. until , or )
      while (!this.done && !this.isPunct(',') && !this.isPunct(')')) this.skipOne();
      if (!this.acceptPunct(',')) break;
    }
    this.expectPunct(')');
    return names;
  }
  /** Skip one token, or a whole balanced parenthesised group. */
  skipOne(): void {
    const t = this.next();
    if (t.kind === 'punct' && (t.value === '(' || t.value === '[')) {
      const close = t.value === '(' ? ')' : ']';
      let depth = 1;
      while (!this.done && depth > 0) {
        const u = this.next();
        if (u.kind === 'punct' && u.value === t.value) depth++;
        else if (u.kind === 'punct' && u.value === close) depth--;
      }
    }
  }
  /** Source text between two token indices [from, to). */
  text(from: number, to: number): string {
    const a = this.tokens[from];
    const b = this.tokens[to - 1];
    if (!a || !b) return '';
    return this.src.slice(a.start, b.end);
  }
  context(): string {
    const t = this.peek();
    return t ? this.src.slice(t.start, t.start + 30) : '<end>';
  }
}

/** Split tokens inside a balanced group into top-level comma-separated parts. */
function splitTopLevel(tokens: Token[]): Token[][] {
  const parts: Token[][] = [];
  let current: Token[] = [];
  let depth = 0;
  for (const t of tokens) {
    if (t.kind === 'punct' && (t.value === '(' || t.value === '[')) depth++;
    if (t.kind === 'punct' && (t.value === ')' || t.value === ']')) depth--;
    if (depth === 0 && t.kind === 'punct' && t.value === ',') {
      parts.push(current);
      current = [];
    } else {
      current.push(t);
    }
  }
  if (current.length > 0) parts.push(current);
  return parts;
}

/** Return the tokens strictly inside the parenthesised group starting at cursor (consumes it). */
function takeGroup(c: Cursor): Token[] {
  c.expectPunct('(');
  const start = c.pos;
  let depth = 1;
  while (!c.done) {
    const t = c.next();
    if (t.kind === 'punct' && t.value === '(') depth++;
    else if (t.kind === 'punct' && t.value === ')') {
      depth--;
      if (depth === 0) return c.tokens.slice(start, c.pos - 1);
    }
  }
  throw new ParseError('Unbalanced parentheses');
}

function unquoteStringLiteral(raw: string): string {
  const s = /^[eEbBxXnN]'/.test(raw) ? raw.slice(1) : raw;
  if (s.startsWith("'") && s.endsWith("'") && s.length >= 2) {
    return s.slice(1, -1).replace(/''/g, "'");
  }
  return raw;
}

function normalizeType(raw: string): string {
  const collapsed = raw.replace(/\s+/g, ' ').replace(/\s*\(\s*/g, '(').replace(/\s*,\s*/g, ',').replace(/\s*\)/g, ')').trim();
  return collapsed.includes('"') ? collapsed : collapsed.toLowerCase();
}

class SchemaBuilder {
  tables = new Map<string, TableNode>(); // keyed by table name
  order: string[] = [];
  pendingFKs: PendingFK[] = [];
  enums: Record<string, string[]> = {};
  warnings: ParseIssue[] = [];
  errors: ParseIssue[] = [];
  private tableIds = new Set<string>();
  private columnIds = new Set<string>();

  constructor(private readonly src: string) {}

  getTable(name: string, statement: number): TableNode | undefined {
    const t = this.tables.get(name);
    if (!t) this.warnings.push({ statement, message: `Unknown table "${name}"` });
    return t;
  }

  addTable(name: string, statement: number): TableNode | undefined {
    if (this.tables.has(name)) {
      this.warnings.push({ statement, message: `Duplicate table "${name}" ignored` });
      return undefined;
    }
    const table: TableNode = {
      id: uniqueId(tableIdFor(name), this.tableIds),
      name,
      position: { x: 0, y: 0 },
      columns: [],
    };
    this.tables.set(name, table);
    this.order.push(name);
    return table;
  }

  newColumn(table: TableNode, name: string, type: string): ColumnDef {
    return {
      id: uniqueId(columnIdFor(table.name, name), this.columnIds),
      name,
      type,
      isPrimary: false,
      isNullable: true,
      isUnique: false,
      defaultValue: null,
    };
  }

  // ---------- statements ----------

  statement(tokens: Token[], index: number): void {
    const c = new Cursor(tokens, this.src);
    try {
      if (c.isWord('create')) {
        c.next();
        if (c.acceptWord('or')) c.acceptWord('replace');
        c.acceptWord('global', 'local');
        c.acceptWord('temp', 'temporary', 'unlogged');
        if (c.acceptWord('table')) return this.createTable(c, index);
        if (c.acceptWord('type')) return this.createType(c, index);
        const unique = c.acceptWord('unique');
        if (c.acceptWord('index')) return this.createIndex(c, index, unique);
      } else if (c.isWord('alter') && c.isWordAt(1, 'table')) {
        c.pos += 2;
        return this.alterTable(c, index);
      }
      const head = c.text(0, Math.min(tokens.length, 3));
      this.warnings.push({ statement: index, message: `Skipped unsupported statement: ${head}` });
    } catch (e) {
      const message = e instanceof ParseError ? e.message : `Unexpected parser error: ${String(e)}`;
      this.errors.push({ statement: index, message });
    }
  }

  private createTable(c: Cursor, index: number): void {
    if (c.acceptWord('if')) {
      c.expectWord('not');
      c.expectWord('exists');
    }
    const name = c.qualifiedName();
    if (c.isWord('partition', 'of')) {
      this.warnings.push({ statement: index, message: `Skipped partition table "${name}"` });
      return;
    }
    if (c.isWord('as')) {
      this.warnings.push({ statement: index, message: `Skipped CTAS statement "${name}"` });
      return;
    }
    const body = takeGroup(c);
    const table = this.addTable(name, index);
    if (!table) return;
    for (const element of splitTopLevel(body)) {
      if (element.length === 0) continue;
      const ec = new Cursor(element, this.src);
      if (ec.isWord(...TABLE_CONSTRAINT_START)) this.tableConstraint(ec, table, index);
      else if (ec.isWord('like')) this.warnings.push({ statement: index, message: `LIKE clause ignored in "${name}"` });
      else this.columnDef(ec, table, index);
    }
  }

  private columnDef(c: Cursor, table: TableNode, index: number): void {
    const name = c.ident();
    const typeStart = c.pos;
    while (!c.done && !c.isWord(...COLUMN_CONSTRAINT_START)) c.skipOne();
    const type = normalizeType(c.text(typeStart, c.pos)) || 'text';
    if (table.columns.some((col) => col.name === name)) {
      this.warnings.push({ statement: index, message: `Duplicate column "${table.name}.${name}" ignored` });
      return;
    }
    const col = this.newColumn(table, name, type);
    table.columns.push(col);
    this.columnConstraints(c, table, col, index);
  }

  private columnConstraints(c: Cursor, table: TableNode, col: ColumnDef, index: number): void {
    while (!c.done) {
      if (c.acceptWord('constraint')) {
        c.ident();
      } else if (c.isWord('not') && c.isWordAt(1, 'null')) {
        c.pos += 2;
        col.isNullable = false;
      } else if (c.acceptWord('null')) {
        col.isNullable = true;
      } else if (c.acceptWord('primary')) {
        c.expectWord('key');
        col.isPrimary = true;
        col.isNullable = false;
      } else if (c.acceptWord('unique')) {
        this.skipNullsDistinct(c);
        col.isUnique = true;
      } else if (c.acceptWord('default')) {
        const start = c.pos;
        let caseDepth = 0;
        const advanceDefault = () => {
          if (c.isWord('case')) caseDepth++;
          else if (c.isWord('end') && caseDepth > 0) caseDepth--;
          c.skipOne();
        };
        if (!c.done) advanceDefault();
        while (!c.done && (caseDepth > 0 || !c.isWord(...COLUMN_CONSTRAINT_START))) {
          advanceDefault();
        }
        col.defaultValue = c.text(start, c.pos).trim() || null;
      } else if (c.acceptWord('references')) {
        const targetTable = c.qualifiedName();
        const targetColumns = c.isPunct('(') ? c.identList() : [];
        this.skipReferenceOptions(c);
        this.pendingFKs.push({ statement: index, sourceTable: table.name, sourceColumns: [col.name], targetTable, targetColumns });
      } else if (c.acceptWord('check')) {
        if (c.isPunct('(')) c.skipOne();
        if (c.acceptWord('no')) c.acceptWord('inherit');
      } else if (c.acceptWord('generated')) {
        let mode = 'always';
        if (!c.acceptWord('always')) {
          c.expectWord('by');
          c.expectWord('default');
          mode = 'by default';
        }
        c.expectWord('as');
        if (c.acceptWord('identity')) {
          if (c.isPunct('(')) c.skipOne();
          col.isNullable = false;
          // keep identity semantics in the type so export round-trips (e.g. "bigint generated always as identity")
          col.type = `${col.type} generated ${mode} as identity`;
        } else {
          if (c.isPunct('(')) c.skipOne();
          c.acceptWord('stored', 'virtual');
        }
      } else if (c.acceptWord('collate')) {
        c.qualifiedName();
      } else {
        c.skipOne(); // DEFERRABLE, INITIALLY ..., unknown options
      }
    }
  }

  private skipNullsDistinct(c: Cursor): void {
    if (c.acceptWord('nulls')) {
      c.acceptWord('not');
      c.acceptWord('distinct');
    }
  }

  private skipReferenceOptions(c: Cursor): void {
    for (;;) {
      if (c.acceptWord('match')) {
        c.acceptWord('full', 'partial', 'simple');
      } else if (c.isWord('on') && c.isWordAt(1, 'delete', 'update')) {
        c.pos += 2;
        if (c.acceptWord('no')) c.acceptWord('action');
        else if (c.acceptWord('set')) {
          c.acceptWord('null', 'default');
          if (c.isPunct('(')) c.skipOne();
        } else if (c.isWord(...REF_ACTIONS)) c.next();
      } else if (c.isWord('not') && c.isWordAt(1, 'deferrable')) {
        c.pos += 2;
      } else if (c.acceptWord('deferrable')) {
        // nothing
      } else if (c.acceptWord('initially')) {
        c.acceptWord('deferred', 'immediate');
      } else {
        return;
      }
    }
  }

  private tableConstraint(c: Cursor, table: TableNode, index: number): void {
    if (c.acceptWord('constraint')) c.ident();
    const findCol = (name: string): ColumnDef | undefined => {
      const col = table.columns.find((x) => x.name === name);
      if (!col) this.warnings.push({ statement: index, message: `Unknown column "${table.name}.${name}"` });
      return col;
    };

    if (c.acceptWord('primary')) {
      c.expectWord('key');
      for (const name of c.identList()) {
        const col = findCol(name);
        if (col) {
          col.isPrimary = true;
          col.isNullable = false;
        }
      }
    } else if (c.acceptWord('unique')) {
      this.skipNullsDistinct(c);
      const names = c.identList();
      if (names.length === 1) {
        const col = findCol(names[0]!);
        if (col) col.isUnique = true;
      } else {
        this.warnings.push({
          statement: index,
          message: `Composite UNIQUE (${names.join(', ')}) on "${table.name}" is not represented in the graph`,
        });
      }
    } else if (c.acceptWord('foreign')) {
      c.expectWord('key');
      const sourceColumns = c.identList();
      c.expectWord('references');
      const targetTable = c.qualifiedName();
      const targetColumns = c.isPunct('(') ? c.identList() : [];
      this.skipReferenceOptions(c);
      this.pendingFKs.push({ statement: index, sourceTable: table.name, sourceColumns, targetTable, targetColumns });
    } else {
      // CHECK / EXCLUDE: ignored
    }
  }

  private alterTable(c: Cursor, index: number): void {
    if (c.acceptWord('if')) c.expectWord('exists');
    c.acceptWord('only');
    const name = c.qualifiedName();
    const table = this.getTable(name, index);
    if (!table) return;

    for (const action of splitTopLevel(c.tokens.slice(c.pos))) {
      const ac = new Cursor(action, this.src);
      if (ac.acceptWord('add')) {
        if (ac.isWord(...TABLE_CONSTRAINT_START)) {
          this.tableConstraint(ac, table, index);
        } else {
          ac.acceptWord('column');
          if (ac.acceptWord('if')) {
            ac.expectWord('not');
            ac.expectWord('exists');
          }
          this.columnDef(ac, table, index);
        }
      } else if (ac.acceptWord('alter')) {
        ac.acceptWord('column');
        const colName = ac.ident();
        const col = table.columns.find((x) => x.name === colName);
        if (!col) {
          this.warnings.push({ statement: index, message: `Unknown column "${table.name}.${colName}"` });
          continue;
        }
        if (ac.acceptWord('set')) {
          if (ac.acceptWord('not')) {
            ac.expectWord('null');
            col.isNullable = false;
          } else if (ac.acceptWord('default')) {
            const start = ac.pos;
            while (!ac.done) ac.skipOne();
            col.defaultValue = ac.text(start, ac.pos).trim() || null;
          }
        } else if (ac.acceptWord('drop')) {
          if (ac.acceptWord('not')) {
            ac.expectWord('null');
            col.isNullable = true;
          } else if (ac.acceptWord('default')) {
            col.defaultValue = null;
          }
        } else if (ac.acceptWord('type')) {
          const start = ac.pos;
          while (!ac.done && !ac.isWord('using', 'collate')) ac.skipOne();
          col.type = normalizeType(ac.text(start, ac.pos)) || col.type;
        } else if (ac.acceptWord('add') && ac.acceptWord('generated')) {
          let mode = 'always';
          if (!ac.acceptWord('always')) {
            ac.expectWord('by');
            ac.expectWord('default');
            mode = 'by default';
          }
          ac.expectWord('as');
          ac.expectWord('identity');
          col.isNullable = false;
          if (!/\bgenerated\b/i.test(col.type)) {
            col.type = `${col.type} generated ${mode} as identity`;
          }
        } else if (ac.acceptWord('drop') && ac.acceptWord('identity')) {
          col.type = col.type.replace(/\s+generated\s+(?:always|by default)\s+as\s+identity/i, '').trim() || col.type;
        }
      } else if (ac.acceptWord('validate') && ac.acceptWord('constraint')) {
        // VALIDATE CONSTRAINT is a no-op once the FK was already parsed
      } else {
        this.warnings.push({ statement: index, message: `Skipped ALTER TABLE action: ${ac.text(0, Math.min(action.length, 3))}` });
      }
    }
  }

  private createType(c: Cursor, index: number): void {
    if (c.acceptWord('if')) {
      c.expectWord('not');
      c.expectWord('exists');
    }
    const name = c.qualifiedName();
    if (!c.acceptWord('as')) {
      this.warnings.push({ statement: index, message: `Skipped unsupported CREATE TYPE "${name}"` });
      return;
    }
    if (c.acceptWord('enum')) {
      const group = takeGroup(c);
      const values: string[] = [];
      for (const part of splitTopLevel(group)) {
        const t = part[0];
        if (t && t.kind === 'string') {
          values.push(unquoteStringLiteral(t.value));
        }
      }
      this.enums[name] = values;
      return;
    }
    this.warnings.push({ statement: index, message: `Skipped unsupported CREATE TYPE "${name}"` });
  }

  private createIndex(c: Cursor, index: number, unique: boolean): void {
    c.acceptWord('concurrently');
    if (c.acceptWord('if')) {
      c.expectWord('not');
      c.expectWord('exists');
    }
    if (!c.isWord('on')) c.qualifiedName(); // index name
    c.expectWord('on');
    c.acceptWord('only');
    const tableName = c.qualifiedName();
    if (c.acceptWord('using')) c.ident();
    const group = takeGroup(c);
    if (!unique) return; // plain indexes are regenerated on export
    const parts = splitTopLevel(group);
    const table = this.getTable(tableName, index);
    if (!table) return;
    // Skip optional INCLUDE (...) / NULLS [NOT] DISTINCT / WITH (...) / TABLESPACE ... before checking WHERE
    while (!c.done && !c.isWord('where')) c.skipOne();
    if (c.isWord('where')) {
      this.warnings.push({
        statement: index,
        message: `Partial UNIQUE index on "${table.name}" is not represented as column UNIQUE`,
      });
      return;
    }
    if (parts.length !== 1) {
      this.warnings.push({
        statement: index,
        message: `Composite UNIQUE index on "${table.name}" is not represented in the graph`,
      });
      return;
    }
    const part = parts[0]!;
    const first = part[0];
    const isSimpleColumn =
      !!first &&
      (first.kind === 'word' || first.kind === 'qident') &&
      part.slice(1).every((t) => t.kind !== 'punct' && t.kind !== 'op');
    if (!isSimpleColumn) {
      this.warnings.push({
        statement: index,
        message: `Expression UNIQUE index on "${table.name}" is not represented as column UNIQUE`,
      });
      return;
    }
    const col = table.columns.find((x) => x.name === first.value);
    if (col) col.isUnique = true;
  }

  // ---------- finalize ----------

  resolveRelations(): RelationEdge[] {
    const relations: RelationEdge[] = [];
    const relIds = new Set<string>();
    const seenPairs = new Set<string>();
    for (const fk of this.pendingFKs) {
      const source = this.tables.get(fk.sourceTable);
      const target = this.tables.get(fk.targetTable);
      if (!source || !target) {
        this.warnings.push({
          statement: fk.statement,
          message: `Foreign key ${fk.sourceTable} -> ${fk.targetTable}: referenced table not found`,
        });
        continue;
      }
      const targetColumns =
        fk.targetColumns.length > 0 ? fk.targetColumns : target.columns.filter((c) => c.isPrimary).map((c) => c.name);
      if (targetColumns.length !== fk.sourceColumns.length) {
        this.warnings.push({
          statement: fk.statement,
          message: `Foreign key ${fk.sourceTable} -> ${fk.targetTable}: column count mismatch`,
        });
        continue;
      }
      const sourcePk = source.columns.filter((c) => c.isPrimary);
      fk.sourceColumns.forEach((srcName, i) => {
        const sc = source.columns.find((c) => c.name === srcName);
        const tc = target.columns.find((c) => c.name === targetColumns[i]);
        if (!sc || !tc) {
          this.warnings.push({
            statement: fk.statement,
            message: `Foreign key ${fk.sourceTable}.${srcName} -> ${fk.targetTable}.${targetColumns[i]}: column not found`,
          });
          return;
        }
        const pair = `${source.id}.${sc.id}->${target.id}.${tc.id}`;
        if (seenPairs.has(pair)) return;
        seenPairs.add(pair);
        const oneToOne =
          fk.sourceColumns.length === 1 && (sc.isUnique || (sc.isPrimary && sourcePk.length === 1));
        const cardinality: Cardinality = oneToOne ? '1:1' : '1:N';
        sc.isForeignKey = true;
        sc.references = { tableId: target.id, columnId: tc.id };
        relations.push({
          id: uniqueId(`rel_${source.id.replace(/^tbl_/, '')}_${sc.name}`.toLowerCase(), relIds),
          sourceTableId: source.id,
          sourceColumnId: sc.id,
          targetTableId: target.id,
          targetColumnId: tc.id,
          cardinality,
        });
      });
    }
    return relations;
  }
}

/** Assign simple grid positions (callers usually run auto-layout afterwards). */
function assignGridPositions(tables: TableNode[], perRow: number): void {
  tables.forEach((t, i) => {
    t.position = { x: (i % perRow) * 320, y: Math.floor(i / perRow) * 360 };
  });
}

/** Parse PostgreSQL DDL into a SchemaGraph. Never throws; problems are reported in `errors` / `warnings`. */
export function parseDDL(sql: string, options: ParseDDLOptions = {}): ParseDDLResult {
  const builder = new SchemaBuilder(sql);
  let statements: Token[][] = [];
  try {
    statements = splitStatements(tokenize(sql));
  } catch (e) {
    builder.errors.push({ statement: 0, message: `Tokenizer error: ${String(e)}` });
  }
  statements.forEach((tokens, i) => builder.statement(tokens, i + 1));
  const relations = builder.resolveRelations();
  const tables = builder.order.map((name) => builder.tables.get(name)!);
  assignGridPositions(tables, Math.max(1, options.gridColumns ?? 4));
  return { schema: { tables, relations }, warnings: builder.warnings, errors: builder.errors, enums: builder.enums };
}
