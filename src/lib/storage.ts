import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { BookManifest } from "@/lib/types";

let client: S3Client | undefined;

function getBucket() {
  const bucket = process.env.R2_BUCKET;
  if (!bucket) throw new Error("R2_BUCKET is not configured.");
  return bucket;
}

function getClient() {
  if (client) return client;
  const endpoint = process.env.R2_ENDPOINT;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error("R2_ENDPOINT, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY are required.");
  }
  client = new S3Client({
    region: "auto",
    endpoint,
    credentials: { accessKeyId, secretAccessKey },
  });
  return client;
}

export function bookPrefix(id: string) {
  return `books/${id}/`;
}

export function manifestKey(id: string) {
  return `${bookPrefix(id)}manifest.json`;
}

export function isValidBookId(id: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

export async function saveManifest(manifest: BookManifest) {
  manifest.updatedAt = new Date().toISOString();
  await getClient().send(
    new PutObjectCommand({
      Bucket: getBucket(),
      Key: manifestKey(manifest.id),
      Body: JSON.stringify(manifest),
      ContentType: "application/json",
    }),
  );
}

export async function readManifest(id: string): Promise<BookManifest | null> {
  try {
    const result = await getClient().send(
      new GetObjectCommand({ Bucket: getBucket(), Key: manifestKey(id) }),
    );
    const body = await result.Body?.transformToString();
    if (!body) return null;
    return JSON.parse(body) as BookManifest;
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "$metadata" in error &&
      (error as { $metadata?: { httpStatusCode?: number } }).$metadata
        ?.httpStatusCode === 404
    ) {
      return null;
    }
    throw error;
  }
}

export async function readTextObject(key: string) {
  const result = await getClient().send(
    new GetObjectCommand({ Bucket: getBucket(), Key: key }),
  );
  return (await result.Body?.transformToString()) ?? "";
}

export async function listManifests(): Promise<BookManifest[]> {
  const manifests: BookManifest[] = [];
  let continuationToken: string | undefined;

  do {
    const result = await getClient().send(
      new ListObjectsV2Command({
        Bucket: getBucket(),
        Prefix: "books/",
        ContinuationToken: continuationToken,
      }),
    );

    for (const object of result.Contents ?? []) {
      if (!object.Key?.endsWith("/manifest.json")) continue;
      const id = object.Key.slice("books/".length, -"/manifest.json".length);
      const manifest = await readManifest(id);
      if (manifest) manifests.push(manifest);
    }

    continuationToken = result.NextContinuationToken;
  } while (continuationToken);

  return manifests.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function signUpload(key: string) {
  return getSignedUrl(
    getClient(),
    new PutObjectCommand({
      Bucket: getBucket(),
      Key: key,
      ContentType: "application/pdf",
    }),
    { expiresIn: 900 },
  );
}

export async function signDownload(key: string) {
  return getSignedUrl(
    getClient(),
    new GetObjectCommand({ Bucket: getBucket(), Key: key }),
    { expiresIn: 300 },
  );
}

export async function objectExists(key: string) {
  try {
    await getClient().send(
      new HeadObjectCommand({ Bucket: getBucket(), Key: key }),
    );
    return true;
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "$metadata" in error &&
      (error as { $metadata?: { httpStatusCode?: number } }).$metadata
        ?.httpStatusCode === 404
    ) {
      return false;
    }
    throw error;
  }
}

export async function deleteBookObjects(id: string) {
  let continuationToken: string | undefined;

  do {
    const result = await getClient().send(
      new ListObjectsV2Command({
        Bucket: getBucket(),
        Prefix: bookPrefix(id),
        ContinuationToken: continuationToken,
      }),
    );
    const objects = (result.Contents ?? [])
      .map(({ Key }) => (Key ? { Key } : null))
      .filter((entry): entry is { Key: string } => entry !== null);

    if (objects.length > 0) {
      await getClient().send(
        new DeleteObjectsCommand({
          Bucket: getBucket(),
          Delete: { Objects: objects, Quiet: true },
        }),
      );
    }
    continuationToken = result.NextContinuationToken;
  } while (continuationToken);
}

export async function deleteObject(key: string) {
  await getClient().send(
    new DeleteObjectCommand({ Bucket: getBucket(), Key: key }),
  );
}
