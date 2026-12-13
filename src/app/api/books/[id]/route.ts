import { NextRequest, NextResponse } from "next/server";
import { invalid, isAuthorized, unauthorized } from "@/lib/auth";
import { deleteBookObjects, isValidBookId, readManifest } from "@/lib/storage";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: RouteContext) {
  if (!isAuthorized(request)) return unauthorized();
  const { id } = await params;
  if (!isValidBookId(id)) return invalid("Invalid book identifier.");
  const manifest = await readManifest(id);
  if (!manifest) return invalid("Book not found.", 404);
  return NextResponse.json({ book: manifest });
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  if (!isAuthorized(request)) return unauthorized();
  const { id } = await params;
  if (!isValidBookId(id)) return invalid("Invalid book identifier.");
  const manifest = await readManifest(id);
  if (!manifest) return invalid("Book not found.", 404);
  if (manifest.status === "queued" || manifest.status === "processing") {
    return invalid("A book cannot be deleted while it is being processed.", 409);
  }
  await deleteBookObjects(id);
  return NextResponse.json({ deleted: true });
}
