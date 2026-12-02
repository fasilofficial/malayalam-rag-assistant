import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";

export async function GET() {
  try {
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from("documents")
      .select(
        "id, name, department, category, source_url, language, doc_type, file_path, status, chunk_count, error_message, created_at"
      )
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ documents: data || [] });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to list documents: ${String(err)}` },
      { status: 500 }
    );
  }
}
