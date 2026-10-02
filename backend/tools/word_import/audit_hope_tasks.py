"""Independent read-only XML audit of the Hope grade-12 five-TASK family.

Usage: python audit_hope_tasks.py inventory.json docx_directory converted_json_directory
The C# converter JSON is checked against source Word XML, not reused to derive keys.
This verifies text/key provenance, not academic correctness or pixel-perfect layout.
"""

import json
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET
import zipfile

W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def plain(value):
    return " ".join(re.sub(r"</?u>", "", value or "").split())


def word_text(element):
    return "".join(node.text or "" for node in element.iter(W + "t"))


def source_tasks(path):
    with zipfile.ZipFile(path) as archive:
        root = ET.fromstring(archive.read("word/document.xml"))
    task = 0
    sections = {number: [] for number in range(1, 6)}
    underlines = {number: [] for number in range(1, 6)}
    key_lines = []
    in_key = False
    for block in root.find(W + "body"):
        if block.tag not in (W + "p", W + "tbl"):
            continue
        text = word_text(block).strip()
        if block.tag == W + "p" and text == "KEY":
            in_key = True
            continue
        if in_key:
            if text:
                key_lines.append(text)
            continue
        heading = re.match(r"TASK\s+([1-5])\s*[.:]?", text, re.I) if block.tag == W + "p" else None
        if heading:
            task = int(heading.group(1))
            continue
        if task and text:
            sections[task].append(text)
            for run in block.iter(W + "r"):
                marker = run.find(f"{W}rPr/{W}u")
                value = word_text(run).strip()
                if (marker is not None and marker.get(W + "val") not in ("none", "0")
                        and re.search(r"[^_\W]", value, re.U)):
                    underlines[task].append(value)
    keys = {number: {} for number in range(1, 6)}
    task = 0
    def add_key(task_number, item_number, answer):
        assert item_number not in keys[task_number], (path.name, task_number, item_number, "duplicate key")
        keys[task_number][item_number] = answer.upper()

    for line in key_lines:
        heading = re.fullmatch(r"Task\s+([1-5])\s*[.:]?\s*([A-D])?", line, re.I)
        if heading:
            task = int(heading.group(1))
            if heading.group(2):
                add_key(task, 1, heading.group(2))
            continue
        assert task, (path.name, "key before TASK")
        if task in (3, 4) and re.fullmatch(r"[A-D]", line, re.I):
            add_key(task, 1, line)
            continue
        matches = list(re.finditer(r"(\d{1,2})\s*[.)]\s*([A-D])(?=\d|\s|$)", line, re.I))
        assert matches and not re.sub(r"(\d{1,2})\s*[.)]\s*([A-D])(?=\d|\s|$)", "", line, flags=re.I).strip(), (path.name, line)
        for match in matches:
            number = int(match.group(1))
            add_key(task, number, match.group(2))
    return sections, keys, underlines


def audit(inventory, sources, results):
    count = 0
    questions = 0
    options = 0
    for record in inventory["records"]:
        path = record["path"]
        if not re.search(r"^12/BO.*?/Unit (?:[1-9]|10)\.docx$", path):
            continue
        name = re.search(r"Unit (\d+)\.docx$", path).group(1)
        source = sources / (record["id"] + ".docx")
        result = results / (record["id"] + ".json")
        if not result.exists():
            print(f"Unit {name}: not converted; source needs manual review")
            continue
        sections, keys, underlines = source_tasks(source)
        data = json.loads(result.read_text(encoding="utf-8"))["draft"]
        actual = data["questions"]
        expected_ids = [f"t{task}q{item}" for task in range(1, 6) for item in sorted(keys[task])]
        assert [q["id"] for q in actual] == expected_ids, (name, "question order/count")
        for question in actual:
            task, item = map(int, re.fullmatch(r"t(\d)q(\d+)", question["id"]).groups())
            raw = plain(" ".join(sections[task]))
            assert question["acceptedAnswers"] == [keys[task][item]], (name, question["id"], "key")
            assert question["sourcePage"] == task and question["reviewed"] is False
            assert [option["id"] for option in question["options"]] == list("ABCD"), (name, question["id"], "labels")
            for option in question["options"]:
                assert plain(option["text"]) in raw, (name, question["id"], option["id"], "option missing from source")
            if task == 5:
                assert plain(question["prompt"]) in raw, (name, question["id"], "reading prompt missing")
            assert "KEY" not in question["context"] and "<answer-mark>" not in json.dumps(question)
        for task in range(1, 6):
            output = " ".join(
                part for question in actual if question["sourcePage"] == task
                for part in [question["prompt"], question["context"],
                             *(option["text"] for option in question["options"])]
            )
            rendered = " ".join(re.findall(r"<u>(.*?)</u>", output, re.S))
            for value in underlines[task]:
                assert plain(value) in plain(rendered), (name, task, value, "underline lost")
        count += 1
        questions += len(actual)
        options += sum(len(q["options"]) for q in actual)
        print(f"Unit {name}: {len(actual)} source-ordered questions, {len(actual)*4} options and all keys checked")
    print(f"TOTAL: {count} DOCX, {questions} questions, {options} options")


if __name__ == "__main__":
    audit(json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")), Path(sys.argv[2]), Path(sys.argv[3]))
