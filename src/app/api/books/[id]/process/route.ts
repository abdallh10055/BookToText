import { NextRequest, NextResponse } from "next/server";
import { invalid, isAuthorized, unauthorized } from "@/lib/auth";
import { isValidBookId, objectExists, readManifest, saveManifest } from "@/lib/storage";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: RouteContext) {
  if (!isAuthorized(request)) return unauthorized();
  const { id } = await params;
  if (!isValidBookId(id)) return invalid("Invalid book identifier.");
  const manifest = await readManifest(id);
  if (!manifest) return invalid("Book not found.", 404);
  if (manifest.status === "queued" || manifest.status === "processing") {
    return invalid("This book is already being processed.", 409);
  }
  if (!(await objectExists(`library/${id}/source.pdf`))) {
    return invalid("The uploaded PDF was not found.", 409);
  }

  const token = process.env.GITHUB_ACTIONS_TOKEN;
  const repository = process.env.GITHUB_REPOSITORY;
  const ref = process.env.GITHUB_ACTIONS_REF ?? "main";
  if (!token || !repository || !/^[^/]+\/[^/]+$/.test(repository)) {
    throw new Error("GitHub Actions dispatch is not configured.");
  }

  manifest.status = "queued";
  manifest.error = undefined;
  await saveManifest(manifest);

  let response: Response;
  try {
    response = await fetch(
      `https://api.github.com/repos/${repository}/actions/workflows/process-book.yml/dispatches`,
      {
        method: "POST",
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ref, inputs: { book_id: id } }),
      },
    );
  } catch (error) {
    manifest.status = "failed";
    manifest.error = "Unable to contact GitHub Actions.";
    await saveManifest(manifest);
    throw error;
  }

  if (!response.ok) {
    manifest.status = "failed";
    manifest.error = `GitHub Actions rejected the job (${response.status}).`;
    await saveManifest(manifest);
    return NextResponse.json({ error: manifest.error }, { status: 502 });
  }

  return NextResponse.json({ id, status: "queued" }, { status: 202 });
}
