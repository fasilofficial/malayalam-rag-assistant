import { NextRequest, NextResponse } from "next/server";
import { reindexDocumentById, IngestionError } from "@/lib/ingestion";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const doc = await reindexDocumentById(id);
    return NextResponse.json({ document: doc });
  } catch (err) {
    if (err instanceof IngestionError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: `Re-index failed: ${String(err)}` },
      { status: 500 }
    );
  }
}
