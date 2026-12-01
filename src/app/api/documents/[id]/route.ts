import { NextRequest, NextResponse } from "next/server";
import { deleteDocumentById } from "@/lib/ingestion";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const deleted = deleteDocumentById(id);

    if (!deleted) {
      return NextResponse.json(
        { error: "Document not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to delete document: ${String(err)}` },
      { status: 500 }
    );
  }
}
