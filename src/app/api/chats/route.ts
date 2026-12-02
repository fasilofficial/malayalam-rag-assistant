import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { getSupabase } from "@/lib/supabase";

export async function GET() {
  try {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("chats")
      .select("*")
      .order("updated_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    let chats = data || [];
    if (chats.length === 0) {
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const newChat = {
        id,
        title: "New Chat",
        created_at: now,
        updated_at: now,
      };
      await supabase.from("chats").insert(newChat);
      chats = [newChat];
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

    const supabase = getSupabase();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const chat = { id, title, created_at: now, updated_at: now };

    const { error } = await supabase.from("chats").insert(chat);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ chat }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to create chat: ${String(err)}` },
      { status: 500 }
    );
  }
}
