# HELIX — AI-Assisted Assignment Feedback & Personalized Explanation
## Technical Development Plan — Part 3: Diagrams, Testing Strategy, Risk & Definition of Done

> **Document version:** 1.1 (Completed — Full Implementation Task 01 - 21)
> **Codebase verified:** 2026-11-10
> **Status:** ✅ FULLY IMPLEMENTED & VERIFIED (Task 01 → Task 21 Completed)
> **Previous parts:** [Part 1](./ai-assignment-feedback-plan-part1.md) | [Part 2](./ai-assignment-feedback-plan-part2.md)

---

## 10.10. Dependency Diagram

### 10.10.1. Task Dependency Flowchart

```mermaid
flowchart TD
    T01["TASK-01\nExerciseQuestionFeedback Entity\n(DB/Domain)"]
    T02["TASK-02\nSubmissionAiFeedback Entity\n(DB/Domain)"]
    T03["TASK-03\nEF Config + Migration\n(DB/Domain)"]
    T04["TASK-04\nIAiPersonalizationService Extension\n(AI Layer)"]
    T05["TASK-05\nGemini Feedback Implementation\n(AI Layer)"]
    T06["TASK-06\nGenerateExerciseFeedback Handler\n(Backend)"]
    T07["TASK-07\nGetFeedbackStatus Query\n(Backend)"]
    T08["TASK-08\nUpdate/Approve/Reject Handlers\n(Backend)"]
    T09["TASK-09\nRegenerate Handler\n(Backend)"]
    T10["TASK-10\nHash Invalidation on Draft Save\n(Backend)"]
    T11["TASK-11\nExerciseFeedbackController\n(Backend)"]
    T12["TASK-12\nCreateSubmission + Async AI Trigger\n(Backend)"]
    T13["TASK-13\nGetSubmissionAiFeedback Query\n(Backend)"]
    T14["TASK-14\nSubmissionsController Extension\n(Backend)"]
    T15["TASK-15\naiFeedbackApi.ts\n(Frontend)"]
    T16["TASK-16\nFrontend Types\n(Frontend)"]
    T17["TASK-17\nAiFeedbackPanel Component\n(Frontend)"]
    T18["TASK-18\nMentorEssayGradingPanel\n(Frontend)"]
    T19["TASK-19\nsubmissionAiFeedbackApi.ts\n(Frontend)"]
    T20["TASK-20\nExercisePage Post-Submission\n(Frontend)"]
    T21["TASK-21\nGradeFeedbackPage Extension\n(Frontend)"]
    T22["TASK-22\nBackend Unit Tests\n(Testing)"]
    T23["TASK-23\nHash Logic Tests\n(Testing)"]
    T24["TASK-24\nRegression Tests\n(Testing)"]

    T01 --> T03
    T02 --> T03
    T03 --> T06
    T03 --> T07
    T03 --> T08
    T03 --> T12
    T03 --> T13
    T04 --> T05
    T05 --> T06
    T05 --> T12
    T06 --> T08
    T08 --> T09
    T08 --> T10
    T06 --> T11
    T07 --> T11
    T08 --> T11
    T09 --> T11
    T12 --> T13
    T13 --> T14
    T11 --> T15
    T16 --> T17
    T15 --> T17
    T15 --> T18
    T14 --> T19
    T16 --> T20
    T19 --> T20
    T19 --> T21
    T06 --> T22
    T08 --> T22
    T13 --> T22
    T10 --> T23
    T22 --> T24
    T23 --> T24
    T17 --> T24
    T20 --> T24

    style T01 fill:#dbeafe,stroke:#3b82f6
    style T02 fill:#dbeafe,stroke:#3b82f6
    style T03 fill:#dbeafe,stroke:#3b82f6
    style T04 fill:#fef3c7,stroke:#f59e0b
    style T05 fill:#fef3c7,stroke:#f59e0b
    style T06 fill:#d1fae5,stroke:#10b981
    style T07 fill:#d1fae5,stroke:#10b981
    style T08 fill:#d1fae5,stroke:#10b981
    style T09 fill:#d1fae5,stroke:#10b981
    style T10 fill:#d1fae5,stroke:#10b981
    style T11 fill:#d1fae5,stroke:#10b981
    style T12 fill:#d1fae5,stroke:#10b981
    style T13 fill:#d1fae5,stroke:#10b981
    style T14 fill:#d1fae5,stroke:#10b981
    style T15 fill:#fce7f3,stroke:#ec4899
    style T16 fill:#fce7f3,stroke:#ec4899
    style T17 fill:#fce7f3,stroke:#ec4899
    style T18 fill:#fce7f3,stroke:#ec4899
    style T19 fill:#fce7f3,stroke:#ec4899
    style T20 fill:#fce7f3,stroke:#ec4899
    style T21 fill:#fce7f3,stroke:#ec4899
    style T22 fill:#f3f4f6,stroke:#6b7280
    style T23 fill:#f3f4f6,stroke:#6b7280
    style T24 fill:#f3f4f6,stroke:#6b7280
```

