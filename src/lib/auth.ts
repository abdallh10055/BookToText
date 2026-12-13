import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

export function isAuthorized(request: NextRequest) {
  const expected = process.env.API_ACCESS_TOKEN;
  if (!expected) {
    throw new Error("API_ACCESS_TOKEN is not configured.");
  }

  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!supplied) return false;
  const actualBytes = Buffer.from(supplied);
  const expectedBytes = Buffer.from(expected);
  if (actualBytes.length !== expectedBytes.length) return false;
  return timingSafeEqual(actualBytes, expectedBytes);
}

export function unauthorized() {
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

export function invalid(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}
