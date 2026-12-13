import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { invalid, isAuthorized, unauthorized } from "@/lib/auth";
import { saveManifest, uploadBinary } from "@/lib/storage";
import type { BookManifest } from "@/lib/types";

const maxBytes = 25 * 1024 * 1024;

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) return unauthorized();
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return invalid("A PDF file is required.");
  const filename = file.name;
  const size = file.size;
  const contentType = file.type;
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
    return invalid("PDF size must be between 1 byte and 25 MB.");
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
  await uploadBinary(
    `library/${id}/source.pdf`,
    Buffer.from(await file.arrayBuffer()),
    `Upload source PDF ${filename}`,
  );

  return NextResponse.json({
    id,
    status: "uploaded",
  });
}