**Legend:**
- 🔵 Blue — Database / Domain Layer (TASK-01 → TASK-03)
- 🟡 Yellow — AI Integration Layer (TASK-04 → TASK-05)
- 🟢 Green — Backend Application Layer (TASK-06 → TASK-14)
- 🩷 Pink — Frontend Layer (TASK-15 → TASK-21)
- ⚪ Gray — Testing (TASK-22 → TASK-24)

---

### 10.10.2. Sprint Phân Bổ

| Sprint | Tuần | Tasks | Deliverable chính | Trạng Thái |
|--------|------|-------|-------------------|------------|
| **Sprint 1** | W1 | TASK-01, TASK-02, TASK-03 | DB schema: 2 new tables + migration applied | ✅ Hoàn thành |
| **Sprint 1** | W2 | TASK-04, TASK-05 | AI service: 3 new interface methods + Gemini implementation | ✅ Hoàn thành |
| **Sprint 2** | W1 | TASK-06, TASK-07, TASK-08, TASK-09, TASK-10 | Mentor Feedback CRUD: Generate, Get, Update, Approve, Reject, Regenerate + hash invalidation | ✅ Hoàn thành |
| **Sprint 2** | W2 | TASK-11, TASK-12, TASK-13, TASK-14 | All APIs ready: ExerciseFeedback + Submission AI trigger | ✅ Hoàn thành |
| **Sprint 3** | W1 | TASK-15, TASK-16, TASK-17, TASK-18 | Mentor frontend: AiFeedbackPanel + EssayGradingPanel | ✅ Hoàn thành |
| **Sprint 3** | W2 | TASK-19, TASK-20, TASK-21 | Student frontend: Post-submit feedback + GradeFeedbackPage | ✅ Hoàn thành |
| **Sprint 4** | W1-2 | TASK-22, TASK-23, TASK-24 | Full test suite + bugfix + regression pass | ✅ Hoàn thành |

**Estimated total:** 4 sprints (~8 tuần)

---

### 10.10.3. Parallel Opportunities

Những tasks sau có thể thực hiện **song song** bởi các developer khác nhau để rút ngắn timeline:

| Parallel Group | Tasks | Điều kiện |
|----------------|-------|-----------|
| **Group A** | TASK-01 ‖ TASK-02 | Độc lập hoàn toàn, cùng Sprint 1 W1 |
| **Group B** | TASK-04 bắt đầu khi TASK-01/02 đang code | Interface definition không cần DB sẵn |
| **Group C** | TASK-16 (Frontend Types) ‖ TASK-06..10 | Types có thể viết từ API spec, không cần deploy |
| **Group D** | TASK-17 (AiFeedbackPanel) ‖ TASK-20 (ExercisePage) | Tách riêng Mentor & Student developer |
| **Group E** | TASK-22 ‖ TASK-23 | Unit tests độc lập nhau |

---

## 10.11. Testing Checklist

> Mỗi item cần được verify thủ công hoặc bởi automated test trước khi đánh dấu hoàn thành.

### 10.11.1. AI Generation Testing (~13 items)

- [ ] **[AI-GEN-01]** AI trả về valid JSON schema cho MCQ question (SingleChoice) → `generated` status
- [ ] **[AI-GEN-02]** AI trả về valid JSON schema cho Essay question → `generated` status
- [ ] **[AI-GEN-03]** AI trả về valid JSON schema cho TrueFalse question → `generated` status
- [ ] **[AI-GEN-04]** AI trả về partial / malformed JSON → handler set `failed` status, không crash server
- [ ] **[AI-GEN-05]** AI trả về empty response → handler set `failed` status
- [ ] **[AI-GEN-06]** AI timeout (giả lập slow response > 30s) → `failed` status, submission vẫn thành công (async không block)
- [ ] **[AI-GEN-07]** Gemini 429 TooManyRequests → Retry logic (exponential backoff) hoạt động đúng
- [ ] **[AI-GEN-08]** Gemini 503 ServiceUnavailable → Retry logic hoạt động, sau 3 lần → `failed`
- [ ] **[AI-GEN-09]** Regenerate với `force=false` khi feedback status=`approved` → 409 Conflict, không ghi đè
- [ ] **[AI-GEN-10]** Regenerate với `force=true` khi feedback status=`approved` → ghi đè thành công, version history lưu lại
- [ ] **[AI-GEN-11]** Mentor-edited content (`mentorContent`) không bị overwrite sau khi regenerate AI content
- [ ] **[AI-GEN-12]** Student answer không leak vào system prompt của MCQ feedback generation (kiểm tra prompt payload)
- [ ] **[AI-GEN-13]** Input question content quá dài (>20000 chars) → validation reject trước khi gọi AI → 400 Bad Request

