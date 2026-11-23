# HELIX — AI-Assisted Assignment Feedback & Personalized Explanation
## Technical Proposal — Part 1: Analysis & Architecture

> **Document Type:** Technical Proposal  
> **Prepared by:** Senior Software Architect  
> **Date:** 2026-11-09  
> **Status:** APPROVED FOR SPRINT PLANNING — Decisions confirmed by Team Leader  
> **Location:** `docs/development/ai-assignment-feedback-plan-part1.md`

---

## 10.1. Executive Summary

Tính năng **AI-Assisted Assignment Feedback & Personalized Explanation** tích hợp Gemini AI vào quy trình quản lý Assignment hiện có của HELIX, cho phép:

1. **Mentor** yêu cầu AI tạo explanation cho từng câu hỏi trong Exercise, review/edit/approve trước khi public, và nhận AI grading assistance cho câu hỏi Essay/FillBlank.
2. **Student** xem ngay feedback cá nhân hóa sau khi submit — đồng bộ cho MCQ, bất đồng bộ cho Essay.

**Phạm vi triển khai (đã xác nhận):** Chỉ áp dụng cho Assignment có **Interactive Exercise** (file PDF/Word đã được Mentor import và approve), bao gồm:
- Interactive Exercises chứa câu hỏi MCQ.
- Interactive Exercises chứa câu hỏi Essay.
- Interactive Exercises chứa **toàn bộ câu hỏi Essay** (Essay-only).
- **Không bao gồm:** Text-only assignments, file-upload assignments.

**AI Provider:** Google Gemini API — đã tích hợp sẵn qua `GeminiPersonalizationService` và `GeminiOptions`.

**AI Model:** Cho phép Mentor/Admin cấu hình API key và chọn model (xem OQ-06 đã resolved).

**Thời gian ước tính:** 4 Sprint (8 tuần), có thể song song hóa Backend và Frontend từ Sprint 2.

---

## 10.2. Requirement Analysis

### Functional Requirements

| ID | Requirement | Priority | Complexity | In Scope |
|---|---|---|---|---|
| FR-01 | Mentor generate AI explanation cho câu hỏi MC/Essay | High | High | ✅ |
| FR-02 | Mentor review AI-generated content | High | Low | ✅ |
| FR-03 | Mentor edit feedback content | High | Medium | ✅ |
| FR-04 | Mentor regenerate feedback (không ghi đè approved) | High | Medium | ✅ |
| FR-05 | Mentor approve/reject feedback | High | Medium | ✅ |
| FR-06 | AI grading assistance cho Essay submissions | High | High | ✅ |
| FR-07 | Feedback history với full versioning & audit trail | Medium | High | ✅ (Full) |
| FR-08 | Student xem immediate feedback sau submission | High | Medium | ✅ |
| FR-09 | Student xem MC explanation (correct/incorrect + misconception) | High | Medium | ✅ |
| FR-10 | Student xem Essay feedback (AI-proposed score, grammar, etc.) | High | High | ✅ |
| FR-11 | Student xem final Mentor feedback khi có | Medium | Low | ✅ |
| FR-12 | Assignment learning summary cho Student | Low | Medium | ❌ Deferred |

### Business Rules Analysis

