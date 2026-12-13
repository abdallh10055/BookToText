import { NextRequest, NextResponse } from "next/server";
import { invalid, isAuthorized, unauthorized } from "@/lib/auth";
import { isValidBookId, readManifest, saveManifest } from "@/lib/storage";

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) return unauthorized();
  const body: unknown = await request.json();
  if (!body || typeof body !== "object") return invalid("Invalid request body.");
  const { bookId, error } = body as { bookId?: unknown; error?: unknown };
  if (typeof bookId !== "string" || !isValidBookId(bookId)) {
    return invalid("A valid book identifier is required.");
  }
  if (typeof error !== "string" || error.length < 1 || error.length > 500) {
    return invalid("A failure message is required.");
  }

  const manifest = await readManifest(bookId);
  if (!manifest) return invalid("Book not found.", 404);
  if (manifest.status === "ready") {
    return invalid("A completed book cannot be marked as failed.", 409);
  }
  manifest.status = "failed";
  manifest.error = error;
  await saveManifest(manifest);
  return NextResponse.json({ id: bookId, status: "failed" });
}
