import { NextRequest, NextResponse } from "next/server";
import { ingestWebpageUrl, IngestionError } from "@/lib/ingestion";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const url = typeof body.url === "string" ? body.url.trim() : "";

    if (!url) {
      return NextResponse.json(
        { error: "Please provide a valid webpage URL." },
        { status: 400 }
      );
    }

    const doc = await ingestWebpageUrl({
      url,
      name: typeof body.name === "string" ? body.name : undefined,
      department: typeof body.department === "string" ? body.department : "",
      category: typeof body.category === "string" ? body.category : "",
      language:
        typeof body.language === "string" ? body.language : "Malayalam/English",
    });

    return NextResponse.json({ document: doc }, { status: 201 });
  } catch (err) {
    if (err instanceof IngestionError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: `URL ingestion failed: ${String(err)}` },
      { status: 500 }
    );
  }
}
