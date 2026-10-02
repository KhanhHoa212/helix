# Local PDF exercise extraction

This helper preserves rendered source pages and produces text/OCR suggestions. It does not guarantee that arbitrary worksheets become complete questions. Mentor approval is mandatory before publication. Picture questions must retain their source crops; never infer missing clock digits or answer keys.

## Setup (from repository root)

Use Python 3.12 and install in an isolated virtual environment:

```powershell
py -3.12 -m venv backend/tools/pdf_import/.venv
backend/tools/pdf_import/.venv/Scripts/python.exe -m pip install -r backend/tools/pdf_import/requirements.txt
backend/tools/pdf_import/.venv/Scripts/python.exe backend/tools/pdf_import/extract.py --warmup
backend/tools/pdf_import/.venv/Scripts/python.exe -m unittest discover -s backend/tools/pdf_import -p "test_*.py"
```

Warmup downloads OCR models, not user documents. Provision model files before running the web worker. Extraction disables Python socket connections; apply OS/container egress and resource restrictions for deployment as well.

Configure these environment variables using **absolute paths on the API host** (do not commit machine-specific paths or credentials):

```text
LocalOcr__Enabled=true
LocalOcr__PythonPath=<absolute path to .venv/Scripts/python.exe>
LocalOcr__ScriptPath=<absolute path to extract.py>
LocalOcr__ModelDirectory=<absolute path to .ocr-models>
LocalOcr__TimeoutSeconds=600
```

On Linux the Python executable is `.venv/bin/python`. Restart the API after configuration. Existing R2 credentials and database configuration are still required. Uploaded source PDFs and rendered pages are private; only approved question crops go to students via short-lived signed URLs. Never attach a teacher answer PDF as a student-visible assignment attachment.

## Operation

- Create a draft assignment in the assigned class, then choose **PDF → Bài trực tuyến**.
- Upload a PDF of at most 50 MiB and 60 pages. The durable queue processes in the background; concurrency is one local OCR process per API instance.
- Compare every source page, enter missing questions, select required picture regions, check choices/keys/points and record excluded content. OCR is a draft, not an approval.
- Approve the exercise, then publish the assignment through its existing workflow. Published questions are immutable.
- Failed imports can be retried. Replacing the source file within an existing import is not implemented yet.
- Existing hard deadline applies. Objective scores are suggestions for the mentor; the existing grade-return workflow remains authoritative.

Safeguards include process timeout, bounded PDF/page/pixel/text sizes and temporary-directory cleanup. They are not an OS memory sandbox. This Python helper remains PDF-only. The API now supports native DOCX student MCQs through `LocalExerciseWordService`, independently of OCR configuration; see `docs/development/exercise-acceptance-word-hope-unit1.md`. Audio mapping and handwriting remain unsupported. Do not enable broadly until the acceptance checklist in `docs/development/exercise-import-plan.md` is closed.

## Verification boundary

Unit tests mock storage/database/OCR boundaries and do not exercise a deployed installation. The 20-page Grade 4 scan was processed locally, but page 1 clock digits were absent from OCR. A manually selected original clock crop displays correctly on the web; this is not proof of full-file automatic conversion accuracy.
