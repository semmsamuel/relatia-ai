import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb, projects } from "@/lib/db";
import { getCurrentUserId } from "@/lib/db/session";
import { canRead, canWrite, serializeProject } from "@/lib/db/projects";
import { extractEditToken } from "@/lib/db/tokens";
import { deleteProjectBodySchema, patchProjectSchema, slugParam } from "@/lib/db/validation";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ slug: string }> };

const notFound = () => NextResponse.json({ error: "Project not found" }, { status: 404 });
const forbidden = () =>
  NextResponse.json({ error: "Forbidden: valid edit token required" }, { status: 403 });
const serverError = () => NextResponse.json({ error: "Internal server error" }, { status: 500 });

async function load(ctx: Ctx) {
  const { slug } = await ctx.params;
  if (!slugParam.safeParse(slug).success) return null;
  const [row] = await getDb().select().from(projects).where(eq(projects.slug, slug)).limit(1);
  return row ?? null;
}

export async function GET(req: Request, ctx: Ctx) {
  try {
    const row = await load(ctx);
    if (!row) return notFound();
    const [userId, editToken] = await Promise.all([
      getCurrentUserId(req),
      extractEditToken(req, row.slug),
    ]);
    const auth = { userId, editToken };
    if (!canRead(row, auth)) return notFound();
    return NextResponse.json({
      project: serializeProject(row),
      canEdit: canWrite(row, auth),
    });
  } catch {
    return serverError();
  }
}

export async function PATCH(req: Request, ctx: Ctx) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = patchProjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  try {
    const row = await load(ctx);
    if (!row) return notFound();
    const [userId, editToken] = await Promise.all([
      getCurrentUserId(req),
      extractEditToken(req, row.slug, parsed.data.editToken),
    ]);
    if (!canWrite(row, { userId, editToken })) {
      return row.userId === null && row.isPublic ? forbidden() : notFound();
    }
    const [updated] = await getDb()
      .update(projects)
      .set({
        ...(parsed.data.title !== undefined && { title: parsed.data.title }),
        ...(parsed.data.isPublic !== undefined && { isPublic: parsed.data.isPublic }),
        ...(parsed.data.schemaJson !== undefined && { schemaJson: parsed.data.schemaJson as never }),
        updatedAt: new Date(),
      })
      .where(eq(projects.id, row.id))
      .returning();
    return NextResponse.json({ project: serializeProject(updated) });
  } catch {
    return serverError();
  }
}

export async function DELETE(req: Request, ctx: Ctx) {
  let bodyEditToken: string | undefined;
  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      const raw = await req.json();
      const parsed = deleteProjectBodySchema.safeParse(raw);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message ?? "Invalid input" },
          { status: 400 },
        );
      }
      bodyEditToken = parsed.data.editToken;
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
  }

  try {
    const row = await load(ctx);
    if (!row) return notFound();
    const [userId, editToken] = await Promise.all([
      getCurrentUserId(req),
      extractEditToken(req, row.slug, bodyEditToken),
    ]);
    if (!canWrite(row, { userId, editToken })) {
      return row.userId === null && row.isPublic ? forbidden() : notFound();
    }
    await getDb().delete(projects).where(eq(projects.id, row.id));
    return NextResponse.json({ deleted: true });
  } catch {
    return serverError();
  }
}