| BR | Rule | Implementation Impact |
|---|---|---|
| BR-01 | AI không tự quyết đáp án đúng | AI chỉ đọc `AcceptedAnswers` đã có, không tạo answer key mới |
| BR-02 | Explanation phải được Mentor approve trước khi public | `QuestionFeedbackStatus.Approved` gate |
| BR-03 | Nội dung câu hỏi thay đổi → feedback cần review lại | Hash/checksum của question content, invalidate khi thay đổi → `NeedsReview` |
| BR-04 | Student chỉ xem feedback của chính mình | Authorization check: `submission.StudentId == currentUserId` |
| BR-05 | Không expose đáp án trước submission | `ExerciseRules.ForStudent()` đã xử lý; chỉ reveal sau khi submit |
| BR-06 | AI không tự cập nhật điểm chính thức | AI chỉ đề xuất `SuggestedScore`, Mentor xác nhận qua `GradeSubmission` hiện có |
| BR-07 | AI-proposed score ≠ Mentor-confirmed score | Phân biệt rõ: `suggestedScore` (AI) vs `grade.score` (Mentor) |
| BR-08 | Phân biệt AI-generated vs Mentor-edited feedback | `source: "ai" \| "mentor"` trong `ExerciseQuestionFeedback` |
| BR-09 | Feedback liên kết chính xác | FK → `assignment_id` + `question_id` (string trong DraftJson) + `submission_id` |
| BR-10 | AI failure không block Mentor | Try/catch graceful, fallback to manual |
| BR-11 | Regenerate không ghi đè approved feedback | Check status trước khi overwrite; `force=true` yêu cầu Mentor xác nhận |
| BR-12 | Student không truy cập submission của người khác | Authorization check theo `StudentId == currentUserId` |
| BR-13 | Student xem AI Essay feedback ngay sau submit (async) | Fire-and-forget sau `CreateSubmission`; Student poll cho Essay |
| BR-14 | MC explanation hiển thị ngay sau submit (nếu approved) | MCQ processed synchronously; `revealAnswers=true` reveal explanation |

### Edge Cases

1. **Exercise chưa approved** → Reject generate request (409).
2. **Essay-only exercise** → Chỉ Essay AI grading, không có MCQ misconceptions.
3. **AI timeout trong quá trình submit** → MCQ processed sync thành công; Essay `generation_status = failed`, không ảnh hưởng submission.
4. **Mentor approve feedback rồi edit nội dung câu hỏi** → Feedback mark `NeedsReview` dựa trên hash mới.
5. **Student submit nhiều lần (resubmission)** → Mỗi submission có `SubmissionAiFeedback` độc lập.
6. **Batch generate 200 câu** → Giới hạn max 30 questions per batch request (đã xác nhận).

---

## 10.3. Existing System Analysis

### ✅ Đã tồn tại — Tái sử dụng trực tiếp

| Component | Location | Reuse Plan |
|---|---|---|
| `GeminiPersonalizationService` | `Helix.Infrastructure/Services/` | Extend thêm 3 method mới |
| `IAiPersonalizationService` | `Helix.Application/Contracts/Services/` | Extend interface |
| `GeminiOptions` | `Helix.Infrastructure/Options/` | Extend thêm `FeedbackApiKey`, `FeedbackModel`, `MaxBatchSize` |
| `SendGeminiStructuredRequestAsync<T>` | `GeminiPersonalizationService` | Reuse pattern này cho cả AI flows |
| `ExerciseRules` | `Helix.Application/Features/Exercises/` | Reuse `ForStudent()`, `Evaluate()` |
| `ExerciseJson` | `Helix.Application/Features/Exercises/` | Reuse `Draft()`, `Write()`, `Read<T>()` |
| `ExerciseQuestionDto.Explanation` | `Helix.Application/Features/Exercises/DTOs/` | Field đã có; **không** sync vào DraftJson nữa (separate storage) |
| `StudentExerciseQuestionDto.Explanation` | Same | Reveal khi submitted — giữ nguyên; bổ sung từ separate store |
| `AssignmentExercise.DraftJson` | `Helix.Domain/Entities/` | **Không thay đổi** — feedback lưu riêng |
| `CreateSubmissionCommandHandler` | `Helix.Application/Features/Submissions/` | Extend để trigger MCQ sync + Essay async AI |
| `GradeSubmission` flow | `Helix.Application/Features/Grades/` | Reuse cho Mentor confirm AI score |
| `Submission.ExerciseSuggestedScore` | `Helix.Domain/Entities/Submission.cs` | Giữ cho auto-graded MCQ; `SubmissionAiFeedback.SuggestedScore` riêng cho Essay |
| `Grade.Feedback` | `Helix.Domain/Entities/Grade.cs` | Reuse cho Mentor-confirmed feedback |

