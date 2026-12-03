import NextAuth from "next-auth";
import { getAuthOptions } from "@/lib/db/auth";

export const runtime = "nodejs";

function handler(req: Request, ctx: unknown) {
  // Lazy per-request initialization so secrets & providers are read at runtime, not build time
  const nextAuthHandler = NextAuth(getAuthOptions()) as (r: Request, c: unknown) => Promise<Response>;
  return nextAuthHandler(req, ctx);
}

export { handler as GET, handler as POST };
