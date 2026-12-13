# كتاب إلى نص | BookToText

تطبيق عربي لتحويل كتب PDF إلى ملفات ذات bookmarks، وفصول PDF صغيرة، ونصوص قابلة للبحث. واجهة Next.js تُنشر على Vercel، بينما تنفذ GitHub Actions معالجة PDF وOCR خارج حدود وقت تشغيل Vercel. ملفات الكتب خاصة في Cloudflare R2، ولا تُرسل إلى GitHub كملفات artifacts.

## سير العمل

1. يطلب الموقع رابط رفع مؤقتًا، ثم يرفع PDF مباشرة إلى R2؛ الحد الأقصى 200 MB.
2. يرسل الموقع `workflow_dispatch` إلى `.github/workflows/process-book.yml`.
3. يستخرج العامل الفهرس الموجود في bookmarks، أو يطلب من مزوّد AI متوافق مع OpenAI استخراج الوحدات والدروس إذا لم يوجد فهرس.
4. يشغّل OCRmyPDF للملفات الممسوحة، ويضيف bookmarks، ثم يحفظ PDF كاملًا وفصلًا PDF ونصًا لكل فصل.
5. يخزن العامل حالة الكتاب وبيانات الفصول في R2. يمكن البحث في الفصول وحذف أي ملف PDF أو نص منفرد.

## الإعداد والنشر

1. أنشئ bucket خاصًا في Cloudflare R2 ومفتاح API بصلاحيات قراءة/كتابة الملفات.
2. اضبط CORS للـ bucket ليسمح لعنوان موقع Vercel بطلب `PUT` مع ترويسة `Content-Type`. لا تفعّل نطاقًا عامًا للـ bucket.
3. أضف متغيرات `.env.example` إلى إعدادات مشروع Vercel. أنشئ `API_ACCESS_TOKEN` عشوائيًا طويلًا؛ يستخدمه الموقع والوكيل وGitHub Actions.
4. أضف secrets التالية في إعدادات GitHub Actions للمستودع:
   - `APP_URL`: عنوان النشر الأساسي على Vercel، مثل `https://books.example.com`.
   - `API_ACCESS_TOKEN`: نفس الرمز الموجود في Vercel.
   - `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`: بيانات R2 نفسها.
   - `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`: إعدادات واجهة AI المتوافقة مع OpenAI.
5. أنشئ GitHub fine-grained token بصلاحية **Actions: read and write** وأضفه إلى Vercel باسم `GITHUB_ACTIONS_TOKEN`. اضبط `GITHUB_REPOSITORY` و`GITHUB_ACTIONS_REF` على المستودع والفرع اللذين يحتويان workflow.
6. اربط المستودع بـ Vercel وانشره. أدخل `API_ACCESS_TOKEN` في واجهة الموقع.

لا تضع أي مفتاح أو رمز في ملفات المستودع. إعدادات OCR تحتاج Tesseract باللغتين العربية والإنجليزية؛ يثبتها workflow على runner.

## API

كل المسارات عدا `/api/health` تتطلب:

```http
Authorization: Bearer <API_ACCESS_TOKEN>
```

| Method | Path | الاستخدام |
| --- | --- | --- |
| `GET` | `/api/health` | فحص الخدمة |
| `GET` | `/api/books` | قائمة الكتب وحالاتها |
| `POST` | `/api/books/upload-url` | طلب رابط رفع مؤقت؛ body: `{"filename":"book.pdf","size":12345,"contentType":"application/pdf"}` |
| `POST` | `/api/books/{id}/process` | بدء المعالجة بعد اكتمال الرفع |
| `GET` | `/api/books/{id}` | تفاصيل الكتاب والفصول |
| `GET` | `/api/books/{id}/search?q=...` | البحث في النصوص المستخرجة |
| `GET` | `/api/books/{id}/files/{chapterId}?kind=pdf\|text` | الحصول على رابط تنزيل مؤقت |
| `DELETE` | `/api/books/{id}/files/{chapterId}?kind=pdf\|text` | حذف ملف فصل منفرد |
| `DELETE` | `/api/books/{id}` | حذف الكتاب وكل ملفاته |

لرفع ملف: اطلب `upload-url`، ارفع bytes إلى `uploadUrl` بطلب `PUT` وترويسة `Content-Type: application/pdf`، ثم استدعِ مسار `process`. استخدم `chapterId=source` أو `chapterId=bookmarked` لحذف/تنزيل PDF المصدر أو نسخة bookmarks؛ `kind` لهما `pdf` فقط. روابط التنزيل الموقعة صالحة لخمس دقائق.

### مثال للوكيل

```bash
curl -H "Authorization: Bearer $BOOK_API_TOKEN" \
  https://books.example.com/api/books
```

## التطوير المحلي

```bash
npm install
cp .env.example .env.local
npm run dev
```

يجب إعداد R2 قبل استخدام API الكتب. تحقق من التطبيق باستخدام `npm run lint` و`npm run build`.
