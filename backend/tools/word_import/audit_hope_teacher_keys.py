"""Independently compare supported Hope teacher cyan marks with converted keys.

The source signal is read from DOCX XML, not the C# answer candidate algorithm.
This checks key mapping and privacy, not academic correctness or full layout.
Usage: python audit_unit3_teacher_keys.py DOCX_DIR CONVERTED_JSON_DIR
"""

import json
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET
import zipfile

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
FILES = (
    "1KEpL6KyMqbdSiygrzr0k_Eto_3gH2Bc2",  # Unit 1 Test 1
    "1tmNx4cyTIay6HHWecFBsQ8pWeO0R0DWx",  # Unit 1 Test 2
    "1ZQq8RGhF--jDXxcrz85sjd5enBytsg25",
    "1BYVO2B3oVjdpgGvGaQOr9HWnCr6Jn2Cw",
    "1yIjB9blNzNiXU61dPhx-nrWbaOTL4m7G",  # Unit 7 Test 2
    "1WGSIdhvCbnfbzC9R_5aS3MJDa4roPVKl",  # Unit 10 Test 1
    "1j80bEhMrHGVGSgGK1JbIHXcbeams3Twv",  # Unit 10 Test 2
)


def normalize(value):
    return " ".join(re.sub(r"</?u>", "", value).split())


def source_marks(path):
    with zipfile.ZipFile(path) as archive:
        root = ET.fromstring(archive.read("word/document.xml"))
    found = {}
    number = None
    private = False
    for paragraph in root.findall(f"{W}body/{W}p"):
        full = "".join(node.text or "" for node in paragraph.iter(f"{W}t")).strip()
        match = re.match(r"Question\s+(\d+)\s*:", full, re.I)
        if match:
            number = int(match.group(1))
            found[number] = []
            private = False
        if re.match(r"(?:Giải\s*Thích|Lời\s*giải|Tạm\s*Dịch|Explanation)", full, re.I):
            private = True
        if number is None or private:
            continue
        marked = "".join(
            "".join(node.text or "" for node in run.iter(f"{W}t"))
            for run in paragraph.iter(f"{W}r")
            if (highlight := run.find(f"{W}rPr/{W}highlight")) is not None
            and highlight.get(W + "val") == "cyan"
        ).strip()
        if marked:
            found[number].append(marked)
    return found


def audit(source_dir, result_dir):
    for name in FILES:
        marks = source_marks(source_dir / (name + ".docx"))
        converted = json.loads((result_dir / (name + ".json")).read_text(encoding="utf-8"))
        questions = converted["draft"]["questions"]
        assert len(marks) == len(questions) == 40, name
        for question in questions:
            number = int(question["id"][1:])
            cyan = [normalize(text) for text in marks[number]]
            matching = []
            for option in question["options"]:
                # An option label can be highlighted in Word or generated from
                # numbering.xml while its complete text alone is highlighted.
                text = normalize(option["text"])
                label = option["id"]
                if text and any(value == text or value == f"{label}. {text}" or
                                value == f"{label}." for value in cyan):
                    matching.append(label)
            assert len(matching) == 1, (name, number, cyan, matching)
            assert question["acceptedAnswers"] == matching, (name, number, matching)
            assert question["reviewed"] is False
            public = json.dumps({k: question[k] for k in ("prompt", "context", "options")}, ensure_ascii=False)
            assert not any(token in public for token in ("answer-mark", "Giải Thích", "Tạm Dịch"))
        print(f"{name}: 40/40 cyan keys mapped to source options; private markers absent")


if __name__ == "__main__":
    audit(Path(sys.argv[1]), Path(sys.argv[2]))
