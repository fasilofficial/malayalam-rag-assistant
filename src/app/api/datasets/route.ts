import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  SAMPLE_DATASET_ID,
  SAMPLE_DATASET_QUESTIONS,
} from "@/lib/sampleDataset";

export async function GET() {
  try {
    const db = getDb();

    const countRow = db
      .prepare("SELECT COUNT(*) as count FROM datasets")
      .get() as { count: number };

    if (!countRow || countRow.count === 0) {
      db.prepare(
        `INSERT INTO datasets (id, name, description, is_sample, question_count, data_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        SAMPLE_DATASET_ID,
        "Sample Template Dataset (ML / Manglish / EN)",
        "Clearly marked sample template with language variants (Malayalam, Manglish, English). Replace template answers with verified official answers or upload your own ~100-question dataset.",
        1,
        SAMPLE_DATASET_QUESTIONS.length,
        JSON.stringify(SAMPLE_DATASET_QUESTIONS),
        new Date().toISOString()
      );
    }

    const rows = db
      .prepare("SELECT * FROM datasets ORDER BY is_sample ASC, created_at DESC")
      .all() as Array<{
      id: string;
      name: string;
      description: string;
      is_sample: number;
      question_count: number;
      data_json: string;
      created_at: string;
    }>;

    const datasets = rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      is_sample: Boolean(r.is_sample),
      question_count: r.question_count,
      questions: JSON.parse(r.data_json),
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
