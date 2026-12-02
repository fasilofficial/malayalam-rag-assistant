import { NextRequest, NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const supabase = getSupabase();

    const { data: chat, error: chatErr } = await supabase
      .from("chats")
      .select("*")
      .eq("id", id)
      .single();

    if (chatErr || !chat) {
      return NextResponse.json({ error: "Chat not found." }, { status: 404 });
    }

    const { data: rows, error: msgErr } = await supabase
      .from("chat_messages")
      .select("*")
      .eq("chat_id", id)
      .order("created_at", { ascending: true });

    if (msgErr) {
      return NextResponse.json({ error: msgErr.message }, { status: 500 });
    }

    const messages = (rows || []).map((r) => ({
      id: r.id,
      role: r.role,
      content: r.content,
      mode: r.mode || undefined,
      detected_language: r.detected_language || undefined,
      response_language: r.response_language || undefined,
      sources: Array.isArray(r.sources_json)
        ? r.sources_json
        : JSON.parse(String(r.sources_json || "[]")),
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
    const supabase = getSupabase();

    if (clearOnly) {
      await supabase.from("chat_messages").delete().eq("chat_id", id);
      await supabase
        .from("chats")
        .update({ title: "New Chat", updated_at: new Date().toISOString() })
        .eq("id", id);
      return NextResponse.json({ cleared: true, id });
    }

    await supabase.from("chats").delete().eq("id", id);
    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to delete chat: ${String(err)}` },
      { status: 500 }
    );
  }
}
