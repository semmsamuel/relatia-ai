/**
 * Minimal PostgreSQL lexer used by the DDL parser.
 * Handles: bare/quoted identifiers, '...' strings (incl. E'' / doubled quotes), $tag$ dollar quotes,
 * numbers, punctuation, operators, `--` and nested `/* *\/` comments.
 * [SHARED] — src/lib/sql
 */

export type TokenKind = 'word' | 'qident' | 'string' | 'number' | 'punct' | 'op';

export interface Token {
  kind: TokenKind;
  /** For `word`: lower-cased (PostgreSQL case folding). For `qident`: exact unquoted name. Otherwise raw text. */
  value: string;
  /** Offset of first char in source. */
  start: number;
  /** Offset one past the last char in source. */
  end: number;
}

const PUNCT = new Set(['(', ')', ',', ';', '.', '[', ']']);
const OP_CHARS = new Set(['+', '-', '*', '/', '<', '>', '=', '~', '!', '@', '#', '%', '^', '&', '|', '`', '?', ':']);

function isIdentStart(ch: string): boolean {
  return /[A-Za-z_\u0080-\uffff]/.test(ch);
}

function isIdentPart(ch: string): boolean {
  return /[A-Za-z0-9_$\u0080-\uffff]/.test(ch);
}

export function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  const n = src.length;
  let i = 0;

  while (i < n) {
    const ch = src[i]!;

    // whitespace
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // line comment
    if (ch === '-' && src[i + 1] === '-') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }

    // block comment (nestable in PostgreSQL)
    if (ch === '/' && src[i + 1] === '*') {
      let depth = 1;
      i += 2;
      while (i < n && depth > 0) {
        if (src[i] === '/' && src[i + 1] === '*') {
          depth++;
          i += 2;
        } else if (src[i] === '*' && src[i + 1] === '/') {
          depth--;
          i += 2;
        } else {
          i++;
        }
      }
      continue;
    }

    const start = i;

    // single-quoted string (handles '' and backslash escapes for E'...')
    if (ch === "'") {
      const isEscaped = start > 0 && /[eE]/.test(src[start - 1]!) && (start < 2 || !isIdentPart(src[start - 2]!));
      i++;
      while (i < n) {
        if (isEscaped && src[i] === '\\' && i + 1 < n) {
          i += 2;
        } else if (src[i] === "'" && src[i + 1] === "'") {
          i += 2;
        } else if (src[i] === "'") {
          i++;
          break;
        } else {
          i++;
        }
      }
      tokens.push({ kind: 'string', value: src.slice(start, i), start, end: i });
      continue;
    }

    // quoted identifier
    if (ch === '"') {
      i++;
      let name = '';
      while (i < n) {
        if (src[i] === '"' && src[i + 1] === '"') {
          name += '"';
          i += 2;
        } else if (src[i] === '"') {
          i++;
          break;
        } else {
          name += src[i];
          i++;
        }
      }
      tokens.push({ kind: 'qident', value: name, start, end: i });
      continue;
    }

    // dollar-quoted string: $$...$$ or $tag$...$tag$
    if (ch === '$') {
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(src.slice(i));
      if (m) {
        const tag = m[0];
        const close = src.indexOf(tag, i + tag.length);
        i = close === -1 ? n : close + tag.length;
        tokens.push({ kind: 'string', value: src.slice(start, i), start, end: i });
        continue;
      }
    }

    // number
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      while (i < n && /[0-9.]/.test(src[i]!)) i++;
      if (i < n && /[eE]/.test(src[i]!) && /[-+0-9]/.test(src[i + 1] ?? '')) {
        i += 2;
        while (i < n && /[0-9]/.test(src[i]!)) i++;
      }
      tokens.push({ kind: 'number', value: src.slice(start, i), start, end: i });
      continue;
    }

    // word (keyword / bare identifier). E'..' / B'..' / X'..' prefixed strings are lexed as one string.
    if (isIdentStart(ch)) {
      if (/[eEbBxXnN]/.test(ch) && src[i + 1] === "'") {
        i++;
        continue; // the string branch will pick it up next iteration; start offset adjusted below
      }
      while (i < n && isIdentPart(src[i]!)) i++;
      tokens.push({ kind: 'word', value: src.slice(start, i).toLowerCase(), start, end: i });
      continue;
    }

    if (PUNCT.has(ch)) {
      i++;
      tokens.push({ kind: 'punct', value: ch, start, end: i });
      continue;
    }

    if (OP_CHARS.has(ch)) {
      while (i < n && OP_CHARS.has(src[i]!) && !(src[i] === '-' && src[i + 1] === '-') && !(src[i] === '/' && src[i + 1] === '*')) i++;
      tokens.push({ kind: 'op', value: src.slice(start, i), start, end: i });
      continue;
    }

    // unknown char: skip
    i++;
  }

  // Fix up prefixed strings (E'..'): extend the string token start to include the prefix letter.
  for (const t of tokens) {
    if (t.kind === 'string' && t.start > 0 && /[eEbBxXnN]/.test(src[t.start - 1]!)) {
      const before = t.start >= 2 ? src[t.start - 2]! : ' ';
      if (!isIdentPart(before)) {
        t.start -= 1;
        t.value = src.slice(t.start, t.end);
      }
    }
  }

  return tokens;
}

/** Split a token stream into statements on top-level `;`. */
export function splitStatements(tokens: Token[]): Token[][] {
  const out: Token[][] = [];
  let current: Token[] = [];
  for (const t of tokens) {
    if (t.kind === 'punct' && t.value === ';') {
      if (current.length > 0) out.push(current);
      current = [];
    } else {
      current.push(t);
    }
  }
  if (current.length > 0) out.push(current);
  return out;
}