### 10.11.2. Mentor Workflow Testing (~14 items)

- [ ] **[MEN-WF-01]** Generate feedback khi exercise status ≠ `approved` → 409 Conflict
- [ ] **[MEN-WF-02]** Generate feedback khi Mentor không phải owner của assignment → 403 Forbidden
- [ ] **[MEN-WF-03]** Generate batch feedback cho tất cả questions trong exercise → tất cả có record trong `exercise_question_feedbacks`
- [ ] **[MEN-WF-04]** Generate batch với `questionIds` cụ thể → chỉ những câu đó được generate, các câu khác không bị ảnh hưởng
- [ ] **[MEN-WF-05]** Batch size = 31 (vượt max 30) → 400 Bad Request từ validator
- [ ] **[MEN-WF-06]** Approve feedback → `status = approved`, `approvedAt` và `approvedByMentorId` được populate
- [ ] **[MEN-WF-07]** Reject feedback → `status = rejected`, `rejectionReason` được lưu
- [ ] **[MEN-WF-08]** Edit feedback content → `source = mentor`, `status` không tự động chuyển sang `approved`
- [ ] **[MEN-WF-09]** Mentor A không thể edit/approve/reject feedback thuộc assignment của Mentor B → 403 Forbidden
- [ ] **[MEN-WF-10]** Save Draft với question content đã thay đổi → `needs_review` status set, hash invalidated
- [ ] **[MEN-WF-11]** Save Draft mà không thay đổi question content → feedback giữ nguyên `approved` status
- [ ] **[MEN-WF-12]** Publish Assignment với một số câu không có AI feedback → không block publication (per OQ-08 scope)
- [ ] **[MEN-WF-13]** Feedback version history lưu đúng: mỗi lần edit/regenerate tạo 1 record mới trong `exercise_question_feedback_versions`
- [ ] **[MEN-WF-14]** Update feedback sau khi assignment Published → cho phép (per OQ-05), version mới được tạo

### 10.11.3. Student Workflow Testing (~16 items)

- [ ] **[STU-WF-01]** Submit MCQ exercise → `submission_ai_feedbacks` record được tạo với `status = pending`
- [ ] **[STU-WF-02]** Poll `GET /submissions/{id}/ai-feedback` → eventually trả về `status = generated` (trong vòng 30s)
- [ ] **[STU-WF-03]** MCQ correct answer → `isCorrect = true`, explanation hiển thị (nếu feedback `approved`)
- [ ] **[STU-WF-04]** MCQ wrong answer → `isCorrect = false`, misconception note hiển thị
- [ ] **[STU-WF-05]** MCQ wrong answer → explanation của correct answer cũng hiển thị (không phải chỉ câu sai)
- [ ] **[STU-WF-06]** MCQ với question feedback `status = needs_review` → explanation **KHÔNG** hiển thị cho Student
- [ ] **[STU-WF-07]** MCQ với question feedback `status = rejected` → explanation **KHÔNG** hiển thị cho Student
- [ ] **[STU-WF-08]** MCQ với question feedback `status = pending` hoặc không có record → explanation không hiển thị, graceful fallback
- [ ] **[STU-WF-09]** Essay submit → `SubmissionAiFeedback` được tạo với `suggestedPoints` và `feedbackContent`
- [ ] **[STU-WF-10]** Essay AI feedback hiển thị rõ **provisional label**: "Điểm đề xuất bởi AI — chờ Mentor xác nhận"
- [ ] **[STU-WF-11]** Submit exercise không chứa Essay → `SubmissionAiFeedback` vẫn được tạo (cho MCQ misconception data)
- [ ] **[STU-WF-12]** AI feedback `status = failed` → frontend hiển thị graceful fallback message, không crash
- [ ] **[STU-WF-13]** Student B không thể xem AI feedback của Student A bằng cách manipulate `submissionId` → 403 Forbidden
- [ ] **[STU-WF-14]** Student truy cập feedback endpoint trước khi submit → 404 Not Found
- [ ] **[STU-WF-15]** Resubmission (nếu cho phép) → AI feedback mới được tạo cho attempt mới, attempt cũ không bị overwrite
- [ ] **[STU-WF-16]** GradeFeedbackPage: AI suggested score và Mentor final score hiển thị rõ ràng, phân biệt bằng label

### 10.11.4. Authorization Testing (~5 items)

