import { NextRequest, NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";

function escapeCsv(val: unknown): string {
  const str = val === null || val === undefined ? "" : String(val);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(req: NextRequest) {
  try {
    const supabase = getSupabase();
    const runId = req.nextUrl.searchParams.get("run_id");

    let query = supabase
      .from("experiment_results")
      .select("*, evaluations(*)")
      .order("created_at", { ascending: true });

    if (runId) {
      query = query.eq("run_id", runId);
    }

    const { data: rows, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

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

    for (const r of (rows || []) as Array<Record<string, unknown>>) {
      const ev = Array.isArray(r.evaluations)
        ? (r.evaluations[0] as Record<string, unknown> | undefined)
        : (r.evaluations as Record<string, unknown> | null);

      let citationsStr = "";
      try {
        const cits = (
          Array.isArray(r.citations_json)
            ? r.citations_json
            : JSON.parse(String(r.citations_json || "[]"))
        ) as Array<{ document_name: string; page_number: number | null }>;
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
        ev?.correctness ?? "",
        ev?.completeness ?? "",
        ev?.relevance ?? "",
        ev?.faithfulness ?? "",
        ev?.malayalam_quality ?? "",
        ev?.clarity ?? "",
        ev?.naturalness ?? "",
        ev?.grammar ?? "",
        ev?.terminology ?? "",
        ev?.citation_accuracy ?? "",
        ev?.hallucination_detected !== undefined
          ? Boolean(ev.hallucination_detected)
          : "",
        ev?.failure_category ?? "",
        ev?.comments ?? "",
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
        "Content-Disposition": `attachment; filename="experiment_results_${
          runId || "all"
        }.csv"`,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to export CSV: ${String(err)}` },
      { status: 500 }
    );
  }
}
