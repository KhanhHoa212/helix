"""Generate the public, synthetic teacher DOCX template using only the Python stdlib."""
from pathlib import Path
from xml.sax.saxutils import escape
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[3]
DESTINATION = ROOT / "frontend/public/templates/helix-exercise-template.docx"
PARAGRAPHS = [
    "HELIX — MẪU ĐỀ TRẮC NGHIỆM WORD",
    "SECTION 1: Grammar — chọn một đáp án đúng cho mỗi câu.",
    "Question 1: She ____ a student.",
    "A. am", "B. is", "C. are", "D. be",
    "Đáp án: B",
    "Giải Thích: Chủ ngữ She dùng động từ is. Phần này không hiển thị cho học sinh.",
    "Question 2: Choose the plural of child.",
    "A. childs", "B. childes", "C. children", "D. child",
    "Đáp án: C",
    "Giải Thích: Children là dạng số nhiều bất quy tắc của child.",
    "SECTION 2: Reading — đoạn đọc dùng chung cho câu 3 và 4.",
    "Anna has a small cat. Its name is Milo. Every morning, Anna gives Milo water.",
    "Question 3: What is the cat's name?",
    "A. Anna", "B. Milo", "C. Tom", "D. Lily",
    "Đáp án: B",
    "Giải Thích: Đoạn đọc ghi rõ tên mèo là Milo.",
    "Question 4: What does Anna give Milo every morning?",
    "A. Water", "B. A book", "C. A bag", "D. A pencil",
    "Đáp án: A",
    "Giải Thích: Giáo viên thay nội dung mẫu và kiểm tra lại mọi đáp án trước khi duyệt.",
    "SECTION 3: Multiple Choice — câu hỏi có nhiều đáp án đúng.",
    "Question 5: Which of the following are domestic pets? (Chọn tất cả đáp án đúng)",
    "A. Cat", "B. Tiger", "C. Dog", "D. Crocodile",
    "Đáp án: A, C",
    "Giải Thích: Cat và Dog là thú nuôi trong gia đình. Cả A và C đều là đáp án đúng.",
]

def build():
    body = []
    for text in PARAGRAPHS:
        heading = text.startswith(("HELIX", "SECTION", "Question"))
        formatting = "<w:b/>" if heading else ""
        body.append(f'<w:p><w:pPr><w:spacing w:after="100"/></w:pPr><w:r><w:rPr>{formatting}</w:rPr><w:t xml:space="preserve">{escape(text)}</w:t></w:r></w:p>')
    document = '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + "".join(body) + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>'
    parts = {
        "[Content_Types].xml": '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
        "_rels/.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
        "word/_rels/document.xml.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
        "word/document.xml": document,
        "word/styles.xml": '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>',
    }
    DESTINATION.parent.mkdir(parents=True, exist_ok=True)
    with ZipFile(DESTINATION, "w", ZIP_DEFLATED) as archive:
        for name, value in parts.items():
            archive.writestr(name, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + value)
    print("Generated frontend/public/templates/helix-exercise-template.docx")

if __name__ == "__main__":
    build()
