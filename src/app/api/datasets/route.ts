import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import {
  SAMPLE_DATASET_ID,
  SAMPLE_DATASET_QUESTIONS,
} from "@/lib/sampleDataset";

export async function GET() {
  try {
    const supabase = getSupabase();

    const { count } = await supabase
      .from("datasets")
      .select("*", { count: "exact", head: true });

    if (!count || count === 0) {
      await supabase.from("datasets").insert({
        id: SAMPLE_DATASET_ID,
        name: "Sample Template Dataset (ML / Manglish / EN)",
        description:
          "Clearly marked sample template with language variants (Malayalam, Manglish, English). Replace template answers with verified official answers or upload your own ~100-question dataset.",
        is_sample: true,
        question_count: SAMPLE_DATASET_QUESTIONS.length,
        data_json: SAMPLE_DATASET_QUESTIONS,
        created_at: new Date().toISOString(),
      });
    }

    const { data: rows, error } = await supabase
      .from("datasets")
      .select("*")
      .order("is_sample", { ascending: true })
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const datasets = (rows || []).map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      is_sample: Boolean(r.is_sample),
      question_count: r.question_count,
      questions: Array.isArray(r.data_json)
        ? r.data_json
        : JSON.parse(String(r.data_json || "[]")),
      created_at: r.created_at,
    }));

    return NextResponse.json({ datasets });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to list datasets: ${String(err)}` },
      { status: 500 }
    );
  }
}