### ⚠️ Cần mở rộng

| Component | Extension Needed |
|---|---|
| `GeminiOptions` | Thêm `FeedbackApiKey`, `FeedbackModel`, `MaxBatchSize` |
| `IAiPersonalizationService` | Thêm 3 method: generate explanation, analyze essay, generate misconception |
| `GetStudentExercise` handler | Merge approved explanations từ `ExerciseQuestionFeedbacks` table (separate store) |
| `CreateSubmission` handler | Trigger MCQ sync feedback + Essay async AI grading |
| `SaveExercise` handler | Tính hash khi save draft, invalidate `NeedsReview` khi content thay đổi |

### 🆕 Cần tạo mới

| Component | Reason |
|---|---|
| `ExerciseQuestionFeedback` entity | Lưu AI explanation + approval status per question |
| `ExerciseQuestionFeedbackVersion` entity | Full version history & audit trail (FR-07) |
| `SubmissionAiFeedback` entity | Lưu AI-suggested score + per-question feedback cho Student |
| Mentor Feedback Management endpoints | Generate, get status, update, approve, reject, regenerate |
| Student Feedback retrieval endpoint | `GET /submissions/{id}/ai-feedback` |
| Frontend AI Feedback Panel (Mentor) | UI review/approve workflow trong ExerciseEditorPage |
| Frontend Post-submission Review (Student) | Hiển thị explanations và Essay feedback trong ExercisePage |

---

## 10.4. Gap Analysis

```
REQUIREMENT                          CURRENT STATE              GAP
─────────────────────────────────────────────────────────────────────
AI generate explanation per Q        ❌ Không có               NEW
  - MCQ: correct + incorrect exp.    ❌                         NEW
  - Essay: rubric-based guidance     ❌                         NEW

Mentor review/approve workflow       ❌ Không có               NEW
  - Preview generated content        ❌                         NEW
  - Edit content                     ❌                         NEW  
  - Approve / Reject                 ❌                         NEW
  - Regenerate without overwrite     ❌                         NEW

Question explanation storage         ⚠️ Field có, cần separate  NEW TABLE
  - Approval status                  ❌                         NEW
  - Version history & audit trail    ❌                         NEW (Full FR-07)
  - Source (AI vs Mentor)            ❌                         NEW

Student view explanation (MC)        ⚠️ Field có, cần serve     EXTEND
  - From separate store (not Draft)  ❌                         NEW
  - Personalized misconception       ❌                         NEW (AI-generated)

AI Essay grading assistance          ❌ Không có               NEW
  - Per-submission AI score          ⚠️ ExerciseSuggestedScore  EXTEND (Essay separate)
  - Grammar/vocabulary analysis      ❌                         NEW
  - Improvement suggestions          ❌                         NEW

MCQ feedback synchronous             ❌ Không có               NEW (sync post-submit)
Essay feedback asynchronous          ❌ Không có               NEW (async + poll)

Custom AI model per assignment       ❌ Không có               NEW (GeminiOptions extend)

Assignment learning summary (FR-12)  ❌ Không có               DEFERRED
```

---

## 10.5. Proposed Technical Architecture