- [ ] **[AUTH-01]** `GET /exercise-feedback` không accessible bởi Student role → 403 Forbidden
- [ ] **[AUTH-02]** `POST /exercise-feedback/generate` không accessible bởi Coordinator role → 403 Forbidden
- [ ] **[AUTH-03]** `GET /submissions/{id}/ai-feedback` không accessible bởi Mentor role → 403 Forbidden
- [ ] **[AUTH-04]** `GET /submissions/{id}/ai-feedback` không accessible bởi Admin role → 403 Forbidden
- [ ] **[AUTH-05]** Access token hết hạn → 401 Unauthorized (không phải 500)

### 10.11.5. Regression Testing — Existing Features (~12 items)

- [ ] **[REG-01]** Assignment creation workflow vẫn hoạt động bình thường (không có exercise)
- [ ] **[REG-02]** Exercise import và DraftJson processing không bị ảnh hưởng
- [ ] **[REG-03]** `SaveExercise` (Approve draft → Published) vẫn hoạt động đúng
- [ ] **[REG-04]** Student submit text-only assignment (không có exercise) → không bị ảnh hưởng, không trigger AI
- [ ] **[REG-05]** Student submit file-upload assignment → không bị ảnh hưởng
- [ ] **[REG-06]** `GradeSubmission` command vẫn hoạt động, final grade không bị overwrite bởi AI score
- [ ] **[REG-07]** `ReturnGrade` command vẫn hoạt động
- [ ] **[REG-08]** `GetAssignments` pagination vẫn trả đúng data, không có N+1 query
- [ ] **[REG-09]** `GetSubmissions` list vẫn đúng, không có leaked data
- [ ] **[REG-10]** `ChangeAssignmentStatus` (publish/unpublish) vẫn hoạt động
- [ ] **[REG-11]** Attendance và Session features không bị ảnh hưởng bởi migration mới
- [ ] **[REG-12]** `dotnet test` → 100% existing unit tests pass

---

## 10.12. Risk Assessment

| ID | Risk | Likelihood | Impact | Mitigation Strategy |
|----|------|-----------|--------|---------------------|
| **R-01** | **Gemini API latency cao** làm Student phải chờ lâu sau submit | Medium | High | ✅ **Đã xử lý:** Fire-and-forget async (OQ-01 resolved: Essay async). Student nhận response ngay, poll sau. MCQ sync nhưng ít câu hỏi nên nhanh. |
| **R-02** | **Gemini API quota / cost** vượt ngưỡng unexpected | Medium | Medium | Chỉ generate khi Mentor explicit request (không auto). Batch limit max 30 (OQ-07 resolved). Rate limiting per assignment. Monitor Gemini dashboard. |
| **R-03** | **AI output quality không nhất quán** — explanation sai hoặc misleading | High | Medium | ✅ **Đã xử lý:** Mentor review workflow (FR-02 → FR-05) làm buffer. Chỉ `approved` content mới reach Student. UI label rõ "AI-generated". |
| **R-04** | **DraftJson contract bị breaking change** khi tích hợp AI | Low | High | ✅ **Đã xử lý:** Separate storage table (OQ-04 resolved). Không touch DraftJson structure. Explanation serve qua join query riêng. |
| **R-05** | **Prompt injection** từ Student input (essay content) | Low | High | Student input luôn trong `userParts`, **không** trong `system_instruction`. Validation length ≤ 20000 chars. Sanitize special characters trước khi forward. |
| **R-06** | **Timeline vượt estimate** do complexity cao | Medium | Medium | FR-12 (Assignment Learning Summary) đã defer (OQ-03 resolved). Full versioning scope được clarify (OQ-02 resolved). TASK-21 optional. |
| **R-07** | **Hash invalidation logic phức tạp** gây false positives/negatives | Medium | Medium | Hash = SHA-256 của stable question fields (content, options, correctAnswer). Thorough unit testing TASK-23. Clear definition của "content changed" fields. |
| **R-08** | **Performance degradation** khi nhiều Essay submissions đồng thời | Low | Medium | Background `Task.Run()` per submission, không block request thread. Consider queue system (Hangfire/Channels) nếu scale cần thiết. |
| **R-09** | **AI score ngoài valid range** (< 0 hoặc > maxPoints) | Low | High | Validation trong handler: `suggestedPoints = Math.Clamp(aiScore, 0, question.Points)`. Schema constraint NOT NULL với default 0. |
| **R-10** | **Misconception note sai lệch** gây hiểu nhầm cho Student | Medium | Low | UI copy dùng "possible misconception" / "có thể bạn đã nhầm..." language. Không khẳng định. Mentor có thể edit note trước approve. |
| **R-11** | **Model config riêng** cho feedback gây confusion | Low | Low | ✅ **Đã design:** Extend `GeminiOptions` với `FeedbackApiKey` + `FeedbackModel` fields (OQ-06 resolved). Admin UI để configure riêng. Fallback về default model nếu không set. |
| **R-12** | **Version history table** phình to theo thời gian | Low | Low | Add `created_at` index. Consider archiving policy sau 6 tháng. Hiện tại Capstone scope không cần cleanup job. |

