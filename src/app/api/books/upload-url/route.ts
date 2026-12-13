import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { invalid, isAuthorized, unauthorized } from "@/lib/auth";
import { saveManifest, signUpload } from "@/lib/storage";
import type { BookManifest } from "@/lib/types";

const maxBytes = 200 * 1024 * 1024;

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) return unauthorized();

  const body: unknown = await request.json();
  if (!body || typeof body !== "object") return invalid("Invalid request body.");

  const { filename, size, contentType } = body as {
    filename?: unknown;
    size?: unknown;
    contentType?: unknown;
  };
  if (
    typeof filename !== "string" ||
    filename.length < 1 ||
    filename.length > 180 ||
    filename.includes("/") ||
    filename.includes("\\")
  ) {
    return invalid("A valid PDF filename is required.");
  }
  if (
    typeof size !== "number" ||
    !Number.isInteger(size) ||
    size < 1 ||
    size > maxBytes
  ) {
    return invalid("PDF size must be between 1 byte and 200 MB.");
  }
  if (contentType !== undefined && contentType !== "application/pdf") {
    return invalid("Only PDF files are supported.");
  }
  if (!filename.toLowerCase().endsWith(".pdf")) {
    return invalid("Only PDF files are supported.");
  }

  const id = randomUUID();
  const now = new Date().toISOString();
  const manifest: BookManifest = {
    id,
    filename,
    status: "uploading",
    createdAt: now,
    updatedAt: now,
    chapters: [],
  };
  await saveManifest(manifest);

  return NextResponse.json({
    id,
    uploadUrl: await signUpload(`books/${id}/source.pdf`),
  });
}