```
                    ┌─────────────────────────────────────────┐
                    │             HELIX FRONTEND              │
                    │                                         │
                    │  Mentor:                Student:        │
                    │  ExerciseEditorPage     ExercisePage    │
                    │  + AiFeedbackPanel      + PostSubmit    │
                    │  GradingPage            + EssayFeedback │
                    │  + AiGradingPanel       GradeFeedback   │
                    └──────────────┬──────────────────────────┘
                                   │ REST API
                    ┌──────────────▼──────────────────────────┐
                    │             HELIX.API                   │
                    │                                         │
                    │  ExerciseFeedbackController (NEW)       │
                    │  + POST feedback/generate               │
                    │  + GET  feedback                        │
                    │  + PUT  feedback/{qId}                  │
                    │  + POST feedback/{qId}/approve          │
                    │  + POST feedback/{qId}/reject           │
                    │  + POST feedback/{qId}/regenerate       │
                    │                                         │
                    │  SubmissionsController (extend)         │
                    │  + GET submissions/{id}/ai-feedback     │
                    └──────────────┬──────────────────────────┘
                                   │ MediatR
                    ┌──────────────▼──────────────────────────┐
                    │          HELIX.APPLICATION              │
                    │                                         │
                    │  Commands:                              │
                    │  GenerateExerciseFeedbackCommand        │
                    │  UpdateQuestionFeedbackCommand          │
                    │  ApproveQuestionFeedbackCommand         │
                    │  RejectQuestionFeedbackCommand          │
                    │  RegenerateQuestionFeedbackCommand      │
                    │  GenerateSubmissionAiFeedbackCommand    │
                    │                                         │
                    │  Queries:                               │
                    │  GetExerciseFeedbackStatusQuery         │
                    │  GetSubmissionAiFeedbackQuery           │
                    │                                         │
                    │  IAiPersonalizationService (extended)   │
                    └──────────────┬──────────────────────────┘
                                   │
                    ┌──────────────▼──────────────────────────┐
                    │          HELIX.INFRASTRUCTURE           │
                    │                                         │
                    │  GeminiPersonalizationService (extend)  │
                    │  + GenerateQuestionExplanationAsync     │
                    │  + AnalyzeEssaySubmissionAsync          │
                    │  + GenerateMisconceptionNoteAsync       │
                    │                                         │
                    │  EF Core Configurations (new entities)  │
                    │  Migrations                             │
                    └──────────────┬──────────────────────────┘
                                   │ HTTPS
                    ┌──────────────▼──────────────────────────┐
                    │      GOOGLE GEMINI API (existing)       │
                    │      Configurable model per feedback    │
                    │      Structured JSON output             │
                    └─────────────────────────────────────────┘
```

---

## 10.6. Database Design

### Lý do chọn Separate Storage (không sync vào DraftJson)

**Quyết định của Team Leader:** Không sync explanation vào DraftJson. Explanation được serve từ bảng `exercise_question_feedbacks` riêng biệt.

**Lý do:**
- DraftJson là contract của Exercise Editor — không nên mang AI concerns vào đây.
- Tránh risk Mentor save draft lại overwrite approved explanation.
- Full version history cần separate table (FR-07).
- Referential integrity rõ ràng hơn.

### Entity 1: `ExerciseQuestionFeedback`

```
exercise_question_feedbacks
─────────────────────────────────────────────────────
id                  BIGINT  PK  IDENTITY
assignment_id       BIGINT  FK → assignments NOT NULL
question_id         VARCHAR(64) NOT NULL   -- ID trong DraftJson
question_hash       VARCHAR(64) NOT NULL   -- SHA-256(kind|prompt|context|options|answers)
ai_content_json     TEXT    NULL           -- Raw AI-generated JSON
mentor_content_json TEXT    NULL           -- Nội dung sau Mentor edit
status              VARCHAR(20) NOT NULL DEFAULT 'pending'
source              VARCHAR(20) NOT NULL DEFAULT 'ai'
ai_model            VARCHAR(100) NULL
generation_attempt  SMALLINT DEFAULT 1
approved_by         BIGINT  NULL FK → users
approved_at         TIMESTAMPTZ NULL
rejection_reason    TEXT    NULL
created_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
updated_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP

UNIQUE (assignment_id, question_id)
INDEX  idx_eqf_assignment (assignment_id)
CHECK  status IN ('pending','approved','rejected','needs_review')
CHECK  source IN ('ai','mentor')
```