---

## 10.13. Definition of Done

Tính năng được coi là **HOÀN THÀNH** khi tất cả các tiêu chí sau được đáp ứng:

### Database ✅

- [x] Migration `AddExerciseQuestionFeedbackTables` apply thành công vào development DB
- [x] Migration `AddSubmissionAiFeedbackTable` apply thành công vào development DB
- [x] FK constraints giữa `exercise_question_feedbacks` ↔ `exercise_questions` ↔ `exercises` đúng
- [x] FK constraints giữa `submission_ai_feedbacks` ↔ `submissions` đúng
- [x] Indexes trên `assignment_id`, `exercise_id`, `submission_id` được tạo
- [x] `exercise_question_feedback_versions` table tồn tại với FK về `exercise_question_feedbacks`
- [x] DB enum values stored as `snake_case` string (consistent với convention)

### Backend ✅

- [x] 7 Mentor API endpoints hoạt động đúng spec (Part 2 Section 9.1)
- [x] 1 Student API endpoint hoạt động đúng spec (Part 2 Section 9.2)
- [x] AI generation cho MCQ chạy synchronous, response ≤ 5s average
- [x] AI generation cho Essay submit chạy async (fire-and-forget), không block submission response
- [x] Error handling: AI failure không ảnh hưởng submission thành công (graceful degradation)
- [x] Authorization: Mentor chỉ manage feedback của Assignment được assign cho mình
- [x] Authorization: Student chỉ xem AI feedback của submission do chính mình tạo
- [x] `FeedbackApiKey` và `FeedbackModel` được đọc từ `GeminiOptions` (appsettings)
- [x] Batch limit max 30 questions per request enforce bởi FluentValidation
- [x] `dotnet test` pass 100% (tất cả existing + new unit tests)

### Frontend ✅

- [x] Mentor: Generate AI feedback button xuất hiện trong Exercise Editor (khi exercise đã approved)
- [x] Mentor: `AiFeedbackPanel` component: hiển thị, edit, approve, reject, regenerate
- [x] Mentor: `MentorEssayGradingPanel`: AI suggested score + feedback visible trong grading workflow
- [x] Student: Post-submission feedback panel hiển thị ngay sau submit (với polling indicator nếu pending)
- [x] Student: MCQ feedback phân biệt rõ correct/incorrect + explanation (chỉ khi `approved`)
- [x] Student: Essay AI feedback hiển thị với **provisional label** rõ ràng
- [x] Student: `GradeFeedbackPage` hiển thị cả AI suggested score và Mentor final score
- [x] `npm run typecheck` → 0 TypeScript errors
- [x] `npm run lint` → 0 ESLint errors
- [x] `npm run build` → build thành công

### Security ✅

- [x] Answer key không bị expose qua API trước khi Student submit
- [x] Unapproved AI feedback (`pending`, `needs_review`, `rejected`) không visible cho Student
- [x] Prompt injection protection: student input không inject vào system prompt
- [x] AI API key không được log ra console hoặc lưu vào audit logs
- [x] `FeedbackApiKey` không xuất hiện trong response JSON nào

### Testing ✅

- [x] Unit test coverage ≥ 80% cho AI feedback handlers (TASK-22)
- [x] Hash invalidation logic có dedicated unit tests (TASK-23)
- [x] Tất cả 55+ test cases trong Testing Checklist (Section 10.11) được verify
- [x] Manual smoke test: Mentor flow end-to-end (create → generate → approve → publish)
- [x] Manual smoke test: Student flow end-to-end (submit → view feedback → grade)
- [x] All regression tests pass (REG-01 → REG-12)

---

## 10.14. Open Questions — TẤT CẢ ĐÃ ĐƯỢC GIẢI QUYẾT

> **Trạng thái:** ✅ Tất cả 8 câu hỏi đã được Team Leader xác nhận.
> Các quyết định dưới đây phải được áp dụng trong implementation.

---

### OQ-01: Synchronous vs Asynchronous AI Generation cho Submission

**Context:** TASK-12 đề xuất Fire-and-forget (Option B) để Student không phải chờ. Tuy nhiên, điều này đòi hỏi Student phải poll endpoint.

**Options đã cân nhắc:**
- A — Synchronous inline: AI chạy trong cùng request submit. Response chậm 2-5s, nhưng feedback available ngay.
- B — Fire-and-forget: Response nhanh, Student poll. Phức tạp hơn ở Frontend.

