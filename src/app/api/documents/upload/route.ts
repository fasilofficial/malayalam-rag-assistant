import { NextRequest, NextResponse } from "next/server";
import { ingestUploadedFile, IngestionError } from "@/lib/ingestion";

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: "Please select a PDF or TXT file to upload." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const doc = await ingestUploadedFile({
      fileBuffer: buffer,
      originalFilename: file.name,
      name: (formData.get("name") as string) || file.name,
      department: (formData.get("department") as string) || "",
      category: (formData.get("category") as string) || "",
      sourceUrl: (formData.get("source_url") as string) || "",
      language: (formData.get("language") as string) || "Malayalam/English",
    });

    return NextResponse.json({ document: doc }, { status: 201 });
  } catch (err) {
    if (err instanceof IngestionError) {
      return NextResponse.json({ error: err.message }, { status: err.statusCode });
    }
    return NextResponse.json(
      { error: `Document upload failed: ${String(err)}` },
      { status: 500 }
    );
  }
}
