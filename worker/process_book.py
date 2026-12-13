import json
import os
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

import fitz
import requests
BOOK_ID = os.environ["BOOK_ID"]
MAX_TEXT_PER_PAGE = 1200
AI_BATCH_SIZE = 25
BOOK_DIR = Path.cwd() / "library" / BOOK_ID


def key(suffix):
    return f"library/{BOOK_ID}/{suffix}"


def get_json(path):
    with open(BOOK_DIR / path, "r", encoding="utf-8") as file:
        return json.load(file)


def put_json(path, value):
    output = BOOK_DIR / path
    output.parent.mkdir(parents=True, exist_ok=True)
    with open(output, "w", encoding="utf-8") as file:
        json.dump(value, file, ensure_ascii=False, indent=2)


def update_manifest(**updates):
    manifest = get_json("manifest.json")
    manifest.update(updates)
    manifest["updatedAt"] = datetime.now(timezone.utc).isoformat()
    put_json("manifest.json", manifest)
    return manifest


def get_page_text(document):
    return [page.get_text("text").strip() for page in document]


def run_ocr(source, destination):
    subprocess.run(
        [
            "ocrmypdf",
            "--skip-text",
            "--deskew",
            "--rotate-pages",
            "--language",
            "ara+eng",
            str(source),
            str(destination),
        ],
        check=True,
        capture_output=True,
        text=True,
    )


def ask_ai_for_sections(pages):
    api_key = os.environ["GITHUB_TOKEN"]
    model = os.environ.get("GITHUB_MODELS_MODEL", "openai/gpt-4o-mini")
    sections = []

    for batch_start in range(0, len(pages), AI_BATCH_SIZE):
        batch_end = min(batch_start + AI_BATCH_SIZE, len(pages))
        page_block = "\n\n".join(
            f"PAGE {page_number}:\n{text[:MAX_TEXT_PER_PAGE]}"
            for page_number, text in enumerate(pages[batch_start:batch_end], batch_start + 1)
            if text.strip()
        )
        if not page_block:
            continue

        response = requests.post(
            "https://models.github.ai/inference/chat/completions",
            headers={"Authorization": f"Bearer {api_key}"},
            json={
                "model": model,
                "temperature": 0,
                "response_format": {"type": "json_object"},
                "messages": [
                    {
                        "role": "system",
                        "content": (
                            "استخرج عناوين بنية هذا الكتاب من النص فقط. أعد JSON بالشكل "
                            '{"sections":[{"title":"...","level":1,"page":1}]}. '
                            "level=1 للوحدة أو الفصل الرئيسي، وlevel=2 للدرس أو القسم "
                            "الفرعي. page رقم الصفحة المطبوع في بداية كتلة PAGE، وليس رقم "
                            "صفحة تخمّنه. أدرج العناوين الواضحة فقط ولا تخترع عناوين. "
                            "إذا لم يظهر عنوان واضح فأعد sections فارغة."
                        ),
                    },
                    {
                        "role": "user",
                        "content": (
                            f"صفحات PDF من {batch_start + 1} إلى {batch_end}:\n"
                            f"{page_block}"
                        ),
                    },
                ],
            },
            timeout=180,
        )
        response.raise_for_status()
        payload = response.json()
        content = payload["choices"][0]["message"]["content"]
        parsed = json.loads(content)
        if not isinstance(parsed.get("sections"), list):
            raise ValueError("AI response must contain a sections array.")

        for item in parsed["sections"]:
            if not isinstance(item, dict):
                continue
            title = item.get("title")
            page_number = item.get("page")
            level = item.get("level")
            if (
                isinstance(title, str)
                and title.strip()
                and isinstance(page_number, int)
                and batch_start + 1 <= page_number <= batch_end
                and level in (1, 2)
            ):
                sections.append(
                    {"title": title.strip()[:180], "level": level, "page": page_number}
                )

    unique = {}
    for section in sections:
        unique[(section["page"], section["title"].casefold())] = section
    return sorted(unique.values(), key=lambda item: (item["page"], item["level"]))


def get_sections(document, pages):
    existing = [
        {"title": title.strip(), "level": min(level, 2), "page": page}
        for level, title, page, *_ in document.get_toc()
        if title.strip() and 1 <= page <= len(document)
    ]
    if not existing:
        sections = ask_ai_for_sections(pages)
    else:
        sections = sorted(existing, key=lambda item: (item["page"], item["level"]))
        has_units = any(section["level"] == 1 for section in sections)
        has_lessons = any(section["level"] == 2 for section in sections)
        if not (has_units and has_lessons):
            ai_sections = ask_ai_for_sections(pages)
            roots = [section for section in sections if section["level"] == 1]
            lessons = [section for section in ai_sections if section["level"] == 2]
            if roots and lessons:
                enriched = roots.copy()
                for lesson in lessons:
                    parent = next(
                        (
                            root
                            for index, root in enumerate(roots)
                            if root["page"] <= lesson["page"]
                            and (
                                index + 1 == len(roots)
                                or lesson["page"] < roots[index + 1]["page"]
                            )
                        ),
                        None,
                    )
                    if parent:
                        enriched.append(lesson)
                sections = sorted(
                    enriched, key=lambda item: (item["page"], item["level"])
                )
            elif not roots and ai_sections:
                sections = ai_sections
    if not sections:
        raise ValueError("لم يتمكن النموذج من استخراج عناوين واضحة من الكتاب.")
    if sections[0]["level"] == 2:
        sections.insert(0, {"title": "الكتاب", "level": 1, "page": 1})
    elif not any(section["level"] == 1 for section in sections):
        sections.insert(0, {"title": "الكتاب", "level": 1, "page": 1})
    return sections