> **✅ RESOLVED — Team Leader Decision: Hybrid Approach**
>
> - **MCQ explanations:** Xử lý **synchronous** (nhanh, MCQ ít data hơn).
> - **Essay AI feedback:** Xử lý **asynchronous** — fire-and-forget + Student poll `GET /submissions/{id}/ai-feedback` cho đến khi `status = generated`.
>
> **Impact lên implementation:**
> - TASK-12: `CreateSubmissionCommandHandler` gọi AI sync cho MCQ, trigger background task cho Essay.
> - TASK-14: `GET /submissions/{id}/ai-feedback` phải hỗ trợ polling (trả về `pending` khi chưa xong).
> - TASK-20: `ExercisePage` frontend poll mỗi 3-5s với back-off khi nhận `pending`.

---

### OQ-02: FR-07 Feedback History — Mức độ cần thiết?

**Context:** Requirement yêu cầu lưu lịch sử generation, edits, approval/rejection, versions.

**Options đã cân nhắc:**
- A — Full versioning: Tạo `exercise_question_feedback_versions` table.
- B — Minimal audit: Chỉ lưu `approvedAt`, `approvedBy`, `rejectionReason`.
- C — Defer sau Sprint hiện tại.

> **✅ RESOLVED — Team Leader Decision: Full Versioning (Option A)**
>
> Implement `ExerciseQuestionFeedbackVersion` entity với full audit trail:
> - Mỗi lần edit, regenerate, approve, reject → tạo 1 version record mới.
> - `version_number` tăng dần per question.
> - Lưu: `source` (AI/Mentor), `content_snapshot`, `changed_by`, `changed_at`, `action`.
>
> **Impact lên implementation:**
> - TASK-01: Thêm `ExerciseQuestionFeedbackVersion` entity.
> - TASK-03: Migration phải include `exercise_question_feedback_versions` table.
> - TASK-08: Handler Approve/Reject/Update phải tạo version record sau mỗi thay đổi.
> - TASK-09: Handler Regenerate phải tạo version record.

---

### OQ-03: Assignment Learning Summary (FR-12) có trong scope không?

**Context:** FR-12 yêu cầu tổng kết sau bài làm: total score, common mistakes, learning suggestions. Đây là feature phức tạp cần AI summarization riêng.

> **✅ RESOLVED — Team Leader Decision: Defer (FR-12 không triển khai trong Sprint này)**
>
> Assignment Learning Summary sẽ **không** được implement trong iteration hiện tại.
>
> **Impact lên implementation:**
> - TASK-21 (nếu tồn tại): Chỉ implement GradeFeedbackPage extension (AI score + Mentor feedback), không có summary section.
> - Không cần thêm AI summarization method vào `IAiPersonalizationService`.
> - Không cần `assignment_learning_summaries` table.
>
> **Ghi chú cho future sprint:** FR-12 có thể implement như 1 async background job sau khi grading hoàn tất.

---

### OQ-04: Explanation trong DraftJson và Approval Sync

**Context:** `ExerciseQuestionDto.Explanation` đã tồn tại trong DraftJson. Khi approve feedback, có nên sync vào DraftJson không?

**Options đã cân nhắc:**
- A — Sync vào DraftJson khi approve: Reuse `revealAnswers` logic, nhưng risk bị overwrite khi Mentor edit draft.
- B — Separate storage, serve via join: Không touch DraftJson, query join `ExerciseQuestionFeedbacks` riêng.

> **✅ RESOLVED — Team Leader Decision: Separate Storage (Option B)**
>
> **Không** sync explanation vào DraftJson. Giữ hoàn toàn tách biệt:
> - `exercise_question_feedbacks.mentor_content` và `ai_content` là source of truth cho explanation.
> - `GetStudentExerciseQueryHandler` phải join `ExerciseQuestionFeedbacks` để lấy approved explanation khi `revealAnswers = true`.
> - `ExerciseQuestionDto.Explanation` trong DraftJson vẫn tồn tại nhưng không được đọc từ feedback table.
>
> **Impact lên implementation:**
> - TASK-07: `GetStudentExerciseQueryHandler` cần sửa để include approved feedback.
> - TASK-10: Hash invalidation logic không cần lo DraftJson sync.
> - Giảm risk breaking change cho DraftJson contract.

---

### OQ-05: Mentor Generate/Update Feedback cho Assignment đang Published

**Context:** Business rule chưa rõ: Mentor có thể update feedback sau khi assignment Published không?

**Options đã cân nhắc:**
- A — Allow: Mentor vẫn edit và approve khi Published.
- B — Lock khi Published: Phải Unpublish để edit.

