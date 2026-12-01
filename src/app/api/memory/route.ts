import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { getDb } from "@/lib/db";

export async function GET() {
  try {
    const db = getDb();
    const notes = db
      .prepare("SELECT * FROM shared_memory ORDER BY created_at DESC")
      .all();
    return NextResponse.json({ notes });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to load shared memory: ${String(err)}` },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const content =
      typeof body.content === "string" ? body.content.trim() : "";

    if (!content) {
      return NextResponse.json(
        { error: "Memory note cannot be empty." },
        { status: 400 }
      );
    }

    const db = getDb();
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();

    db.prepare(
      "INSERT INTO shared_memory (id, content, created_at) VALUES (?, ?, ?)"
    ).run(id, content, createdAt);

    return NextResponse.json(
      { note: { id, content, created_at: createdAt } },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to save shared memory: ${String(err)}` },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get("id");
    const db = getDb();

    if (id) {
      db.prepare("DELETE FROM shared_memory WHERE id = ?").run(id);
    } else {
      db.prepare("DELETE FROM shared_memory").run();
    }

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to delete shared memory: ${String(err)}` },
      { status: 500 }
    );
  }
}
