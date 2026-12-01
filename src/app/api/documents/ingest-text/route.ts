import { NextRequest, NextResponse } from "next/server";
import { ingestPastedText, IngestionError } from "@/lib/ingestion";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const text = typeof body.text === "string" ? body.text : "";
    const name = typeof body.name === "string" ? body.name : "";

    const doc = await ingestPastedText({
      text,
      name,
      department: typeof body.department === "string" ? body.department : "",
      category: typeof body.category === "string" ? body.category : "",
      sourceUrl: typeof body.source_url === "string" ? body.source_url : "",
      language:
        typeof body.language === "string" ? body.language : "Malayalam/English",
    });

    return NextResponse.json({ document: doc }, { status: 201 });
  } catch (err) {
    if (err instanceof IngestionError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: `Text ingestion failed: ${String(err)}` },
      { status: 500 }
    );
  }
}
