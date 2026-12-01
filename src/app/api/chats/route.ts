import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { getDb } from "@/lib/db";

export async function GET() {
  try {
    const db = getDb();
    let chats = db
      .prepare("SELECT * FROM chats ORDER BY updated_at DESC")
      .all() as Array<{
      id: string;
      title: string;
      created_at: string;
      updated_at: string;
    }>;

    if (chats.length === 0) {
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      db.prepare(
        "INSERT INTO chats (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)"
      ).run(id, "New Chat", now, now);
      chats = [{ id, title: "New Chat", created_at: now, updated_at: now }];
    }

    return NextResponse.json({ chats });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to list chats: ${String(err)}` },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const title =
      typeof body.title === "string" && body.title.trim()
        ? body.title.trim().slice(0, 80)
        : "New Chat";

    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(
      "INSERT INTO chats (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)"
    ).run(id, title, now, now);

    return NextResponse.json(
      { chat: { id, title, created_at: now, updated_at: now } },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to create chat: ${String(err)}` },
      { status: 500 }
    );
  }
}
