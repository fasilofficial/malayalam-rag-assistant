import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET() {
  try {
    const db = getDb();
    const docs = db
      .prepare("SELECT * FROM documents ORDER BY created_at DESC")
      .all();
    return NextResponse.json({ documents: docs });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to list documents: ${String(err)}` },
      { status: 500 }
    );
  }
}
