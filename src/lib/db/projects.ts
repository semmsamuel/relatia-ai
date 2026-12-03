import { randomBytes } from "node:crypto";
import type { ProjectRow } from "./schema";
import { verifyEditToken } from "./tokens";

export interface ProjectAuthContext {
  userId: string | null;
  editToken?: string | null;
}

export function newSlug(): string {
  return randomBytes(9).toString("base64url"); // 12 chars, unguessable
}

/**
 * Serializes a project for API responses.
 * Intentionally omits `userId` so owner UUIDs are never disclosed on public or shared projects.
 */
export function serializeProject(p: ProjectRow) {
  return {
    id: p.id,
    title: p.title,
    slug: p.slug,
    isPublic: p.isPublic,
    schemaJson: p.schemaJson,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

export function serializeSummary(p: ProjectRow) {
  return {
    id: p.id,
    title: p.title,
    slug: p.slug,
    isPublic: p.isPublic,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

function normalizeAuth(auth: ProjectAuthContext | string | null): ProjectAuthContext {
  if (auth === null || typeof auth === "string") {
    return { userId: auth, editToken: null };
  }
  return auth;
}

/**
 * Write access check:
 * - Owned projects (`p.userId !== null`): strictly requires authenticated owner (`p.userId === userId`).
 * - Anonymous projects (`p.userId === null`): strictly requires valid HMAC `editToken` bound to `(p.id, p.slug)`.
 */
export function canWrite(p: ProjectRow, auth: ProjectAuthContext | string | null): boolean {
  const { userId, editToken } = normalizeAuth(auth);
  if (p.userId !== null) {
    return userId !== null && p.userId === userId;
  }
  return verifyEditToken(p.id, p.slug, editToken);
}

/**
 * Read access check:
 * - Public projects (`p.isPublic === true`): readable by anyone with the slug.
 * - Private projects (`p.isPublic === false`): readable only by someone with write ownership.
 */
export function canRead(p: ProjectRow, auth: ProjectAuthContext | string | null): boolean {
  return p.isPublic || canWrite(p, auth);
}