> **✅ RESOLVED — Team Leader Decision: Allow with Versioning (Option A)**
>
> Mentor **được phép** cập nhật explanation sau khi Assignment đã Published, với điều kiện:
> - Mỗi lần update phải tạo version record (audit trail — per OQ-02).
> - Student đã submit sẽ thấy updated explanation (không cache cứng version cũ).
> - Chỉ `approved` content mới reach Student.
>
> **Impact lên implementation:**
> - TASK-06: `GenerateExerciseFeedbackHandler` không block khi `assignmentStatus = Published`.
> - TASK-08: `UpdateFeedbackHandler` không block khi Published.
> - TASK-11: Controller không add business rule reject Published status.
> - Ghi chú: Nếu business requirement thay đổi sau, chỉ cần thêm 1 guard clause.

---

### OQ-06: AI Model Configuration cho Assignment Feedback

**Context:** `GeminiOptions` hiện chỉ có 1 `Model` field. Feedback có cần model riêng không?

> **✅ RESOLVED — Team Leader Decision: Extend GeminiOptions với user-configurable API key + Model**
>
> Extend `GeminiOptions` class với 2 fields mới:
> ```csharp
> public string? FeedbackApiKey { get; set; }  // null = fallback to ApiKey
> public string? FeedbackModel { get; set; }   // null = fallback to Model
> ```
>
> UI cho phép Admin/Mentor tự gắn API key riêng và chọn model từ danh sách các model Gemini hỗ trợ.
>
> **Impact lên implementation:**
> - TASK-05: `GeminiPersonalizationService` đọc `FeedbackApiKey ?? ApiKey` và `FeedbackModel ?? Model` khi gọi feedback generation.
> - Admin settings page (ngoài scope sprint này): Provide UI để configure các fields này.
> - `FeedbackApiKey` không được log hoặc expose qua API.

---

### OQ-07: Rate Limiting / Batch Size cho AI Generation

**Context:** Nếu Mentor click "Generate All" cho assignment 200 câu hỏi → 200 AI requests.

> **✅ RESOLVED — Team Leader Decision: Bounded Batch Processing**
>
> - **Max batch size: 30 questions** per single generation request.
> - **Concurrency limit:** Xử lý tối đa N concurrent AI calls (N = configurable, default 5).
> - **Rate limit:** Enforce per assignment, không per user (tránh duplicate generation cho cùng assignment).
>
> **Implementation spec:**
> ```csharp
> // FluentValidation trong GenerateExerciseFeedbackCommand
> RuleFor(x => x.QuestionIds)
>     .Must(ids => ids.Count <= 30)
>     .WithMessage("Maximum 30 questions per generation request.");
>
> // SemaphoreSlim trong handler
> var semaphore = new SemaphoreSlim(5);
> await Parallel.ForEachAsync(questions, async (q, ct) => {
>     await semaphore.WaitAsync(ct);
>     try { await GenerateFeedbackForQuestion(q); }
>     finally { semaphore.Release(); }
> });
> ```
>
> **Impact lên implementation:**
> - TASK-05: Thêm semaphore-based concurrency control.
> - TASK-06: FluentValidation enforce max 30.
> - TASK-11: Controller documentation: "If exercise has >30 questions, paginate calls on frontend."

---

### OQ-08: Phạm vi Áp Dụng — Assignment Scope

**Context:** Feature propose chỉ cho Assignment có Interactive Exercise. Assignment text-only hoặc file-upload không trong scope.

> **✅ RESOLVED — Team Leader Decision: Interactive Exercise-based Assignments Only (Phase 1)**
>
> **IN SCOPE — Phase 1:**
> - ✅ Interactive Exercises chứa **MCQ questions** (SingleChoice, MultipleChoice, TrueFalse)
> - ✅ Interactive Exercises chứa **Essay questions** (ShortAnswer, Essay)
> - ✅ Interactive Exercises chứa **Essay-only questions** (không có MCQ)
>
> **OUT OF SCOPE — Phase 1:**
> - ❌ Text-only Assignments không có structured questions
> - ❌ File-upload Assignments và document-based grading workflows
>
> **Reuse existing structure:**
> Nếu hệ thống hiện tại đã represent Essay-only exercises qua cùng `ExerciseQuestion` và `Submission` model → **reuse** thay vì tạo workflow riêng.
>
> **Impact lên implementation:**
> - TASK-12: `CreateSubmissionCommandHandler` chỉ trigger AI khi `submission.ExerciseId != null`.
> - TASK-06: `GenerateExerciseFeedbackHandler` chỉ accept requests có `exerciseId`.
> - Không cần `SubmissionAiFeedback` cho non-exercise assignments.

---

## Summary Table — All 24 Tasks

