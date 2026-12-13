export type BookStatus = "uploading" | "queued" | "processing" | "ready" | "failed";

export type Chapter = {
  id: string;
  title: string;
  unit: string | null;
  startPage: number;
  endPage: number;
  pdfKey?: string;
  textKey?: string;
};

export type BookManifest = {
  id: string;
  filename: string;
  status: BookStatus;
  createdAt: string;
  updatedAt: string;
  pageCount?: number;
  error?: string;
  sourceAvailable?: boolean;
  bookmarkedAvailable?: boolean;
  chapters: Chapter[];
};
