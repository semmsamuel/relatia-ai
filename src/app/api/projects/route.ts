import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb, projects } from "@/lib/db";
import { getCurrentUserId } from "@/lib/db/session";
import { newSlug, serializeProject, serializeSummary } from "@/lib/db/projects";
import { buildEditTokensSetCookie, createEditToken } from "@/lib/db/tokens";
import { createProjectSchema } from "@/lib/db/validation";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const userId = await getCurrentUserId(req);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const rows = await getDb()
      .select()
      .from(projects)
      .where(eq(projects.userId, userId))
      .orderBy(desc(projects.updatedAt));
    return NextResponse.json({ projects: rows.map(serializeSummary) });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = createProjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  const userId = await getCurrentUserId(req);
  try {
    const [row] = await getDb()
      .insert(projects)
      .values({
        userId,
        slug: newSlug(),
        title: parsed.data.title ?? "Untitled Schema",
        isPublic: parsed.data.isPublic ?? false,
        schemaJson: parsed.data.schemaJson as never,
      })
      .returning();

    if (userId === null) {
      const editToken = createEditToken(row.id, row.slug);
      const setCookie = await buildEditTokensSetCookie(req, row.slug, editToken);
      return NextResponse.json(
        { project: serializeProject(row), editToken },
        { status: 201, headers: { "Set-Cookie": setCookie } },
      );
    }

    return NextResponse.json({ project: serializeProject(row) }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
