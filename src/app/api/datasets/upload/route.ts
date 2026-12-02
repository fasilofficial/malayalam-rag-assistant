import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { getSupabase } from "@/lib/supabase";
import { DatasetQuestion } from "@/lib/types";

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseCsvDataset(csvText: string): DatasetQuestion[] {
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter((l) => l.trim().length > 0);

  if (lines.length < 2) {
    throw new Error(
      "CSV must contain a header row and at least one question row."
    );
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const questions: DatasetQuestion[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = values[idx] || "";
    });

    if (!row.question) continue;

    const expectedFacts = row.expected_facts
      ? row.expected_facts
          .split(";")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    questions.push({
      id: row.id || `Q${String(i).padStart(3, "0")}`,
      group_id: row.group_id || "",
      question: row.question,
      language: row.language || "Malayalam",
      category: row.category || "General",
      reference_answer: row.reference_answer || "",
      expected_facts: expectedFacts,
      source_url: row.source_url || "",
      source_document: row.source_document || "",
      reference_document_id: row.reference_document_id || undefined,
    });
  }

  return questions;
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const nameInput = (formData.get("name") as string) || "";
    const description = (formData.get("description") as string) || "";

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: "Please select a JSON or CSV dataset file." },
        { status: 400 }
      );
    }

    const text = await file.text();
    const ext = file.name.toLowerCase();
    let questions: DatasetQuestion[] = [];

    if (ext.endsWith(".json")) {
      const parsed = JSON.parse(text);
      const arr = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.questions)
        ? parsed.questions
        : null;

      if (!arr) {
        return NextResponse.json(
          {
            error:
              "JSON must be an array of questions or { questions: [...] }.",
          },
          { status: 400 }
        );
      }

      questions = arr
        .filter(
          (q: Record<string, unknown>) =>
            typeof q.question === "string" && q.question.trim()
        )
        .map((q: Record<string, unknown>, idx: number) => ({
          id: String(q.id || `Q${String(idx + 1).padStart(3, "0")}`),
          group_id: q.group_id ? String(q.group_id) : "",
          question: String(q.question).trim(),
          language: String(q.language || "Malayalam"),
          category: String(q.category || "General"),
          reference_answer: String(q.reference_answer || ""),
          expected_facts: Array.isArray(q.expected_facts)
            ? q.expected_facts.map(String)
            : [],
          source_url: String(q.source_url || ""),
          source_document: String(q.source_document || ""),
          reference_document_id: q.reference_document_id
            ? String(q.reference_document_id)
            : undefined,
        }));
    } else if (ext.endsWith(".csv")) {
      questions = parseCsvDataset(text);
    } else {
      return NextResponse.json(
        { error: "Unsupported dataset format. Please upload .json or .csv." },
        { status: 400 }
      );
    }

    if (questions.length === 0) {
      return NextResponse.json(
        { error: "No valid questions found in the uploaded dataset." },
        { status: 400 }
      );
    }

    const supabase = getSupabase();
    const id = crypto.randomUUID();
    const datasetName =
      nameInput.trim() || file.name.replace(/\.(json|csv)$/i, "");
    const createdAt = new Date().toISOString();

    const { error } = await supabase.from("datasets").insert({
      id,
      name: datasetName,
      description: description.trim(),
      is_sample: false,
      question_count: questions.length,
      data_json: questions,
      created_at: createdAt,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(
      {
        dataset: {
          id,
          name: datasetName,
          description: description.trim(),
          is_sample: false,
          question_count: questions.length,
          questions,
          created_at: createdAt,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: `Failed to import dataset: ${
          err instanceof Error ? err.message : String(err)
        }`,
      },
      { status: 400 }
    );
  }
}
