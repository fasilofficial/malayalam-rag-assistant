import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

function escapeCsv(val: unknown): string {
  const str = val === null || val === undefined ? "" : String(val);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(req: NextRequest) {
  try {
    const db = getDb();
    const runId = req.nextUrl.searchParams.get("run_id");

    const query = runId
      ? `SELECT r.*, e.correctness, e.completeness, e.relevance, e.faithfulness, e.malayalam_quality,
                e.clarity, e.naturalness, e.grammar, e.terminology,
                e.citation_accuracy, e.hallucination_detected, e.failure_category, e.comments
         FROM experiment_results r
         LEFT JOIN evaluations e ON e.result_id = r.id
         WHERE r.run_id = ?
         ORDER BY r.created_at ASC`
      : `SELECT r.*, e.correctness, e.completeness, e.relevance, e.faithfulness, e.malayalam_quality,
                e.clarity, e.naturalness, e.grammar, e.terminology,
                e.citation_accuracy, e.hallucination_detected, e.failure_category, e.comments
         FROM experiment_results r
         LEFT JOIN evaluations e ON e.result_id = r.id
         ORDER BY r.created_at ASC`;

    const rows = (
      runId ? db.prepare(query).all(runId) : db.prepare(query).all()
    ) as Array<Record<string, unknown>>;

    const headers = [
      "run_id",
      "question_id",
      "group_id",
      "mode",
      "language",
      "category",
      "question",
      "reference_answer",
      "generated_answer",
      "citations",
      "response_time_ms",
      "error_status",
      "correctness",
      "completeness",
      "relevance",
      "faithfulness",
      "malayalam_quality",
      "clarity",
      "naturalness",
      "grammar",
      "terminology",
      "citation_accuracy",
      "hallucination_detected",
      "failure_category",
      "comments",
      "created_at",
    ];

    const lines = [headers.join(",")];

    for (const r of rows) {
      let citationsStr = "";
      try {
        const cits = JSON.parse(String(r.citations_json || "[]")) as Array<{
          document_name: string;
          page_number: number | null;
        }>;
        citationsStr = cits
          .map(
            (c) =>
              `${c.document_name}${c.page_number ? ` (p.${c.page_number})` : ""}`
          )
          .join("; ");
      } catch {
        citationsStr = "";
      }

      const line = [
        r.run_id,
        r.question_id,
        r.group_id,
        r.mode,
        r.language,
        r.category,
        r.question,
        r.reference_answer,
        r.generated_answer,
        citationsStr,
        r.response_time_ms,
        r.error_status,
        r.correctness,
        r.completeness,
        r.relevance,
        r.faithfulness,
        r.malayalam_quality,
        r.clarity,
        r.naturalness,
        r.grammar,
        r.terminology,
        r.citation_accuracy,
        r.hallucination_detected !== null && r.hallucination_detected !== undefined
          ? Boolean(r.hallucination_detected)
          : "",
        r.failure_category,
        r.comments,
        r.created_at,
      ]
        .map(escapeCsv)
        .join(",");

      lines.push(line);
    }

    const csv = lines.join("\n");
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="experiment_results_${runId || "all"}.csv"`,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to export CSV: ${String(err)}` },
      { status: 500 }
    );
  }
}
