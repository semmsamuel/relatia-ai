import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEALTH_TIMEOUT_MS = 3000;

export async function GET() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("DB health check timed out")), HEALTH_TIMEOUT_MS);
    });

    await Promise.race([getDb().execute(sql`SELECT 1`), timeoutPromise]);

    return NextResponse.json(
      { status: "ok", db: "connected" },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    // Intentionally omit raw error message so DATABASE_URL credentials/hosts never leak
    return NextResponse.json(
      { status: "error", db: "disconnected" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}
