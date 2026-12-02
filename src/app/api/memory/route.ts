import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { getSupabase } from "@/lib/supabase";

export async function GET() {
  try {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("shared_memory")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ notes: data || [] });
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

    const supabase = getSupabase();
    const note = {
      id: crypto.randomUUID(),
      content,
      created_at: new Date().toISOString(),
    };

    const { error } = await supabase.from("shared_memory").insert(note);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ note }, { status: 201 });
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
    const supabase = getSupabase();

    if (id) {
      await supabase.from("shared_memory").delete().eq("id", id);
    } else {
      await supabase.from("shared_memory").delete().neq("id", "");
    }

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to delete shared memory: ${String(err)}` },
      { status: 500 }
    );
  }
}
