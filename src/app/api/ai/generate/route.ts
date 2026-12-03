import { NextResponse } from "next/server";
import { generateSchema } from "@/lib/ai";
import { generateSchemaBody } from "@/lib/db/validation";

export const runtime = "nodejs"; // server-only: GEMINI_API_KEY never reaches the client

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = generateSchemaBody.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  try {
    const result = await generateSchema({
      prompt: parsed.data.prompt,
      currentSchema: parsed.data.currentSchema ?? { tables: [], relations: [] },
    } as never);
    return NextResponse.json(result);
  } catch (e) {
    const code = e && typeof e === "object" && "code" in e ? (e as { code?: unknown }).code : undefined;
    if (code === "INVALID_INPUT") {
      return NextResponse.json({ error: "Invalid prompt or schema input" }, { status: 400 });
    }
    console.error("[ai/generate]", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "Failed to generate schema" }, { status: 500 });
  }
}
