import { NextRequest, NextResponse } from "next/server";
import { invalid, isAuthorized, unauthorized } from "@/lib/auth";
import {
  deleteObject,
  downloadUrl,
  isValidBookId,
  readManifest,
  saveManifest,
} from "@/lib/storage";

type RouteContext = {
  params: Promise<{ id: string; chapterId: string }>;
};

export async function GET(request: NextRequest, { params }: RouteContext) {
  if (!isAuthorized(request)) return unauthorized();
  const { id, chapterId } = await params;
  if (!isValidBookId(id)) return invalid("Invalid book identifier.");
  const kind = request.nextUrl.searchParams.get("kind") ?? "pdf";
  const manifest = await readManifest(id);
  if (!manifest) return invalid("Book not found.", 404);
  if (manifest.status !== "ready" && chapterId !== "source") {
    return invalid("This book is not ready to download.", 409);
  }

  let key: string | null | undefined;
  if (chapterId === "source" || chapterId === "bookmarked") {
    const available =
      chapterId === "source"
        ? manifest.sourceAvailable !== false
        : manifest.bookmarkedAvailable === true;
    key =
      kind === "pdf" && available
        ? `library/${id}/${chapterId === "source" ? "source.pdf" : "bookmarked.pdf"}`
        : null;
  } else {
    const chapter = manifest.chapters.find((entry) => entry.id === chapterId);
    key =
      kind === "pdf"
        ? chapter?.pdfKey
        : kind === "text"
          ? chapter?.textKey
          : null;
  }

  if (!key) return invalid("File not found.", 404);
  const url = await downloadUrl(key);
  if (!url) return invalid("File not found.", 404);
  return NextResponse.json({ url });
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  if (!isAuthorized(request)) return unauthorized();
  const { id, chapterId } = await params;
  if (!isValidBookId(id)) return invalid("Invalid book identifier.");
  const kind = request.nextUrl.searchParams.get("kind");
  if (kind !== "pdf" && kind !== "text") {
    return invalid("File kind must be pdf or text.");
  }
  const manifest = await readManifest(id);
  if (!manifest) return invalid("Book not found.", 404);
  if (manifest.status === "queued" || manifest.status === "processing") {
    return invalid("Files cannot be deleted while the book is being processed.", 409);
  }

  if (chapterId === "source" || chapterId === "bookmarked") {
    if (kind !== "pdf") return invalid("Only PDF files exist for this item.", 404);
    if (
      chapterId === "source"
        ? manifest.sourceAvailable === false
        : manifest.bookmarkedAvailable !== true
    ) {
      return invalid("File not found.", 404);
    }
    await deleteObject(`library/${id}/${chapterId === "source" ? "source.pdf" : "bookmarked.pdf"}`);
    if (chapterId === "source") manifest.sourceAvailable = false;
    else manifest.bookmarkedAvailable = false;
    await saveManifest(manifest);
  } else {
    const chapter = manifest.chapters.find((entry) => entry.id === chapterId);
    if (!chapter) return invalid("File not found.", 404);
    const key = kind === "pdf" ? chapter.pdfKey : chapter.textKey;
    if (!key) return invalid("File not found.", 404);
    await deleteObject(key);
    if (kind === "pdf") chapter.pdfKey = undefined;
    else chapter.textKey = undefined;
    await saveManifest(manifest);
  }
  return NextResponse.json({ deleted: true });
}
