import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SchemaGraph } from '@/types/schema';

interface MockProjectRow {
  id: string;
  userId: string | null;
  title: string;
  slug: string;
  isPublic: boolean;
  schemaJson: SchemaGraph;
  createdAt: Date;
  updatedAt: Date;
}

const store: MockProjectRow[] = [];
let mockUserId: string | null = null;

vi.mock('@/lib/db/session', () => ({
  getCurrentUserId: vi.fn(async () => mockUserId),
}));

// Minimal Drizzle-like mock over in-memory store to test Route Handler logic & authorization
vi.mock('@/lib/db', () => {
  const projectsTable = {
    id: 'id',
    userId: 'userId',
    slug: 'slug',
    updatedAt: 'updatedAt',
  };

  function matchCondition(row: MockProjectRow, cond: unknown): boolean {
    if (!cond || typeof cond !== 'object') return true;
    const c = cond as { col?: string; val?: unknown };
    if (c.col === 'userId') return row.userId === c.val;
    if (c.col === 'slug') return row.slug === c.val;
    if (c.col === 'id') return row.id === c.val;
    return true;
  }

  return {
    projects: projectsTable,
    getDb: () => ({
      select: () => ({
        from: () => ({
          where: (cond: unknown) => ({
            orderBy: async () => store.filter((r) => matchCondition(r, cond)),
            limit: async (n: number) => store.filter((r) => matchCondition(r, cond)).slice(0, n),
          }),
        }),
      }),
      insert: () => ({
        values: (vals: Partial<MockProjectRow>) => ({
          returning: async () => {
            const now = new Date();
            const row: MockProjectRow = {
              id: `00000000-0000-0000-0000-00000000000${store.length + 1}`,
              userId: vals.userId ?? null,
              title: vals.title ?? 'Untitled Schema',
              slug: vals.slug!,
              isPublic: vals.isPublic ?? false,
              schemaJson: vals.schemaJson!,
              createdAt: now,
              updatedAt: now,
            };
            store.push(row);
            return [row];
          },
        }),
      }),
      update: () => ({
        set: (patch: Partial<MockProjectRow>) => ({
          where: (cond: unknown) => ({
            returning: async () => {
              const idx = store.findIndex((r) => matchCondition(r, cond));
              if (idx === -1) return [];
              store[idx] = { ...store[idx], ...patch };
              return [store[idx]];
            },
          }),
        }),
      }),
      delete: () => ({
        where: async (cond: unknown) => {
          const idx = store.findIndex((r) => matchCondition(r, cond));
          if (idx !== -1) store.splice(idx, 1);
        },
      }),
    }),
  };
});

vi.mock('drizzle-orm', () => ({
  eq: (col: string, val: unknown) => ({ col, val }),
  desc: (col: string) => ({ desc: col }),
}));

import { GET as listProjects, POST as createProject } from '@/app/api/projects/route';
import {
  DELETE as deleteProject,
  GET as getProject,
  PATCH as patchProject,
} from '@/app/api/projects/[slug]/route';

const sampleSchema: SchemaGraph = {
  tables: [
    {
      id: 'tbl_1',
      name: 'users',
      position: { x: 0, y: 0 },
      columns: [
        { id: 'col_1', name: 'id', type: 'uuid', isPrimary: true, isNullable: false, isUnique: true },
      ],
    },
  ],
  relations: [],
};