### Entity 2: `ExerciseQuestionFeedbackVersion` (FR-07 Full Versioning)

```
exercise_question_feedback_versions
─────────────────────────────────────────────────────
id                  BIGINT  PK  IDENTITY
feedback_id         BIGINT  FK → exercise_question_feedbacks NOT NULL
version_number      SMALLINT NOT NULL
content_json        TEXT    NOT NULL     -- Snapshot của content tại thời điểm
status_snapshot     VARCHAR(20) NOT NULL
source_snapshot     VARCHAR(20) NOT NULL
changed_by          BIGINT  FK → users NOT NULL
change_type         VARCHAR(30) NOT NULL
                    -- 'ai_generated' | 'mentor_edited' | 'approved'
                    -- | 'rejected' | 'regenerated' | 'needs_review'
change_note         TEXT    NULL         -- rejection reason hoặc ghi chú
created_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP

INDEX idx_eqfv_feedback (feedback_id)
CHECK change_type IN ('ai_generated','mentor_edited','approved','rejected','regenerated','needs_review')
```

### Entity 3: `SubmissionAiFeedback`

```
submission_ai_feedbacks
─────────────────────────────────────────────────────
id                  BIGINT  PK  IDENTITY
submission_id       BIGINT  FK → submissions UNIQUE NOT NULL
suggested_score     DECIMAL(6,2) NULL   -- Tổng AI-suggested score (Essay)
overall_feedback    TEXT    NULL
per_question_json   TEXT    NULL        -- JSON array per-question detail
ai_model            VARCHAR(100) NULL
generation_status   VARCHAR(20) NOT NULL DEFAULT 'pending'
failure_reason      TEXT    NULL
generated_at        TIMESTAMPTZ NULL
created_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
updated_at          TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP

INDEX idx_saf_submission (submission_id)
CHECK generation_status IN ('pending','generated','failed')
```

### ERD

```mermaid
erDiagram
    assignments {
        bigint assignment_id PK
        string title
        string status
    }
    assignment_exercises {
        bigint id PK
        bigint assignment_id FK
        string status
        text draft_json
    }
    exercise_question_feedbacks {
        bigint id PK
        bigint assignment_id FK
        string question_id
        string question_hash
        text ai_content_json
        text mentor_content_json
        string status
        string source
        bigint approved_by FK
        timestamptz approved_at
    }
    exercise_question_feedback_versions {
        bigint id PK
        bigint feedback_id FK
        smallint version_number
        text content_json
        string status_snapshot
        bigint changed_by FK
        string change_type
        timestamptz created_at
    }
    submissions {
        bigint submission_id PK
        bigint assignment_id FK
        bigint student_id FK
        string status
        decimal exercise_suggested_score
        text exercise_answers_json
    }
    submission_ai_feedbacks {
        bigint id PK
        bigint submission_id FK
        decimal suggested_score
        text overall_feedback
        text per_question_json
        string generation_status
        timestamptz generated_at
    }
    grades {
        bigint id PK
        bigint submission_id FK
        decimal score
        text feedback
        bool is_current
    }

    assignments ||--o{ assignment_exercises : "has"
    assignments ||--o{ exercise_question_feedbacks : "has"
    exercise_question_feedbacks ||--o{ exercise_question_feedback_versions : "versioned_by"
    submissions ||--o| submission_ai_feedbacks : "has"
    submissions ||--o{ grades : "has"
    assignments ||--o{ submissions : "receives"
```

### Migration Safety

- **Additive only**: 3 bảng mới, không alter bảng hiện có.
- DraftJson schema và `ExerciseRules` validation **không thay đổi**.
- `Submission.ExerciseSuggestedScore` giữ nguyên cho MCQ auto-grade; `SubmissionAiFeedback.SuggestedScore` dành riêng cho Essay AI score.

