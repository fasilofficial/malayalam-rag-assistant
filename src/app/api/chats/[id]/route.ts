import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const db = getDb();

    const chat = db.prepare("SELECT * FROM chats WHERE id = ?").get(id);
    if (!chat) {
      return NextResponse.json({ error: "Chat not found." }, { status: 404 });
    }

    const rows = db
      .prepare(
        "SELECT * FROM chat_messages WHERE chat_id = ? ORDER BY created_at ASC"
      )
      .all(id) as Array<Record<string, unknown>>;

    const messages = rows.map((r) => ({
      id: r.id,
      role: r.role,
      content: r.content,
      mode: r.mode || undefined,
      detected_language: r.detected_language || undefined,
      response_language: r.response_language || undefined,
      sources: JSON.parse(String(r.sources_json || "[]")),
      latency_ms: r.latency_ms ?? undefined,
      error: r.error || undefined,
    }));

    return NextResponse.json({ chat, messages });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to load chat: ${String(err)}` },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const clearOnly = req.nextUrl.searchParams.get("clear") === "true";
    const db = getDb();

    if (clearOnly) {
      db.prepare("DELETE FROM chat_messages WHERE chat_id = ?").run(id);
      db.prepare(
        "UPDATE chats SET title = 'New Chat', updated_at = ? WHERE id = ?"
      ).run(new Date().toISOString(), id);
      return NextResponse.json({ cleared: true, id });
    }

    db.prepare("DELETE FROM chats WHERE id = ?").run(id);
    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to delete chat: ${String(err)}` },
      { status: 500 }
    );
  }
}
