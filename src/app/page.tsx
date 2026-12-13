"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

type Book = {
  id: string;
  filename: string;
  status: "uploading" | "queued" | "processing" | "ready" | "failed";
  createdAt: string;
  pageCount?: number;
  error?: string;
  sourceAvailable?: boolean;
  bookmarkedAvailable?: boolean;
  chapters: {
    id: string;
    title: string;
    unit: string | null;
    startPage: number;
    endPage: number;
    pdfKey?: string;
    textKey?: string;
  }[];
};

type SearchResult = {
  chapterId: string;
  title: string;
  unit: string | null;
  startPage: number;
  endPage: number;
  snippet: string;
};

const statusLabels: Record<Book["status"], string> = {
  uploading: "جارٍ الرفع",
  queued: "في قائمة الانتظار",
  processing: "قيد المعالجة",
  ready: "جاهز",
  failed: "فشل",
};

async function request<T>(token: string, url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options?.headers ?? {}),
    },
  });
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "تعذّر إكمال الطلب.");
  return data;
}

export default function Home() {
  const [token, setToken] = useState("");
  const [books, setBooks] = useState<Book[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [searchText, setSearchText] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, SearchResult[]>>({});
  const fileInput = useRef<HTMLInputElement>(null);

  const refreshBooks = useCallback(async () => {
    if (!token) return;
    const data = await request<{ books: Book[] }>(token, "/api/books");
    setBooks(data.books);
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    async function loadBooks() {
      try {
        const data = await request<{ books: Book[] }>(token, "/api/books");
        if (active) setBooks(data.books);
      } catch (error) {
        if (active) {
          setMessage(error instanceof Error ? error.message : "تعذّر تحميل الكتب.");
        }
      }
    }
    void loadBooks();
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!books.some((book) => book.status === "queued" || book.status === "processing")) return;
    const timer = window.setInterval(() => {
      void refreshBooks().catch((error: unknown) => {
        setMessage(error instanceof Error ? error.message : "تعذّر تحديث حالة المعالجة.");
      });
    }, 4000);
    return () => window.clearInterval(timer);
  }, [books, refreshBooks]);

  async function uploadBook(file?: File) {
    if (!file || !token) return;
    setBusy(true);
    setMessage("");
    try {
      const { id, uploadUrl } = await request<{ id: string; uploadUrl: string }>(
        token,
        "/api/books/upload-url",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            filename: file.name,
            size: file.size,
            contentType: file.type || "application/pdf",
          }),
        },
      );
      const uploaded = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": "application/pdf" },
        body: file,
      });
      if (!uploaded.ok) throw new Error("فشل رفع الملف إلى مساحة التخزين.");
      await request(token, `/api/books/${id}/process`, { method: "POST" });
      await refreshBooks();
      setMessage("تم رفع الكتاب وإضافته إلى قائمة المعالجة.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "حدث خطأ أثناء رفع الكتاب.");
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function searchBook(bookId: string) {
    const query = searchText[bookId]?.trim();
    if (!query || !token) return;
    try {
      const data = await request<{ results: SearchResult[] }>(
        token,
        `/api/books/${bookId}/search?q=${encodeURIComponent(query)}`,
      );
      setResults((current) => ({ ...current, [bookId]: data.results }));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذّر البحث في الكتاب.");
    }
  }

  async function deleteBook(book: Book) {
    if (!token || !window.confirm(`هل تريد حذف "${book.filename}" وكل ملفاته؟`)) return;
    try {
      await request(token, `/api/books/${book.id}`, { method: "DELETE" });
      setBooks((current) => current.filter((entry) => entry.id !== book.id));
      setMessage("تم حذف الكتاب وملفاته.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذّر حذف الكتاب.");
    }
  }

  async function deleteFile(
    bookId: string,
    itemId: string,
    kind: "pdf" | "text",
    label: string,
  ) {
    if (!token || !window.confirm(`هل تريد حذف ملف ${label}؟`)) return;
    try {
      await request(token, `/api/books/${bookId}/files/${itemId}?kind=${kind}`, {
        method: "DELETE",
      });
      await refreshBooks();
      setMessage(`تم حذف ملف ${label}.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذّر حذف الملف.");
    }
  }

  async function openFile(bookId: string, chapterId: string, kind: "pdf" | "text") {
    const tab = window.open("about:blank", "_blank");
    if (!tab) {
      setMessage("اسمح بفتح النوافذ المنبثقة لعرض الملف.");
      return;
    }
    try {
      const data = await request<{ url: string }>(
        token,
        `/api/books/${bookId}/files/${chapterId}?kind=${kind}`,
      );
      tab.opener = null;
      tab.location.href = data.url;
    } catch (error) {
      tab.close();
      setMessage(error instanceof Error ? error.message : "تعذّر فتح الملف.");
    }
  }

  function saveToken(value: string) {
    setToken(value.trim());
  }

  return (
    <main className="shell" dir="rtl">
      <header className="topbar">
        <Link className="brand" href="/" aria-label="BookToText">
          <span className="brand-mark">ب</span>
          <span>كتاب إلى نص</span>
        </Link>
        <span className="secure-label"><span className="secure-dot" /> ملفاتك خاصة</span>
      </header>

      <section className="hero">
        <p className="eyebrow">مساحة عملك للكتب</p>
        <h1>من كتاب كامل إلى معرفة<br /><span>جاهزة للبحث والاستخدام</span></h1>
        <p className="hero-copy">
          ارفع ملف PDF، وسيحوّله النظام إلى فصول منظمة ونصوص قابلة للبحث وملفات صغيرة.
        </p>
      </section>

      <section className="workspace">
        <div className="section-heading">
          <div>
            <h2>مكتبتك</h2>
            <p>كتبك ونتائج المعالجة في مكان واحد</p>
          </div>
          <span className="count-badge">{books.length} كتاب</span>
        </div>

        {!token ? (
          <div className="token-card">
            <div className="token-icon">⌘</div>
            <div className="token-text">
              <h3>اتصل بمساحة العمل</h3>
              <p>أدخل رمز API الموجود في إعدادات النشر للبدء بأمان.</p>
            </div>
            <form
              className="token-form"
              onSubmit={(event) => {
                event.preventDefault();
                const formData = new FormData(event.currentTarget);
                saveToken(String(formData.get("token") ?? ""));
              }}
            >
              <input name="token" type="password" placeholder="رمز API" required />
              <button className="button button-dark" type="submit">اتصال</button>
            </form>
          </div>
        ) : (
          <>
            <div
              className={`upload-zone ${busy ? "is-busy" : ""}`}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                void uploadBook(event.dataTransfer.files[0]);
              }}
            >
              <input
                ref={fileInput}
                type="file"
                accept="application/pdf,.pdf"
                hidden
                onChange={(event) => void uploadBook(event.target.files?.[0])}
              />
              <div className="upload-icon">↑</div>
              <div>
                <h3>{busy ? "جارٍ تجهيز الكتاب..." : "أضف كتابًا جديدًا"}</h3>
                <p>اسحب ملف PDF إلى هنا، أو اختره من جهازك</p>
                <span>حتى 200 MB · التخزين خاص</span>
              </div>
              <button
                className="button button-primary"
                type="button"
                disabled={busy}
                onClick={() => fileInput.current?.click()}
              >
                اختر ملف PDF
              </button>
            </div>
            <div className="toolbar">
              <span>تتم المعالجة تلقائيًا عبر GitHub Actions</span>
              <button
                className="text-button"
                type="button"
                onClick={() => {
                  setToken("");
                }}
              >
                تسجيل الخروج
              </button>
            </div>
          </>
        )}

        {message && <div className="notice" role="status">{message}</div>}

        <div className="book-list">
          {books.map((book) => (
            <article className="book-card" key={book.id}>
              <div className="book-main">
                <div className="book-cover"><span>PDF</span><i /></div>
                <div className="book-info">
                  <div className="book-title-row">
                    <h3 title={book.filename}>{book.filename}</h3>
                    <span className={`status status-${book.status}`}>
                      <i />{statusLabels[book.status]}
                    </span>
                  </div>
                  <p>
                    {book.status === "ready"
                      ? `${book.pageCount ?? "—"} صفحة · ${book.chapters.length} فصل`
                      : book.status === "failed"
                        ? book.error ?? "تعذّرت معالجة الكتاب"
                        : "استخراج النص والفهرس وإعداد الفصول"}
                  </p>
                  {book.status === "ready" && (
                    <div className="chapter-list">
                      {book.sourceAvailable && (
                        <div className="chapter-row">
                          <div>
                            <span className="chapter-unit">الملف الأصلي</span>
                            <strong>PDF المصدر</strong>
                          </div>
                          <div className="chapter-actions">
                            <button onClick={() => void openFile(book.id, "source", "pdf")}>تنزيل</button>
                            <button
                              className="chapter-delete"
                              aria-label="حذف PDF المصدر"
                              onClick={() => void deleteFile(book.id, "source", "pdf", "PDF المصدر")}
                            >حذف</button>
                          </div>
                        </div>
                      )}
                      {book.bookmarkedAvailable && (
                        <div className="chapter-row">
                          <div>
                            <span className="chapter-unit">الكتاب كاملًا</span>
                            <strong>PDF مع bookmarks</strong>
                          </div>
                          <div className="chapter-actions">
                            <button onClick={() => void openFile(book.id, "bookmarked", "pdf")}>تنزيل</button>
                            <button
                              className="chapter-delete"
                              aria-label="حذف PDF مع bookmarks"
                              onClick={() => void deleteFile(book.id, "bookmarked", "pdf", "الكتاب")}
                            >حذف</button>
                          </div>
                        </div>
                      )}
                      {book.chapters.map((chapter) => (
                        <div className="chapter-row" key={chapter.id}>
                          <div>
                            <span className="chapter-unit">{chapter.unit ?? "فصل"}</span>
                            <strong>{chapter.title}</strong>
                            <small>صفحات {chapter.startPage}–{chapter.endPage}</small>
                          </div>
                          <div className="chapter-actions">
                            {chapter.textKey && (
                              <>
                                <button onClick={() => void openFile(book.id, chapter.id, "text")}>نص</button>
                                <button
                                  className="chapter-delete"
                                  aria-label={`حذف نص ${chapter.title}`}
                                  onClick={() => void deleteFile(book.id, chapter.id, "text", `نص ${chapter.title}`)}
                                >حذف</button>
                              </>
                            )}
                            {chapter.pdfKey && (
                              <>
                                <button onClick={() => void openFile(book.id, chapter.id, "pdf")}>PDF</button>
                                <button
                                  className="chapter-delete"
                                  aria-label={`حذف PDF ${chapter.title}`}
                                  onClick={() => void deleteFile(book.id, chapter.id, "pdf", `PDF ${chapter.title}`)}
                                >حذف</button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                      {book.chapters.length === 0 && <p>لا توجد فصول مستخرجة.</p>}
                    </div>
                  )}
                  {book.status === "ready" && (
                    <form
                      className="search-form"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void searchBook(book.id);
                      }}
                    >
                      <input
                        aria-label="ابحث في الكتاب"
                        value={searchText[book.id] ?? ""}
                        onChange={(event) =>
                          setSearchText((current) => ({ ...current, [book.id]: event.target.value }))
                        }
                        placeholder="ابحث في نص الكتاب..."
                      />
                      <button className="button button-dark" type="submit">بحث</button>
                    </form>
                  )}
                  {(results[book.id] ?? []).map((result, index) => (
                    <button
                      className="search-result"
                      key={`${result.chapterId}-${index}`}
                      onClick={() => void openFile(book.id, result.chapterId, "text")}
                    >
                      <strong>{result.unit ? `${result.unit} / ` : ""}{result.title}</strong>
                      <span>{result.snippet}</span>
                    </button>
                  ))}
                </div>
                <button
                  className="delete-button"
                  aria-label={`حذف ${book.filename}`}
                  title="حذف الكتاب وملفاته"
                  onClick={() => void deleteBook(book)}
                >
                  ×
                </button>
              </div>
            </article>
          ))}
          {token && books.length === 0 && (
            <div className="empty-state">
              <div className="empty-icon">▤</div>
              <h3>مكتبتك جاهزة</h3>
              <p>ارفع أول كتاب لتبدأ باستخراج الفصول والنصوص.</p>
            </div>
          )}
        </div>
      </section>

      <footer>
        <span>كتاب إلى نص</span>
        <span>API متاح لوكلائك وأدواتك</span>
        <a href="/api/health" target="_blank" rel="noreferrer">حالة الخدمة</a>
      </footer>
    </main>
  );
}
