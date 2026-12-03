import { describe, expect, it } from 'vitest';
import {
  formatDefault,
  generateDDL,
  normalizeSchemaGraph,
  parseDDL,
  quoteIdent,
} from '@/lib/sql';
import type { SchemaGraph } from '@/types/schema';

describe('DDL Generator & Identifiers', () => {
  it('quotes reserved words and special identifiers while keeping safe snake_case unquoted', () => {
    expect(quoteIdent('users')).toBe('users');
    expect(quoteIdent('order_items')).toBe('order_items');
    expect(quoteIdent('user')).toBe('"user"');
    expect(quoteIdent('Order Items')).toBe('"Order Items"');
    expect(quoteIdent('bad"name')).toBe('"bad""name"');
  });

  it('sanitizes unsafe DEFAULT expressions to prevent statement breakout', () => {
    expect(formatDefault("gen_random_uuid()")).toBe("gen_random_uuid()");
    expect(formatDefault("'active'")).toBe("'active'");
    expect(formatDefault('0')).toBe('0');
    expect(formatDefault('')).toBeNull();
    expect(formatDefault('   ')).toBeNull();
    expect(formatDefault(null)).toBeNull();
    expect(formatDefault("1; DROP TABLE users;")).toBeNull();
    expect(formatDefault("1 -- comment")).toBeNull();
    expect(formatDefault("1 /* comment */")).toBeNull();
  });

  it('generates PostgreSQL DDL with PK, NOT NULL, UNIQUE, DEFAULT, FK, and INDEX', () => {
    const schema: SchemaGraph = {
      tables: [
        {
          id: 'tbl_users',
          name: 'users',
          position: { x: 0, y: 0 },
          columns: [
            {
              id: 'col_u_id',
              name: 'id',
              type: 'uuid',
              isPrimary: true,
              isNullable: false,
              isUnique: true,
              defaultValue: 'gen_random_uuid()',
            },
            {
              id: 'col_u_email',
              name: 'email',
              type: 'varchar(255)',
              isPrimary: false,
              isNullable: false,
              isUnique: true,
            },
            {
              id: 'col_u_role',
              name: 'role',
              type: 'text',
              isPrimary: false,
              isNullable: true,
              isUnique: false,
              defaultValue: "'member'",
            },
          ],
        },
        {
          id: 'tbl_orders',
          name: 'orders',
          position: { x: 300, y: 0 },
          columns: [
            {
              id: 'col_o_id',
              name: 'id',
              type: 'uuid',
              isPrimary: true,
              isNullable: false,
              isUnique: true,
            },
            {
              id: 'col_o_user',
              name: 'user_id',
              type: 'uuid',
              isPrimary: false,
              isNullable: false,
              isUnique: false,
            },
          ],
        },
      ],
      relations: [
        {
          id: 'rel_1',
          sourceTableId: 'tbl_orders',
          sourceColumnId: 'col_o_user',
          targetTableId: 'tbl_users',
          targetColumnId: 'col_u_id',
          cardinality: '1:N',
        },
      ],
    };

    const sql = generateDDL(schema, { ifNotExists: true, onDelete: 'CASCADE' });
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS users');
    expect(sql).toContain('id uuid PRIMARY KEY DEFAULT gen_random_uuid()');
    expect(sql).toContain('email varchar(255) NOT NULL UNIQUE');
    expect(sql).toContain("role text DEFAULT 'member'");
    expect(sql).toContain('ALTER TABLE orders ADD CONSTRAINT');
    expect(sql).toContain('FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE');
    expect(sql).toContain('CREATE INDEX IF NOT EXISTS');
  });

  it('generates composite PRIMARY KEY and N:M junction table', () => {
    const schema: SchemaGraph = {
      tables: [
        {
          id: 't_posts',
          name: 'posts',
          position: { x: 0, y: 0 },
          columns: [
            { id: 'c_p_id', name: 'id', type: 'serial', isPrimary: true, isNullable: false, isUnique: true },
          ],
        },
        {
          id: 't_tags',
          name: 'tags',
          position: { x: 300, y: 0 },
          columns: [
            { id: 'c_t_id', name: 'id', type: 'serial', isPrimary: true, isNullable: false, isUnique: true },
          ],
        },
        {
          id: 't_members',
          name: 'team_members',
          position: { x: 600, y: 0 },
          columns: [
            { id: 'c_m_team', name: 'team_id', type: 'integer', isPrimary: true, isNullable: false, isUnique: false },
            { id: 'c_m_user', name: 'user_id', type: 'integer', isPrimary: true, isNullable: false, isUnique: false },
          ],
        },
      ],
      relations: [
        {
          id: 'rel_nm',
          sourceTableId: 't_posts',
          sourceColumnId: 'c_p_id',
          targetTableId: 't_tags',
          targetColumnId: 'c_t_id',
          cardinality: 'N:M',
        },
      ],
    };

    const sql = generateDDL(schema);
    expect(sql).toContain('PRIMARY KEY (team_id, user_id)');
    expect(sql).toContain('CREATE TABLE posts_tags');
    expect(sql).toContain('posts_id integer NOT NULL');
    expect(sql).toContain('tags_id integer NOT NULL');
  });
});

