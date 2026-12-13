import type { BookManifest } from "@/lib/types";

function getConfig() {
  const token = process.env.GITHUB_ACTIONS_TOKEN;
  const repository = process.env.GITHUB_REPOSITORY;
  const ref = process.env.GITHUB_ACTIONS_REF ?? "main";
  if (!token) throw new Error("GITHUB_ACTIONS_TOKEN is not configured.");
  if (!repository || !/^[^/]+\/[^/]+$/.test(repository)) {
    throw new Error("GITHUB_REPOSITORY is not configured.");
  }
  return { token, repository, ref };
}

async function githubRequest(path: string, options: RequestInit = {}) {
  const { token, repository } = getConfig();
  const response = await fetch(
    `https://api.github.com/repos/${repository}/contents/${path}`,
    {
      ...options,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(options.headers ?? {}),
      },
      cache: "no-store",
    },
  );
  return response;
}

async function getJsonResponse<T>(path: string): Promise<T | null> {
  const response = await githubRequest(`${path}?ref=${getConfig().ref}`);
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`GitHub storage request failed (${response.status}).`);
  }
  const data = (await response.json()) as {
    content?: string;
  };
  if (!data.content) return null;
  return JSON.parse(
    Buffer.from(data.content.replace(/\n/g, ""), "base64").toString("utf8"),
  ) as T;
}

export function bookPrefix(id: string) {
  return `library/${id}`;
}

export function manifestKey(id: string) {
  return `${bookPrefix(id)}/manifest.json`;
}

export function isValidBookId(id: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

export async function saveManifest(manifest: BookManifest) {
  manifest.updatedAt = new Date().toISOString();
  const path = manifestKey(manifest.id);
  const existing = await getContents(path);
  const response = await githubRequest(path, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: `Update book manifest ${manifest.id}`,
      content: Buffer.from(
        JSON.stringify(manifest, null, 2),
        "utf8",
      ).toString("base64"),
      branch: getConfig().ref,
      ...(existing?.sha ? { sha: existing.sha } : {}),
    }),
  });
  if (!response.ok) {
    throw new Error(`GitHub could not save the manifest (${response.status}).`);
  }
}

export async function readManifest(id: string): Promise<BookManifest | null> {
  return getJsonResponse<BookManifest>(manifestKey(id));
}

export async function readTextObject(key: string) {
  const response = await githubRequest(`${key}?ref=${getConfig().ref}`);
  if (!response.ok) return "";
  const data = (await response.json()) as { content?: string };
  if (!data.content) return "";
  return Buffer.from(data.content.replace(/\n/g, ""), "base64").toString("utf8");
}

export async function listManifests(): Promise<BookManifest[]> {
  const response = await githubRequest(`library?ref=${getConfig().ref}`);
  if (response.status === 404) return [];
  if (!response.ok) {
    throw new Error(`GitHub could not list books (${response.status}).`);
  }
  const entries = (await response.json()) as Array<{ type: string; name: string }>;
  const manifests: BookManifest[] = [];
  for (const entry of entries) {
    if (entry.type !== "dir") continue;
    const manifest = await readManifest(entry.name);
    if (manifest) manifests.push(manifest);
  }
  return manifests.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

type GitHubContents = {
  sha: string;
  content?: string;
  download_url?: string | null;
};

export async function getContents(path: string): Promise<GitHubContents | null> {
  const response = await githubRequest(`${path}?ref=${getConfig().ref}`);
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`GitHub could not read ${path} (${response.status}).`);
  }
  return (await response.json()) as GitHubContents;
}

export async function uploadBinary(path: string, bytes: Buffer, message: string) {
  const existing = await getContents(path);
  const response = await githubRequest(path, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message,
      content: bytes.toString("base64"),
      branch: getConfig().ref,
      ...(existing?.sha ? { sha: existing.sha } : {}),
    }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(
      `GitHub could not upload ${path} (${response.status}): ${body.slice(0, 300)}`,
    );
  }
}

export async function objectExists(path: string) {
  return (await getContents(path)) !== null;
}

export async function deleteObject(path: string) {
  const existing = await getContents(path);
  if (!existing) return;
  const response = await githubRequest(path, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: `Delete ${path}`,
      sha: existing.sha,
      branch: getConfig().ref,
    }),
  });
  if (!response.ok) {
    throw new Error(`GitHub could not delete ${path} (${response.status}).`);
  }
}

export async function deleteBookObjects(id: string) {
  await deleteDirectory(bookPrefix(id));
}

async function deleteDirectory(path: string) {
  const response = await githubRequest(`${path}?ref=${getConfig().ref}`);
  if (response.status === 404) return;
  if (!response.ok) {
    throw new Error(`GitHub could not list ${path} (${response.status}).`);
  }
  const entries = (await response.json()) as Array<{
    type: "file" | "dir";
    path: string;
  }>;
  for (const entry of entries) {
    if (entry.type === "dir") await deleteDirectory(entry.path);
    else await deleteObject(entry.path);
  }
}

export async function downloadUrl(path: string) {
  const data = await getContents(path);
  if (!data?.download_url) return null;
  return data.download_url;
}
