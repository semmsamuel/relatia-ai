import { createHmac, timingSafeEqual } from "node:crypto";
import { decode } from "next-auth/jwt";
import { getAuthSecret, readRequestCookies } from "./tokens";

export const SESSION_COOKIE_NAME = "relatia_session";
const NEXTAUTH_COOKIE_NAMES = [
  "__Secure-next-auth.session-token",
  "next-auth.session-token",
] as const;

const SAFE_USER_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const DEFAULT_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

interface SessionPayload {
  sub: string;
  iat: number;
  exp: number;
}

function signPayload(payloadB64: string): string {
  return createHmac("sha256", getAuthSecret())
    .update(`relatia:session:v1:${payloadB64}`)
    .digest("base64url");
}

/**
 * Creates an HMAC-SHA256 signed session cookie token for a verified user ID.
 */
export function createSessionToken(
  userId: string,
  ttlSeconds: number = DEFAULT_SESSION_TTL_SECONDS,
): string {
  if (!SAFE_USER_ID_RE.test(userId)) {
    throw new Error("Invalid userId format");
  }
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    sub: userId,
    iat: now,
    exp: now + Math.max(1, Math.floor(ttlSeconds)),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sigB64 = signPayload(payloadB64);
  return `s1.${payloadB64}.${sigB64}`;
}

/**
 * Verifies an HMAC-SHA256 signed session cookie token in constant time.
 */
export function verifySessionToken(token: string | null | undefined): string | null {
  if (typeof token !== "string" || token.length < 16 || token.length > 1024) {
    return null;
  }
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "s1") return null;
  const [, payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = signPayload(payloadB64);
  const a = Buffer.from(sigB64, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as Partial<SessionPayload>;
    const now = Math.floor(Date.now() / 1000);
    if (typeof parsed.sub !== "string" || !SAFE_USER_ID_RE.test(parsed.sub)) return null;
    if (typeof parsed.exp !== "number" || !Number.isFinite(parsed.exp) || parsed.exp <= now) {
      return null;
    }
    return parsed.sub;
  } catch {
    return null;
  }
}

export function buildSessionSetCookie(
  userId: string,
  ttlSeconds: number = DEFAULT_SESSION_TTL_SECONDS,
): string {
  const token = createSessionToken(userId, ttlSeconds);
  const secureAttr = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.max(1, Math.floor(ttlSeconds))}${secureAttr}`;
}

export function buildClearSessionCookie(): string {
  const secureAttr = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureAttr}`;
}

/**
 * Resolves the authenticated user's ID from either:
 * 1. NextAuth.js encrypted JWT session cookie (`next-auth.session-token` / `__Secure-...`)
 * 2. Relatia HMAC-SHA256 signed HttpOnly session cookie (`relatia_session`)
 * Never trusts unsigned headers or client-controlled parameters.
 */
export async function getCurrentUserId(req?: Request): Promise<string | null> {
  const cookieMap = await readRequestCookies(req);

  const signedCookie = cookieMap[SESSION_COOKIE_NAME];
  if (signedCookie) {
    const verifiedUserId = verifySessionToken(signedCookie);
    if (verifiedUserId) return verifiedUserId;
  }

  const secret = getAuthSecret();
  for (const cookieName of NEXTAUTH_COOKIE_NAMES) {
    const rawJwt = cookieMap[cookieName];
    if (!rawJwt) continue;
    try {
      const decoded = await decode({ token: rawJwt, secret });
      if (!decoded) continue;
      if (typeof decoded.exp === "number" && decoded.exp <= Math.floor(Date.now() / 1000)) {
        continue;
      }
      const candidate =
        typeof (decoded as { userId?: unknown }).userId === "string"
          ? ((decoded as { userId: string }).userId)
          : typeof decoded.sub === "string"
            ? decoded.sub
            : null;
      if (candidate && SAFE_USER_ID_RE.test(candidate)) {
        return candidate;
      }
    } catch {
      // Invalid or expired JWT — continue checking remaining cookies
    }
  }

  return null;
}