def build_chapters(sections, page_count):
    roots = []
    current_unit = None
    for section in sections:
        if section["level"] == 1:
            current_unit = {
                "title": section["title"],
                "page": section["page"],
                "lessons": [],
            }
            roots.append(current_unit)
        elif current_unit:
            current_unit["lessons"].append(section)
        else:
            if not roots:
                roots.append({"title": "الكتاب", "page": 1, "lessons": []})
            roots[0]["lessons"].append(section)

    chapters = []
    for root_index, unit in enumerate(roots):
        next_root_page = (
            roots[root_index + 1]["page"]
            if root_index + 1 < len(roots)
            else page_count + 1
        )
        if unit["lessons"]:
            for lesson_index, lesson in enumerate(unit["lessons"]):
                following_page = (
                    unit["lessons"][lesson_index + 1]["page"]
                    if lesson_index + 1 < len(unit["lessons"])
                    else next_root_page
                )
                start_page = unit["page"] if lesson_index == 0 else lesson["page"]
                if root_index == 0 and lesson_index == 0:
                    start_page = 1
                chapters.append(
                    {
                        "title": lesson["title"],
                        "unit": unit["title"],
                        "startPage": start_page,
                        "endPage": max(lesson["page"], following_page - 1),
                    }
                )
        else:
            chapters.append(
                {
                    "title": unit["title"],
                    "unit": None,
                    "startPage": 1 if root_index == 0 else unit["page"],
                    "endPage": max(unit["page"], next_root_page - 1),
                }
            )

    if not chapters:
        raise ValueError("لم يتم إنشاء أي فصول قابلة للتقسيم.")

    for index, chapter in enumerate(chapters):
        chapter["startPage"] = max(1, min(chapter["startPage"], page_count))
        chapter["endPage"] = max(
            chapter["startPage"], min(chapter["endPage"], page_count)
        )
        chapter["id"] = f"chapter-{index + 1:03d}"
        chapter["pdfKey"] = key(f"chapters/{chapter['id']}.pdf")
        chapter["textKey"] = key(f"chapters/{chapter['id']}.txt")
    return chapters


def put_file(path, body, content_type):
    del content_type
    output = Path.cwd() / path
    output.parent.mkdir(parents=True, exist_ok=True)
    with open(output, "wb") as file:
        file.write(body)


def process():
    manifest = get_json("manifest.json")
    update_manifest(status="processing", error=None)

    with tempfile.TemporaryDirectory(prefix="book-to-text-") as temp_dir:
        temp = Path(temp_dir)
        source = BOOK_DIR / "source.pdf"

        document = fitz.open(source)
        if document.page_count == 0:
            raise ValueError("ملف PDF لا يحتوي على صفحات.")
        initial_text = get_page_text(document)
        if sum(len(text) for text in initial_text) < document.page_count * 40:
            ocr_output = temp / "searchable.pdf"
            run_ocr(source, ocr_output)
            document.close()
            document = fitz.open(ocr_output)

        pages = get_page_text(document)
        sections = get_sections(document, pages)
        toc = [
            [section["level"], section["title"], section["page"]]
            for section in sections
        ]
        document.set_toc(toc)
        bookmarked_path = temp / "bookmarked.pdf"
        document.save(bookmarked_path, garbage=4, deflate=True)
        chapters = build_chapters(sections, document.page_count)

        put_file(
            key("bookmarked.pdf"),
            bookmarked_path.read_bytes(),
            "application/pdf",
        )

        for chapter in chapters:
            start = chapter["startPage"] - 1
            end = chapter["endPage"] - 1
            output = fitz.open()
            output.insert_pdf(document, from_page=start, to_page=end)
            output.set_toc([[1, chapter["title"], 1]])
            pdf_bytes = output.tobytes(garbage=4, deflate=True)
            output.close()
            put_file(chapter["pdfKey"], pdf_bytes, "application/pdf")

            text = "\n\n".join(
                f"--- الصفحة {page_number + 1} ---\n{pages[page_number]}"
                for page_number in range(start, end + 1)
            )
            put_file(
                chapter["textKey"],
                text.encode("utf-8"),
                "text/plain; charset=utf-8",
            )

        document.close()
        update_manifest(
            status="ready",
            pageCount=len(pages),
            sourceAvailable=True,
            bookmarkedAvailable=True,
            chapters=chapters,
            error=None,
        )
        print(f"Processed {manifest['filename']}: {len(pages)} pages, {len(chapters)} chapters.")


def main():
    try:
        process()
    except Exception as error:
        try:
            update_manifest(status="failed", error=str(error)[:500])
        except Exception as storage_error:
            print(f"Failed to save failure status: {storage_error}", file=sys.stderr)
        raise


if __name__ == "__main__":
    main()
