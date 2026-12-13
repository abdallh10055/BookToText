# كتاب إلى نص | BookToText

تطبيق Next.js لتحويل PDF إلى نص وفصول. التخزين والملفات الناتجة موجودة داخل مستودع GitHub:

```text
library/
  <book-id>/
    source.pdf
    bookmarked.pdf
    manifest.json
    chapters/
      chapter-001.pdf
      chapter-001.txt
```

المستودع هو الحالي عامًا، لذلك جميع الكتب والملفات والـ manifests العامة ومرئية للجمهور. لا تستخدم النظام لكتب خاصة أو مملوكة لجهات أخرى قبل التأكد من حقوق الإتاحة.

## حدود GitHub

- رفع PDF حاليًا عبر الموقع حتى 25 MB بسبب حد محتوى GitHub Contents API.
- يمكن رفع ملفات أكبر عادةً عبر GitHub Releases أو Git LFS، وليست مدعومة في هذه النسخة المبسطة.
- GitHub Contents API لا يفضّل الملفات الثنائية الكبيرة المتكررة؛ استخدم نسخة خاصة من المستودع للكتب الحساسة.
- GitHub Actions تنفذ OCR واستخراج الفهرس وإضافة bookmarks وتقسيم PDF، ثم ترتجع التغييرات إلى الفرع الرئيسي.

## الإعداد

1. أنشئ Personal Access Token بصلاحيات:
   - Actions: Read and write
   - Contents: Read and write
2. أضف المتغيرات في Vercel:

```text
API_ACCESS_TOKEN=<رمز عشوائي طويل>
GITHUB_ACTIONS_TOKEN=<GitHub token>
GITHUB_REPOSITORY=abdallh10055/BookToText
GITHUB_ACTIONS_REF=main
AI_BASE_URL=<عنوان مزوّد متوافق مع OpenAI>
AI_API_KEY=<مفتاح AI>
AI_MODEL=<اسم الموديل>
```

3. أضف داخل GitHub Actions Secrets فقط قيم AI عند الحاجة:

```text
AI_BASE_URL
AI_API_KEY
AI_MODEL
```

`GITHUB_TOKEN` في workflow يقدم صلاحية commit وpush للـ runner؛ لا تضعه في `.env`.

4. اربط المستودع بـ Vercel وانشره.
5. افتح الموقع وأدخل قيمة `API_ACCESS_TOKEN`.

## API

كل مسار عدا `/api/health` يحتاج Authorization Bearer.

| Method | Path | الاستخدام |
| --- | --- | --- |
| `GET` | `/api/health` | فحص الخدمة |
| `GET` | `/api/books` | قائمة الكتب |
| `POST` | `/api/books/upload-url` | رفع PDF كـ `multipart/form-data` بالحقل `file` |
| `POST` | `/api/books/{id}/process` | بدء GitHub Actions |
| `GET` | `/api/books/{id}` | تفاصيل manifest والفصول |
| `GET` | `/api/books/{id}/search?q=...` | البحث داخل النصوص |
| `GET` | `/api/books/{id}/files/{chapterId}?kind=pdf\|text` | رابط GitHub raw للملف |
| `DELETE` | `/api/books/{id}/files/{chapterId}?kind=pdf\|text` | حذف فصل أو كتاب جزئيًا |
| `DELETE` | `/api/books/{id}` | حذف كل ملفات الكتاب |

مثال رفع:

```bash
curl -H "Authorization: Bearer $BOOK_API_TOKEN" \
  -F "file=@book.pdf" \
  https://books.example.com/api/books/upload-url
```

مثال قائمة الكتب:

```bash
curl -H "Authorization: Bearer $BOOK_API_TOKEN" \
  https://books.example.com/api/books
```
