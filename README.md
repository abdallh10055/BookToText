# كتاب إلى نص | BookToText

تطبيق Next.js لتحويل PDF إلى نص وفصول. استخراج الفهرس يستخدم GitHub Models بدون مفتاح AI منفصل، والتخزين والملفات الناتجة موجودة داخل مستودع GitHub:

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
```

لا تحتاج مفتاح AI إضافيًا. Workflow يرسل طلبات GitHub Models باستخدام `GITHUB_TOKEN` الآلي الذي يوفّره GitHub Actions.

3. اربط المستودع بـ Vercel وانشره.
4. افتح الموقع وأدخل قيمة `API_ACCESS_TOKEN`.

عند تفعيل اتصال الشبكة، يمكنك إنجاز إعداد Vercel ونشره تلقائيًا من مجلد المشروع:

```bash
bash scripts/setup-vercel.sh
```

السكربت يسجل الدخول إلى Vercel عند الحاجة، ويولّد رمز API، ويضبط متغيرات Vercel الثلاثة المطلوبة للنشر، وينشر النسخة الإنتاجية. لن يضمّن المفاتيح في GitHub.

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