describe('DDL Parser & Round-trip', () => {
  it('parses PostgreSQL CREATE TABLE, inline/table constraints, and ALTER TABLE FOREIGN KEY', () => {
    const ddl = `
      CREATE TABLE public.users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email varchar(255) NOT NULL UNIQUE,
        bio text
      );

      CREATE TABLE orders (
        id uuid PRIMARY KEY,
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        code varchar(32),
        CONSTRAINT uq_orders_code UNIQUE (code)
      );

      CREATE TABLE order_items (
        id bigserial PRIMARY KEY,
        order_id uuid NOT NULL
      );

      ALTER TABLE order_items
        ADD CONSTRAINT fk_order_items_order
        FOREIGN KEY (order_id) REFERENCES orders(id);
    `;

    const { schema, errors } = parseDDL(ddl);
    expect(errors).toHaveLength(0);
    expect(schema.tables).toHaveLength(3);

    const users = schema.tables.find((t) => t.name === 'users');
    expect(users).toBeDefined();
    expect(users?.columns.find((c) => c.name === 'id')?.isPrimary).toBe(true);
    expect(users?.columns.find((c) => c.name === 'id')?.defaultValue).toBe('gen_random_uuid()');
    expect(users?.columns.find((c) => c.name === 'email')?.isUnique).toBe(true);
    expect(users?.columns.find((c) => c.name === 'email')?.isNullable).toBe(false);
    expect(users?.columns.find((c) => c.name === 'bio')?.isNullable).toBe(true);

    const orders = schema.tables.find((t) => t.name === 'orders');
    expect(orders?.columns.find((c) => c.name === 'code')?.isUnique).toBe(true);

    expect(schema.relations).toHaveLength(2);
    expect(schema.relations.every((r) => r.cardinality === '1:N')).toBe(true);
  });

  it('infers 1:1 cardinality when FK column is UNIQUE or PRIMARY KEY', () => {
    const ddl = `
      CREATE TABLE users (id uuid PRIMARY KEY);
      CREATE TABLE profiles (
        user_id uuid PRIMARY KEY REFERENCES users(id)
      );
    `;
    const { schema } = parseDDL(ddl);
    expect(schema.relations).toHaveLength(1);
    expect(schema.relations[0].cardinality).toBe('1:1');
  });

  it('handles unsupported statements gracefully with warnings without throwing', () => {
    const ddl = `
      CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
      CREATE TABLE items (id int PRIMARY KEY);
    `;
    const { schema, warnings, errors } = parseDDL(ddl);
    expect(errors).toHaveLength(0);
    expect(warnings.length).toBeGreaterThanOrEqual(1);
    expect(schema.tables).toHaveLength(1);
  });

  it('parses ENUM types, self-referencing FKs, and distinguishes simple vs expression unique indexes', () => {
    const ddl = `
      CREATE TYPE user_status AS ENUM ('active', 'suspended');
      CREATE TABLE categories (
        id uuid PRIMARY KEY,
        parent_id uuid REFERENCES categories(id),
        slug varchar(100) NOT NULL,
        email varchar(255) NOT NULL,
        status user_status NOT NULL DEFAULT 'active'
      );
      CREATE UNIQUE INDEX idx_categories_slug ON categories (slug);
      CREATE UNIQUE INDEX idx_categories_email_lower ON categories (lower(email));
    `;
    const { schema, errors } = parseDDL(ddl);
    expect(errors).toHaveLength(0);
    expect(schema.tables).toHaveLength(1);

    const categories = schema.tables[0];
    expect(categories.columns.find((c) => c.name === 'slug')?.isUnique).toBe(true);
    // Expression index lower(email) should not mark email column itself as a simple UNIQUE constraint
    expect(categories.columns.find((c) => c.name === 'email')?.isUnique).toBe(false);
    expect(schema.relations).toHaveLength(1);
    expect(schema.relations[0].sourceTableId).toBe(categories.id);
    expect(schema.relations[0].targetTableId).toBe(categories.id);
  });

  it('normalizes SchemaGraph and round-trips generateDDL -> parseDDL', () => {
    const initial: SchemaGraph = {
      tables: [
        {
          id: 't1',
          name: 'authors',
          position: { x: 0, y: 0 },
          columns: [
            { id: 'c1', name: 'id', type: 'uuid', isPrimary: true, isNullable: false, isUnique: true },
          ],
        },
        {
          id: 't2',
          name: 'books',
          position: { x: 300, y: 0 },
          columns: [
            { id: 'c2', name: 'id', type: 'uuid', isPrimary: true, isNullable: false, isUnique: true },
            { id: 'c3', name: 'author_id', type: 'uuid', isPrimary: false, isNullable: false, isUnique: false },
          ],
        },
      ],
      relations: [
        {
          id: 'r1',
          sourceTableId: 't2',
          sourceColumnId: 'c3',
          targetTableId: 't1',
          targetColumnId: 'c1',
          cardinality: '1:N',
        },
      ],
    };

    const sql = generateDDL(initial);
    const { schema: reparsed, errors } = parseDDL(sql);
    expect(errors).toHaveLength(0);
    const { schema: normalized } = normalizeSchemaGraph(reparsed);
    expect(normalized.tables.map((t) => t.name)).toEqual(['authors', 'books']);
    expect(normalized.relations).toHaveLength(1);
  });
});