describe('/api/projects & /api/projects/[slug]', () => {
  beforeEach(() => {
    store.length = 0;
    mockUserId = null;
  });

  it('GET /api/projects returns 401 when unauthenticated and lists own projects when authenticated', async () => {
    const unauthRes = await listProjects(new Request('http://localhost:3000/api/projects'));
    expect(unauthRes.status).toBe(401);

    mockUserId = 'user-111';
    store.push(
      {
        id: 'p1',
        userId: 'user-111',
        title: 'Mine',
        slug: 'slug-mine-1',
        isPublic: false,
        schemaJson: sampleSchema,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: 'p2',
        userId: 'user-222',
        title: 'Theirs',
        slug: 'slug-theirs-2',
        isPublic: true,
        schemaJson: sampleSchema,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    );

    const authRes = await listProjects(new Request('http://localhost:3000/api/projects'));
    expect(authRes.status).toBe(200);
    const data = await authRes.json();
    expect(data.projects).toHaveLength(1);
    expect(data.projects[0].title).toBe('Mine');
  });

  it('POST /api/projects validates input and creates anonymous project with unguessable slug and editToken', async () => {
    const badReq = new Request('http://localhost:3000/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'No schema' }),
    });
    expect((await createProject(badReq)).status).toBe(400);

    const goodReq = new Request('http://localhost:3000/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'My ERD',
        isPublic: false,
        schemaJson: sampleSchema,
      }),
    });
    const res = await createProject(goodReq);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.project.title).toBe('My ERD');
    expect(data.project.slug).toMatch(/^[A-Za-z0-9_-]{12}$/);
    expect(data.project.userId).toBeUndefined();
    expect(typeof data.editToken).toBe('string');
    expect(data.editToken.startsWith('et1.')).toBe(true);
  });

  it('enforces editToken capability authorization on anonymous projects and prevents cross-project replay', async () => {
    // Create two anonymous projects
    const resA = await createProject(
      new Request('http://localhost:3000/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Anon Public', isPublic: true, schemaJson: sampleSchema }),
      }),
    );
    const dataA = await resA.json();

    const resB = await createProject(
      new Request('http://localhost:3000/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Anon Private', isPublic: false, schemaJson: sampleSchema }),
      }),
    );
    const dataB = await resB.json();

    const ctxA = { params: Promise.resolve({ slug: dataA.project.slug }) };
    const ctxB = { params: Promise.resolve({ slug: dataB.project.slug }) };

    // Public anonymous project without token: GET -> 200 (canEdit: false), PATCH/DELETE -> 403
    const getAReadOnly = await getProject(new Request(`http://localhost/api/projects/${dataA.project.slug}`), ctxA);
    expect(getAReadOnly.status).toBe(200);
    const bodyAReadOnly = await getAReadOnly.json();
    expect(bodyAReadOnly.canEdit).toBe(false);
    expect(bodyAReadOnly.project.userId).toBeUndefined();

    expect(
      (
        await patchProject(
          new Request(`http://localhost/api/projects/${dataA.project.slug}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: 'Tampered' }),
          }),
          ctxA,
        )
      ).status,
    ).toBe(403);

    // Private anonymous project without token: GET/PATCH/DELETE -> 404
    expect((await getProject(new Request(`http://localhost/api/projects/${dataB.project.slug}`), ctxB)).status).toBe(404);

    // Cross-project token replay (token A used on project B) -> 404
    expect(
      (
        await patchProject(
          new Request(`http://localhost/api/projects/${dataB.project.slug}`, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              'X-Edit-Token': dataA.editToken,
            },
            body: JSON.stringify({ title: 'Replayed' }),
          }),
          ctxB,
        )
      ).status,
    ).toBe(404);

    // Valid X-Edit-Token on project A -> GET canEdit: true, PATCH -> 200, DELETE -> 200
    const getAEditable = await getProject(
      new Request(`http://localhost/api/projects/${dataA.project.slug}`, {
        headers: { 'X-Edit-Token': dataA.editToken },
      }),
      ctxA,
    );
    expect(getAEditable.status).toBe(200);
    expect((await getAEditable.json()).canEdit).toBe(true);

    expect(
      (
        await patchProject(
          new Request(`http://localhost/api/projects/${dataA.project.slug}`, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              'X-Edit-Token': dataA.editToken,
            },
            body: JSON.stringify({ title: 'Updated with Token' }),
          }),
          ctxA,
        )
      ).status,
    ).toBe(200);

    expect(
      (
        await deleteProject(
          new Request(`http://localhost/api/projects/${dataA.project.slug}`, {
            method: 'DELETE',
            headers: { 'X-Edit-Token': dataA.editToken },
          }),
          ctxA,
        )
      ).status,
    ).toBe(200);
  });

  it('prevents IDOR on owned private and public projects in /api/projects/[slug]', async () => {
    store.push({
      id: 'p-private',
      userId: 'owner-uuid',
      title: 'Secret Schema',
      slug: 'secret_slug_1',
      isPublic: false,
      schemaJson: sampleSchema,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    store.push({
      id: 'p-public',
      userId: 'owner-uuid',
      title: 'Public Schema',
      slug: 'public_slug_1',
      isPublic: true,
      schemaJson: sampleSchema,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Attacker (different user or anonymous) tries to read, update, or delete private project -> 404
    mockUserId = 'attacker-uuid';
    const ctxPrivate = { params: Promise.resolve({ slug: 'secret_slug_1' }) };
    expect((await getProject(new Request('http://localhost/api/projects/secret_slug_1'), ctxPrivate)).status).toBe(404);
    expect(
      (
        await patchProject(
          new Request('http://localhost/api/projects/secret_slug_1', {
            method: 'PATCH',
            body: JSON.stringify({ title: 'Hacked' }),
          }),
          ctxPrivate,
        )
      ).status,
    ).toBe(404);
    expect((await deleteProject(new Request('http://localhost/api/projects/secret_slug_1', { method: 'DELETE' }), ctxPrivate)).status).toBe(404);

    // Non-owner can read public project, but CANNOT modify or delete it
    const ctxPublic = { params: Promise.resolve({ slug: 'public_slug_1' }) };
    expect((await getProject(new Request('http://localhost/api/projects/public_slug_1'), ctxPublic)).status).toBe(200);
    expect(
      (
        await patchProject(
          new Request('http://localhost/api/projects/public_slug_1', {
            method: 'PATCH',
            body: JSON.stringify({ title: 'Hacked' }),
          }),
          ctxPublic,
        )
      ).status,
    ).toBe(404);
    expect((await deleteProject(new Request('http://localhost/api/projects/public_slug_1', { method: 'DELETE' }), ctxPublic)).status).toBe(404);

    // Owner CAN read, patch, and delete their own private project
    mockUserId = 'owner-uuid';
    expect((await getProject(new Request('http://localhost/api/projects/secret_slug_1'), ctxPrivate)).status).toBe(200);
    expect(
      (
        await patchProject(
          new Request('http://localhost/api/projects/secret_slug_1', {
            method: 'PATCH',
            body: JSON.stringify({ title: 'Updated by Owner' }),
          }),
          ctxPrivate,
        )
      ).status,
    ).toBe(200);
    expect((await deleteProject(new Request('http://localhost/api/projects/secret_slug_1', { method: 'DELETE' }), ctxPrivate)).status).toBe(200);
  });

  it('rejects invalid/SQLi-like slug parameters with 404 before querying', async () => {
    const ctxBad = { params: Promise.resolve({ slug: "bad' OR '1'='1" }) };
    const res = await getProject(new Request('http://localhost/api/projects/bad'), ctxBad);
    expect(res.status).toBe(404);
  });
});
