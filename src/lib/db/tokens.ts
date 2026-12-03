import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const EDIT_TOKEN_HEADER = "x-edit-token";
export const EDIT_TOKENS_COOKIE_NAME = "relatia_edit_tokens";
const MAX_COOKIE_TOKENS = 25;

const globalForSecret = globalThis as unknown as { __relatiaAuthSecret?: string };

/**
 * Resolves the server signing secret from NEXTAUTH_SECRET / AUTH_SECRET.
 * Falls back to a per-process 256-bit CSPRNG secret when unset so builds/dev/E2E
 * never use a predictable hardcoded string and never leak anything to clients.
 */
export function getAuthSecret(): string {
  const envSecret = process.env.NEXTAUTH_SECRET?.trim() || process.env.AUTH_SECRET?.trim();
  if (envSecret) return envSecret;
  if (!globalForSecret.__relatiaAuthSecret) {
    globalForSecret.__relatiaAuthSecret = randomBytes(32).toString("hex");
  }
  return globalForSecret.__relatiaAuthSecret;
}

export function parseCookieHeader(rawCookie: string | null | undefined): Record<string, string> {
  if (!rawCookie) return {};
  const map: Record<string, string> = {};
  for (const part of rawCookie.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      map[key] = decodeURIComponent(rawVal);
    } catch {
      map[key] = rawVal;
    }
  }
  return map;
}

export async function readRequestCookies(req?: Request): Promise<Record<string, string>> {
  if (req) {
    return parseCookieHeader(req.headers.get("cookie"));
  }
  try {
    const store = await cookies();
    const map: Record<string, string> = {};
    for (const c of store.getAll()) {
      map[c.name] = c.value;
    }
    return map;
  } catch {
    return {};
  }
}

/**
 * Generates an unforgeable HMAC-SHA256 edit capability token bound to (projectId, slug).
 */
export function createEditToken(projectId: string, slug: string): string {
  const mac = createHmac("sha256", getAuthSecret())
    .update(`relatia:edit:v1:${projectId}:${slug}`)
    .digest("base64url");
  return `et1.${mac}`;
}

/**
 * Constant-time verification of an anonymous project's edit capability token.
 */
export function verifyEditToken(
  projectId: string,
  slug: string,
  candidate: string | null | undefined,
): boolean {
  if (typeof candidate !== "string" || candidate.length < 16 || candidate.length > 128) {
    return false;
  }
  if (!candidate.startsWith("et1.")) return false;
  const expected = createEditToken(projectId, slug);
  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

function parseEditTokenJar(rawValue: string | undefined): Record<string, string> {
  if (!rawValue) return {};
  try {
    const decoded = Buffer.from(rawValue, "base64url").toString("utf8");
    const parsed = JSON.parse(decoded) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof k === "string" && typeof v === "string" && k.length <= 64 && v.length <= 128) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Extracts edit token from `X-Edit-Token` header, optional request body field,
 * or the HttpOnly `relatia_edit_tokens` cookie jar (never from URL query params).
 */
export async function extractEditToken(
  req: Request | undefined,
  slug: string,
  bodyEditToken?: string,
): Promise<string | null> {
  const headerToken = req?.headers.get(EDIT_TOKEN_HEADER)?.trim();
  if (headerToken) return headerToken;
  if (typeof bodyEditToken === "string" && bodyEditToken.trim()) {
    return bodyEditToken.trim();
  }
  const cookieMap = await readRequestCookies(req);
  const jar = parseEditTokenJar(cookieMap[EDIT_TOKENS_COOKIE_NAME]);
  return jar[slug] ?? null;
}

/**
 * Builds Set-Cookie header value storing the newly created anonymous project's editToken
 * in an HttpOnly SameSite=Lax cookie jar so browser sessions retain ownership seamlessly.
 */
export async function buildEditTokensSetCookie(
  req: Request | undefined,
  slug: string,
  editToken: string,
): Promise<string> {
  const cookieMap = await readRequestCookies(req);
  const existing = parseEditTokenJar(cookieMap[EDIT_TOKENS_COOKIE_NAME]);
  delete existing[slug];
  const entries = [...Object.entries(existing), [slug, editToken] as const].slice(-MAX_COOKIE_TOKENS);
  const nextJar = Object.fromEntries(entries);
  const encoded = Buffer.from(JSON.stringify(nextJar), "utf8").toString("base64url");
  const secureAttr = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${EDIT_TOKENS_COOKIE_NAME}=${encoded}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}${secureAttr}`;
}