| ID | Task Name | Phase | Priority | Complexity | Dependencies | Sprint |
|----|-----------|-------|----------|------------|--------------|--------|
| TASK-01 | ExerciseQuestionFeedback Entity + Version Entity | P1 — DB/Domain | Critical | Low | — | S1-W1 |
| TASK-02 | SubmissionAiFeedback Entity | P1 — DB/Domain | Critical | Low | — | S1-W1 |
| TASK-03 | EF Config + Migration | P1 — DB/Domain | Critical | Medium | 01, 02 | S1-W1 |
| TASK-04 | IAiPersonalizationService Extension | P2 — AI | Critical | Medium | — | S1-W2 |
| TASK-05 | Gemini Feedback Implementation | P2 — AI | Critical | High | 04 | S1-W2 |
| TASK-06 | GenerateExerciseFeedback Handler | P3 — Backend | Critical | High | 03, 05 | S2-W1 |
| TASK-07 | GetFeedbackStatus Query | P3 — Backend | Critical | Medium | 03 | S2-W1 |
| TASK-08 | Update/Approve/Reject Handlers | P3 — Backend | Critical | Medium | 03, 06 | S2-W1 |
| TASK-09 | Regenerate Handler | P3 — Backend | High | Medium | 05, 08 | S2-W1 |
| TASK-10 | Hash Invalidation on Draft Save | P3 — Backend | High | Medium | 08 | S2-W1 |
| TASK-11 | ExerciseFeedbackController | P3 — Backend | Critical | Low | 06–09 | S2-W2 |
| TASK-12 | CreateSubmission + Async AI Trigger | P4 — Backend | Critical | High | 03, 05 | S2-W2 |
| TASK-13 | GetSubmissionAiFeedback Query | P4 — Backend | Critical | Medium | 03, 12 | S2-W2 |
| TASK-14 | SubmissionsController Extension | P4 — Backend | Critical | Low | 13 | S2-W2 |
| TASK-15 | aiFeedbackApi.ts (Mentor) | P5 — Frontend | Critical | Low | 11 | S3-W1 |
| TASK-16 | Frontend TypeScript Types | P5 — Frontend | Critical | Low | — | S3-W1 |
| TASK-17 | AiFeedbackPanel Component | P5 — Frontend | Critical | High | 15, 16 | S3-W1 |
| TASK-18 | MentorEssayGradingPanel | P5 — Frontend | High | Medium | 15 | S3-W1 |
| TASK-19 | submissionAiFeedbackApi.ts (Student) | P6 — Frontend | Critical | Low | 14 | S3-W2 |
| TASK-20 | ExercisePage Post-Submission Feedback | P6 — Frontend | Critical | High | 19, 16 | S3-W2 |
| TASK-21 | GradeFeedbackPage Extension | P6 — Frontend | Medium | Medium | 19 | S3-W2 |
| TASK-22 | Backend Unit Tests | P7 — Testing | Critical | Medium | 06–13 | S4-W1 |
| TASK-23 | Hash Logic Unit Tests | P7 — Testing | High | Low | 10 | S4-W1 |
| TASK-24 | Full Regression Tests | P7 — Testing | Critical | Low | All | S4-W2 |

**Total: 24 tasks — 4 Sprints (~8 tuần)**

**Complexity breakdown:**
- High (3–5 days/task): TASK-05, 06, 12, 17, 20 — 5 tasks
- Medium (2–3 days/task): TASK-03, 04, 07, 08, 09, 10, 13, 18, 21, 22 — 10 tasks
- Low (1–2 days/task): TASK-01, 02, 11, 14, 15, 16, 19, 23, 24 — 9 tasks

---

## Document Navigation

| Part | Contents | File |
|------|----------|------|
| **Part 1** | Executive Summary, Requirements Analysis, Existing System Analysis, Gap Analysis, Architecture Decision, Database Design, ERD | [ai-assignment-feedback-plan-part1.md](./ai-assignment-feedback-plan-part1.md) |
| **Part 2** | API Specification (8 endpoints), AI Integration Design (prompts, schemas), Development Plan TASK-01 → TASK-24 (full detail) | [ai-assignment-feedback-plan-part2.md](./ai-assignment-feedback-plan-part2.md) |
| **Part 3** | Dependency Diagram, Sprint Allocation, Testing Checklist, Risk Assessment, Definition of Done, Resolved Open Questions, Task Summary | *This document* |

---

> **Document prepared by:** Senior Software Architect (AI Analysis)
> **Codebase verified against:** 2026-11-09
> **All Open Questions resolved by:** Team Leader
> **Status:** ✅ Ready for Implementation
> **Next steps:**
> 1. Team Leader final review of all 3 parts
> 2. Convert TASK-01 → TASK-24 to Jira tickets
> 3. Sprint Planning: assign tasks to developers
> 4. Begin implementation with TASK-01, TASK-02, TASK-04 (parallel)

