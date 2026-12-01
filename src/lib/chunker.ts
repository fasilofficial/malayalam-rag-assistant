export interface PageText {
  pageNumber: number | null;
  text: string;
}

export interface TextChunk {
  chunkIndex: number;
  content: string;
  pageNumber: number | null;
}

export function cleanText(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Splits pages into chunks of approximately `chunkSize` whitespace-delimited tokens
 * with `chunkOverlap` token overlap, preserving page numbers.
 */
export function chunkPages(
  pages: PageText[],
  chunkSize = 500,
  chunkOverlap = 100
): TextChunk[] {
  const chunks: TextChunk[] = [];
  let globalIndex = 0;

  for (const page of pages) {
    const cleaned = cleanText(page.text);
    if (!cleaned) continue;

    // Split into words/tokens while keeping newlines as paragraph hints
    const words = cleaned.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    if (words.length <= chunkSize) {
      chunks.push({
        chunkIndex: globalIndex++,
        content: words.join(" "),
        pageNumber: page.pageNumber,
      });
      continue;
    }

    const step = Math.max(1, chunkSize - chunkOverlap);
    let start = 0;

    while (start < words.length) {
      const end = Math.min(words.length, start + chunkSize);
      const slice = words.slice(start, end).join(" ").trim();
      if (slice) {
        chunks.push({
          chunkIndex: globalIndex++,
          content: slice,
          pageNumber: page.pageNumber,
        });
      }
      if (end >= words.length) break;
      start += step;
    }
  }

  return chunks;
}
