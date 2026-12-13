import { NextRequest, NextResponse } from "next/server";
import { invalid, isAuthorized, unauthorized } from "@/lib/auth";
import { isValidBookId, readManifest, readTextObject } from "@/lib/storage";

export const maxDuration = 60;

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: RouteContext) {
  if (!isAuthorized(request)) return unauthorized();
  const { id } = await params;
  if (!isValidBookId(id)) return invalid("Invalid book identifier.");
  const query = request.nextUrl.searchParams.get("q")?.trim();
  if (!query || query.length > 200) {
    return invalid("Search query must be between 1 and 200 characters.");
  }

  const manifest = await readManifest(id);
  if (!manifest) return invalid("Book not found.", 404);
  if (manifest.status !== "ready") {
    return invalid("This book is not ready to search.", 409);
  }

  const needle = query.toLocaleLowerCase();
  const matches = [];
  for (const chapter of manifest.chapters) {
    if (!chapter.textKey) continue;
    const text = await readTextObject(chapter.textKey);
    const index = text.toLocaleLowerCase().indexOf(needle);
    if (index < 0) continue;

    matches.push({
      chapterId: chapter.id,
      title: chapter.title,
      unit: chapter.unit,
      startPage: chapter.startPage,
      endPage: chapter.endPage,
      snippet: text.slice(Math.max(0, index - 100), index + query.length + 180),
    });
  }
  return NextResponse.json({ query, results: matches });
}
