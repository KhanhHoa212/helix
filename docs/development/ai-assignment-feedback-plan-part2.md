# HELIX — AI-Assisted Assignment Feedback & Personalized Explanation
## Technical Proposal — Part 2: API Specification, AI Design & Development Plan

> **Document Type:** Technical Proposal  
> **Prepared by:** Senior Software Architect  
> **Date:** 2026-11-09  
> **Status:** APPROVED FOR SPRINT PLANNING  
> **Location:** `docs/development/ai-assignment-feedback-plan-part2.md`

---

## 10.7. API Specification

### Mentor Feedback Management Endpoints

Base path: `/api/assignments/{assignmentId:long}/exercise/feedback`  
Authorization: `Roles.Mentor` — phải là Mentor của Class chứa Assignment.

---

#### `POST /api/assignments/{id}/exercise/feedback/generate`
Trigger AI generation cho một hoặc nhiều câu hỏi.

```
Request Body:
{
  "questionIds": ["q_1", "q_2"],   // null = generate tất cả (max 30 per batch)
  "expectedUpdatedAt": "2026-11-09T10:00:00Z"
}

Response 202 Accepted:
{
  "questionsQueued": 5,
  "skipped": 1    // số câu skip vì đã approved & hash match
}

Errors:
  403 — Mentor không phải owner của assignment
  404 — Assignment không tồn tại
  409 — Exercise chưa có status "approved"
  422 — questionIds.Count > 30 (batch limit)
```

---

#### `GET /api/assignments/{id}/exercise/feedback`
Lấy toàn bộ feedback status để Mentor review.

```
Response 200:
{
  "assignmentId": 123,
  "feedbacks": [
    {
      "questionId": "q_1",
      "questionHash": "abc123...",
      "status": "approved",
      "source": "mentor",
      "aiContent": {
        "explanation": "...",
        "incorrectOptionExplanations": { "B": "...", "C": "..." },
        "relatedKnowledge": "...",
        "commonMisconceptions": "..."
      },
      "mentorContent": { ... },
      "approvedAt": "2026-11-09T11:00:00Z",
      "approvedBy": 42,
      "rejectionReason": null,
      "versionCount": 3,
      "lastChangedAt": "2026-11-09T11:00:00Z"
    }
  ]
}
```

---

#### `GET /api/assignments/{id}/exercise/feedback/{questionId}/history`
Lấy version history của một câu hỏi (FR-07).

```
Response 200:
{
  "questionId": "q_1",
  "versions": [
    {
      "versionNumber": 1,
      "changeType": "ai_generated",
      "contentJson": { ... },
      "statusSnapshot": "pending",
      "changedBy": 42,
      "changedByName": "Nguyen Van A",
      "createdAt": "2026-11-09T10:00:00Z",
      "changeNote": null
    },
    {
      "versionNumber": 2,
      "changeType": "mentor_edited",
      ...
    },
    {
      "versionNumber": 3,
      "changeType": "approved",
      ...
    }
  ]
}
```

---

#### `PUT /api/assignments/{id}/exercise/feedback/{questionId}`
Mentor edit nội dung feedback.

```
Request Body:
{
  "content": {
    "explanation": "The correct answer is A because...",
    "incorrectOptionExplanations": {
      "B": "Option B is incorrect because...",
      "C": "Option C confuses X with Y..."
    },
    "relatedKnowledge": "Present perfect tense usage",
    "commonMisconceptions": "Students often confuse..."
  }
}

Response 200: Updated QuestionFeedbackItem
// source → "mentor", status giữ nguyên (không tự approve)
// Tự động tạo version record với changeType = "mentor_edited"
```

---

#### `POST /api/assignments/{id}/exercise/feedback/{questionId}/approve`
Mentor approve feedback — sẽ hiển thị cho Student.

```
Request Body: {} (empty)

Response 200:
{
  "questionId": "q_1",
  "status": "approved",
  "approvedAt": "2026-11-09T11:30:00Z"
}

// Tạo version record với changeType = "approved"
// Sau approve: explanation được serve từ mentorContent (nếu có) hoặc aiContent
Errors:
  409 — status là "needs_review" và Mentor chưa re-review nội dung
```

---

#### `POST /api/assignments/{id}/exercise/feedback/{questionId}/reject`
Mentor reject feedback.

```
Request Body:
{
  "reason": "Nội dung giải thích chưa chính xác với ngữ cảnh bài học"
}

Response 200: { "status": "rejected" }
// Tạo version record với changeType = "rejected"
```

---

#### `POST /api/assignments/{id}/exercise/feedback/{questionId}/regenerate`
Yêu cầu AI tạo lại feedback.

```
Request Body:
{
  "force": false   // false = reject nếu status=approved (BR-11)
                   // true  = Mentor xác nhận muốn overwrite
}

Response 202: { "queued": true }

Errors:
  409 — force=false và status="approved" (phải dùng force=true)
// Tạo version record với changeType = "regenerated"
// Giữ nguyên mentorContent sau regenerate
```

---

### Student AI Feedback Endpoint

#### `GET /api/submissions/{submissionId}/ai-feedback`
Authorization: `Roles.Student` — chỉ Student sở hữu submission này.

```
Response 200:
{
  "submissionId": 456,
  "generationStatus": "generated",
  "suggestedScore": 8.5,
  "overallFeedback": "Great effort on this assignment...",
  "perQuestionFeedback": [
    {
      "questionId": "q_1",
      "kind": "SingleChoice",
      "studentAnswer": "B",
      "correctAnswer": "A",
      "isCorrect": false,
      "explanation": "...",                    // from approved feedback only
      "incorrectOptionExplanation": "...",
      "possibleMisconception": "..."           // AI-personalized
    },
    {
      "questionId": "q_3",
      "kind": "Essay",
      "suggestedPoints": 8.5,
      "maxPoints": 10,
      "feedback": "Your essay demonstrates...",
      "grammarIssues": ["Subject-verb agreement in paragraph 2"],
      "vocabularyNotes": ["Consider 'significant' instead of 'big'"],
      "strengths": ["Clear structure", "Relevant examples"],
      "improvements": ["Expand conclusion"]
    }
  ],
  "isAiProvisional": true,
  "mentorGrade": null    // { score, feedback, gradedAt } khi status = Returned
}

// generationStatus = "pending" → Client poll mỗi 3s (cho Essay)
// generationStatus = "failed"  → "AI feedback unavailable"
// MCQ feedback: synchronous, available ngay sau submit
// Essay feedback: asynchronous, poll until generated/failed

Errors:
  403 — submissionId không thuộc student hiện tại
  404 — submission không tồn tại
```

---

### Endpoints mở rộng (existing)

| Endpoint | Thay đổi |
|---|---|
| `GET /api/assignments/{id}/exercise/review` | Trả thêm `feedbackSummary`: `{ total, approved, pending, rejected, needsReview }` |
| `PUT /api/assignments/{id}/exercise/draft` | Sau khi save, tính lại question hash. Nếu hash thay đổi → mark feedback sang `needs_review` |
| `GET /api/assignments/{id}/exercise` (Student) | Explanation serve từ `ExerciseQuestionFeedbacks` table (approved only), không từ DraftJson |

---

## 10.8. AI Integration Design

### Hybrid Processing Model (Team Leader Decision)

**MCQ/TrueFalse/ShortAnswer:** Xử lý **đồng bộ** ngay sau submit.
- Determine `isCorrect` từ `ExerciseRules.Evaluate()` (đã có).
- Nếu `isCorrect = false` → gọi AI generate misconception note (nhẹ, nhanh <1s).
- Include approved explanation từ `ExerciseQuestionFeedbacks`.

**Essay/FillBlank:** Xử lý **bất đồng bộ** (fire-and-forget).
- Submission response trả về ngay.
- AI essay grading chạy background.
- Student poll `GET /submissions/{id}/ai-feedback` cho đến khi `generated`.

---

### Process A — Question Explanation Generation (Mentor flow)

**Trigger:** Mentor click "Generate AI Feedback" trong ExerciseEditorPage.

**Batch limit:** Max 30 questions per request (Team Leader: bounded batch, max 30).

**Prompt — MCQ/SingleChoice/TrueFalse:**

```
System Instruction:
You are an expert English language teacher creating educational feedback 
for Hope School students (HELIX platform).
Skill Area: {skillAreaName}.
Assignment Instructions: {assignmentInstructions or "Not specified"}.

Generate a structured explanation for this {kind} question.
Output valid JSON only.

RULES:
1. explanation: Why the correct answer is right. Clear, 2-4 sentences.
2. incorrectOptionExplanations: Why each wrong option is wrong (1-2 sentences each).
   Key: option ID string. Only include wrong options.
3. relatedKnowledge: Key English concept tested (1 sentence).
4. commonMisconceptions: What students typically confuse here (1-2 sentences).
5. Write in English appropriate for the learners.
6. NEVER change or suggest a different correct answer than provided.
7. Do NOT include student names or personal information.

User Parts:
Question Type: {kind}
Question: {prompt}
Context: {context}
Options: {options as JSON array}
Correct Answer(s): {acceptedAnswers as JSON array}
```

**Response Schema (MCQ):**
```json
{
  "type": "OBJECT",
  "properties": {
    "explanation": { "type": "STRING" },
    "incorrectOptionExplanations": {
      "type": "OBJECT",
      "additionalProperties": { "type": "STRING" }
    },
    "relatedKnowledge": { "type": "STRING" },
    "commonMisconceptions": { "type": "STRING" }
  },
  "required": ["explanation", "incorrectOptionExplanations", "relatedKnowledge", "commonMisconceptions"]
}
```

**Prompt — Essay/FillBlank (Grading Guide):**

```
System Instruction:
You are an expert English writing coach for Hope School (HELIX platform).
Skill Area: {skillAreaName}.

Analyze this open-ended question and generate a grading guide for Mentors.
This guide will help Mentor evaluate student essays consistently.
Output valid JSON only.

RULES:
1. scoringGuide: How to distribute points across criteria (2-3 sentences).
2. keyExpectedPoints: 3-5 bullet points of what a good answer should cover.
3. commonStudentErrors: 3-5 typical mistakes for this type of question.
4. feedbackGuidance: Template language for giving constructive feedback.
5. Do NOT generate a sample answer that students could copy verbatim.

User Parts:
Question: {prompt}
Context: {context}
Max Points: {points}
```

**Response Schema (Essay guide):**
```json
{
  "type": "OBJECT",
  "properties": {
    "scoringGuide": { "type": "STRING" },
    "keyExpectedPoints": { "type": "ARRAY", "items": { "type": "STRING" } },
    "commonStudentErrors": { "type": "ARRAY", "items": { "type": "STRING" } },
    "feedbackGuidance": { "type": "STRING" }
  },
  "required": ["scoringGuide", "keyExpectedPoints", "commonStudentErrors", "feedbackGuidance"]
}
```

---

### Process B — Personalized Submission Feedback (Student flow)

#### B1. MCQ Misconception Note (Synchronous)

**Trigger:** Student submits, question is wrong, approved explanation exists.

```
System Instruction:
You are a brief, encouraging English learning assistant.
Given a student's wrong answer, suggest ONE likely misconception in 1 sentence.
Write in English. Be encouraging, not critical.
Output valid JSON only.

User Parts:
Question: {prompt}
Student chose: {studentOptionText} (ID: {studentAnswer})
Correct answer: {correctOptionText} (ID: {correctAnswer})
Brief reason correct is right: {approvedExplanation, truncated to 500 chars}
```

**Response Schema:**
```json
{
  "type": "OBJECT",
  "properties": {
    "possibleMisconception": { "type": "STRING" }
  },
  "required": ["possibleMisconception"]
}
```

> **Input sanitization:** Student answer options are from pre-defined `ExerciseOptionDto.Text` (not free text), so prompt injection risk is low. Free text answers (ShortAnswer) are placed in `userParts` only, never in `system_instruction`.

---

#### B2. Essay Submission Grading (Asynchronous)

**Trigger:** After submission saved, background task fires for Essay/FillBlank questions.

```
System Instruction:
You are an expert English writing evaluator for Hope School (HELIX platform).
Evaluate the student's essay objectively based on the rubric provided.
You MUST NOT modify the official grade — only suggest a score.
Skill Area: {skillAreaName}.
Output valid JSON only.

EVALUATION CRITERIA:
- Content & Task Achievement: Does the student address the question adequately?
- Grammar & Accuracy: Correct use of English grammar structures
- Vocabulary Range: Appropriate and varied word choice
- Coherence & Organization: Logical structure and cohesive flow

User Parts:
Question: {prompt}
Context: {context}
Max Points: {maxPoints}
Grading Guide: {mentorScoringGuide or "Evaluate holistically based on the criteria above"}
Expected Key Points: {keyExpectedPoints as list, or "Not specified"}

Student Answer:
{studentAnswer}  // max 20000 chars — validated by ExerciseRules
```

**Response Schema (Essay grading):**
```json
{
  "type": "OBJECT",
  "properties": {
    "suggestedPoints": { "type": "NUMBER" },
    "evaluationSummary": { "type": "STRING" },
    "grammarIssues": { "type": "ARRAY", "items": { "type": "STRING" } },
    "vocabularyNotes": { "type": "ARRAY", "items": { "type": "STRING" } },
    "strengths": { "type": "ARRAY", "items": { "type": "STRING" } },
    "improvements": { "type": "ARRAY", "items": { "type": "STRING" } },
    "contentAnalysis": { "type": "STRING" }
  },
  "required": ["suggestedPoints", "evaluationSummary", "grammarIssues", "strengths", "improvements"]
}
```

> **Post-processing:** `suggestedPoints = Clamp(0, maxPoints)` trước khi lưu DB.

---

### AI Configuration (OQ-06 Resolved)

**Team Leader Decision:** Cho phép cấu hình API key và model riêng cho feedback feature.

Mở rộng `GeminiOptions`:
```csharp
public sealed class GeminiOptions
{
    // ... existing fields ...

    // Feedback-specific overrides (optional)
    // If null, falls back to main ApiKey / Model
    public string? FeedbackApiKey { get; set; }
    public string? FeedbackModel { get; set; }
    public int MaxFeedbackBatchSize { get; set; } = 30;  // Team Leader: max 30
}
```

Handler sẽ chọn: `FeedbackApiKey ?? ApiKey` và `FeedbackModel ?? Model`.

---

### Error Handling & Resilience

| Scenario | Handling |
|---|---|
| AI timeout (>60s) | Mark `generation_status = 'failed'`; Student thấy "Feedback đang được xử lý — liên hệ Mentor" |
| AI trả về invalid JSON | Retry 1 lần (existing retry pattern); nếu vẫn fail → `failed` với `failure_reason` |
| Gemini 429 TooManyRequests | Retry với exponential backoff (existing pattern trong `GeminiPersonalizationService`) |
| Gemini 503 ServiceUnavailable | Retry với exponential backoff |
| Submission có Essay nhưng AI fail | Submission vẫn thành công; AI feedback status = `failed` |
| `suggestedPoints` ngoài range | Clamp về [0, maxPoints] trong handler |
| Essay answer quá dài | Validated trước bởi `ExerciseRules.ValidateAnswers()` (max 20000 chars) |
| Student answer trong Essay injected content | Essay text trong `userParts` (không phải `system_instruction`) — đủ an toàn |
| Batch vượt quá 30 questions | 422 Validation Error trả về ngay trước khi gọi AI |
| Generate khi đang có pending generation | 409 Conflict — đợi hoặc dùng cancel |
| FeedbackApiKey không được set | Fallback sang ApiKey chính |

---

## 10.9. Detailed Development Plan

### Phase 1: Database & Domain — Sprint 1, Week 1

---

#### TASK-01 — Tạo Entity `ExerciseQuestionFeedback` và `ExerciseQuestionFeedbackVersion`

**Layer:** Domain  
**Priority:** High | **Complexity:** Low  
**Dependencies:** None

**Affected Files (create):**
- `backend/src/Helix.Domain/Entities/ExerciseQuestionFeedback.cs`
- `backend/src/Helix.Domain/Entities/ExerciseQuestionFeedbackVersion.cs`
- `backend/src/Helix.Domain/Enums/QuestionFeedbackStatus.cs`
- `backend/src/Helix.Domain/Enums/FeedbackChangeType.cs`

**Implementation Details:**

```csharp
// QuestionFeedbackStatus.cs
public enum QuestionFeedbackStatus
{
    Pending = 0, Approved = 1, Rejected = 2, NeedsReview = 3
}

// FeedbackChangeType.cs
public enum FeedbackChangeType
{
    AiGenerated = 0, MentorEdited = 1, Approved = 2,
    Rejected = 3, Regenerated = 4, NeedsReview = 5
}

// ExerciseQuestionFeedback.cs
public class ExerciseQuestionFeedback : BaseEntity
{
    public long AssignmentId { get; set; }
    public string QuestionId { get; set; } = string.Empty;
    public string QuestionHash { get; set; } = string.Empty;
    public string? AiContentJson { get; set; }
    public string? MentorContentJson { get; set; }
    public QuestionFeedbackStatus Status { get; set; } = QuestionFeedbackStatus.Pending;
    public string Source { get; set; } = "ai";
    public string? AiModel { get; set; }
    public short GenerationAttempt { get; set; } = 1;
    public long? ApprovedBy { get; set; }
    public DateTimeOffset? ApprovedAt { get; set; }
    public string? RejectionReason { get; set; }

    public virtual Assignment Assignment { get; set; } = null!;
    public virtual User? Approver { get; set; }
    public virtual ICollection<ExerciseQuestionFeedbackVersion> Versions { get; set; } = new List<ExerciseQuestionFeedbackVersion>();
}

// ExerciseQuestionFeedbackVersion.cs
public class ExerciseQuestionFeedbackVersion
{
    public long Id { get; set; }
    public long FeedbackId { get; set; }
    public short VersionNumber { get; set; }
    public string ContentJson { get; set; } = string.Empty;
    public string StatusSnapshot { get; set; } = string.Empty;
    public string SourceSnapshot { get; set; } = string.Empty;
    public long ChangedBy { get; set; }
    public FeedbackChangeType ChangeType { get; set; }
    public string? ChangeNote { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public virtual ExerciseQuestionFeedback Feedback { get; set; } = null!;
    public virtual User Changer { get; set; } = null!;
}
```

**Acceptance Criteria:**
- Entities compile thành công
- Enum values khớp với DB constraint check

---

#### TASK-02 — Tạo Entity `SubmissionAiFeedback`

**Layer:** Domain  
**Priority:** High | **Complexity:** Low  
**Dependencies:** None

**Affected Files (create):**
- `backend/src/Helix.Domain/Entities/SubmissionAiFeedback.cs`
- `backend/src/Helix.Domain/Enums/AiFeedbackGenerationStatus.cs`

**Implementation Details:**
```csharp
public enum AiFeedbackGenerationStatus { Pending = 0, Generated = 1, Failed = 2 }

public class SubmissionAiFeedback
{
    public long Id { get; set; }
    public long SubmissionId { get; set; }
    public decimal? SuggestedScore { get; set; }
    public string? OverallFeedback { get; set; }
    public string? PerQuestionJson { get; set; }
    public string? AiModel { get; set; }
    public AiFeedbackGenerationStatus GenerationStatus { get; set; } = AiFeedbackGenerationStatus.Pending;
    public string? FailureReason { get; set; }
    public DateTimeOffset? GeneratedAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public virtual Submission Submission { get; set; } = null!;
}
```

**Acceptance Criteria:**
- Entity compile thành công
- Relationship 1-1 với `Submission`

---

#### TASK-03 — EF Core Configuration và Migration

**Layer:** Infrastructure + Database  
**Priority:** High | **Complexity:** Medium  
**Dependencies:** TASK-01, TASK-02

**Affected Files:**
- Create: `backend/src/Helix.Infrastructure/Persistence/Configurations/ExerciseQuestionFeedbackConfiguration.cs`
- Create: `backend/src/Helix.Infrastructure/Persistence/Configurations/ExerciseQuestionFeedbackVersionConfiguration.cs`
- Create: `backend/src/Helix.Infrastructure/Persistence/Configurations/SubmissionAiFeedbackConfiguration.cs`
- Modify: `backend/src/Helix.Infrastructure/Persistence/ApplicationDbContext.cs` — thêm 3 DbSet
- Modify: `backend/src/Helix.Application/Contracts/Persistence/IApplicationDbContext.cs` — thêm 3 DbSet
- Create: Migration (EF Core generated)

**Key Constraints:**
- `exercise_question_feedbacks`: UNIQUE `(assignment_id, question_id)`, INDEX `assignment_id`, CHECK status/source
- `exercise_question_feedback_versions`: INDEX `feedback_id`, CHECK `change_type`
- `submission_ai_feedbacks`: UNIQUE `submission_id`, CHECK `generation_status`
- FK `exercise_question_feedbacks.assignment_id` → `assignments` ON DELETE CASCADE
- FK `submission_ai_feedbacks.submission_id` → `submissions` ON DELETE CASCADE
- FK `exercise_question_feedback_versions.feedback_id` → `exercise_question_feedbacks` ON DELETE CASCADE

**Acceptance Criteria:**
- `dotnet ef migrations add` thành công, không conflict
- Migration apply thành công vào PostgreSQL
- Existing unit tests vẫn pass

---

### Phase 2: AI Service Extension — Sprint 1, Week 2

---

#### TASK-04 — Mở rộng `GeminiOptions` và `IAiPersonalizationService`

**Layer:** Infrastructure + Application  
**Priority:** High | **Complexity:** Medium  
**Dependencies:** None (parallel với TASK-01-03)

**Affected Files:**
- Modify: `backend/src/Helix.Infrastructure/Options/GeminiOptions.cs`
- Create: `backend/src/Helix.Application/Features/AiFeedback/DTOs/QuestionExplanationDto.cs`
- Create: `backend/src/Helix.Application/Features/AiFeedback/DTOs/EssayFeedbackDto.cs`
- Modify: `backend/src/Helix.Application/Contracts/Services/IAiPersonalizationService.cs`

**New methods on interface:**
```csharp
Task<QuestionExplanationDto> GenerateQuestionExplanationAsync(
    string questionKind, string prompt, string context,
    IReadOnlyList<ExerciseOptionDto> options,
    IReadOnlyList<string> acceptedAnswers,
    string skillAreaName, string? assignmentInstructions,
    CancellationToken cancellationToken = default);

Task<EssaySubmissionFeedbackDto> AnalyzeEssaySubmissionAsync(
    string questionPrompt, string questionContext,
    string studentAnswer, decimal maxPoints, string skillAreaName,
    string? scoringGuide, IReadOnlyList<string>? keyExpectedPoints,
    CancellationToken cancellationToken = default);

Task<string> GenerateMisconceptionNoteAsync(
    string questionPrompt, string studentOptionText,
    string correctOptionText, string? approvedExplanation,
    CancellationToken cancellationToken = default);
```

**Acceptance Criteria:**
- Interface compiles thành công
- `GeminiOptions` có `FeedbackApiKey`, `FeedbackModel`, `MaxFeedbackBatchSize = 30`

---

#### TASK-05 — Implement 3 AI methods trong `GeminiPersonalizationService`

**Layer:** Infrastructure  
**Priority:** High | **Complexity:** High  
**Dependencies:** TASK-04

**Affected Files:**
- Modify: `backend/src/Helix.Infrastructure/Services/GeminiPersonalizationService.cs`

**Implementation Details:**
- Reuse `SendGeminiStructuredRequestAsync<TResult>` pattern (đã chuẩn)
- Dùng `FeedbackApiKey ?? ApiKey` và `FeedbackModel ?? Model` cho feedback methods
- `temperature = 0.2` cho MCQ explanation (nhất quán)
- `temperature = 0.3` cho Essay grading (balanced)
- `temperature = 0.2` cho misconception note (ngắn, nhất quán)
- `thinkingBudget = 0` giữ nguyên (existing pattern)
- Student answer trong `userParts` only — không inject vào `system_instruction`
- `suggestedPoints` được clamp về [0, maxPoints] sau khi nhận từ AI

**Acceptance Criteria:**
- 3 methods implement và compile thành công
- Manual integration test với Gemini API key trả về valid structured output
- AI timeout, rate limit, invalid JSON → `ConflictException` phù hợp (existing pattern)
- Student Essay text không xuất hiện trong system_instruction của payload

---

### Phase 3: Mentor Feedback Backend — Sprint 2, Week 1

---

#### TASK-06 — `GenerateExerciseFeedbackCommandHandler`

**Layer:** Application  
**Priority:** High | **Complexity:** High  
**Dependencies:** TASK-03, TASK-05

**Affected Files (create):**
- `backend/src/Helix.Application/Features/AiFeedback/Commands/GenerateExerciseFeedback/GenerateExerciseFeedbackCommand.cs`
- `backend/src/Helix.Application/Features/AiFeedback/Commands/GenerateExerciseFeedback/GenerateExerciseFeedbackCommandHandler.cs`
- `backend/src/Helix.Application/Features/AiFeedback/Commands/GenerateExerciseFeedback/GenerateExerciseFeedbackCommandValidator.cs`
- `backend/src/Helix.Application/Features/AiFeedback/Helpers/QuestionHasher.cs`

**Command:** `record GenerateExerciseFeedbackCommand(long AssignmentId, IReadOnlyList<string>? QuestionIds, DateTimeOffset? ExpectedUpdatedAt) : IRequest<GenerateFeedbackResultDto>`

**Handler Logic:**
1. Verify Mentor ownership của Assignment (reuse `AssignmentAccess` pattern)
2. Load `AssignmentExercise` — phải `Status == "approved"` → else 409
3. Parse DraftJson → `questions`
4. Filter theo `QuestionIds` (null = tất cả); validate count ≤ 30
5. Compute `questionHash` = SHA-256 of `{kind}|{prompt}|{context}|{sortedOptionIds+Texts}|{sortedAcceptedAnswers}`
6. Load existing feedbacks: skip nếu `status=approved` AND `hash matches`
7. For each question to generate:
   - Call appropriate AI method based on `question.Kind`
   - Upsert `ExerciseQuestionFeedback` với `status=Pending`, `source="ai"`
   - Append `ExerciseQuestionFeedbackVersion` với `changeType=AiGenerated`
8. Return `{ questionsGenerated, skipped }`

**Acceptance Criteria:**
- Mentor không phải owner → 403
- Exercise chưa approved → 409
- QuestionIds.Count > 30 → 422
- Approved feedback với matching hash → skip (không overwrite, BR-11)
- AI failure cho 1 câu không rollback các câu đã thành công
- Version record được tạo cho mỗi generation

---

#### TASK-07 — `GetExerciseFeedbackStatusQuery` và `GetFeedbackVersionHistoryQuery`

**Layer:** Application  
**Priority:** High | **Complexity:** Medium  
**Dependencies:** TASK-03

**Affected Files (create):**
- `backend/src/Helix.Application/Features/AiFeedback/Queries/GetExerciseFeedbackStatus/`
- `backend/src/Helix.Application/Features/AiFeedback/Queries/GetFeedbackVersionHistory/`
- `backend/src/Helix.Application/Features/AiFeedback/DTOs/ExerciseFeedbackSummaryDto.cs`
- `backend/src/Helix.Application/Features/AiFeedback/DTOs/FeedbackVersionDto.cs`

**Implementation:**
- `GetExerciseFeedbackStatus`: Load tất cả feedbacks + count versions. Auth: Mentor ownership.
- `GetFeedbackVersionHistory`: Load versions ordered by `VersionNumber ASC`. Auth: Mentor ownership.

**Acceptance Criteria:**
- Chỉ Mentor của Assignment được xem
- Versions trả về đúng thứ tự chronological

---

#### TASK-08 — `UpdateQuestionFeedbackCommand`, `ApproveQuestionFeedbackCommand`, `RejectQuestionFeedbackCommand`

**Layer:** Application  
**Priority:** High | **Complexity:** Medium  
**Dependencies:** TASK-03, TASK-06

**Affected Files (create):**
- `backend/src/Helix.Application/Features/AiFeedback/Commands/UpdateQuestionFeedback/`
- `backend/src/Helix.Application/Features/AiFeedback/Commands/ApproveQuestionFeedback/`
- `backend/src/Helix.Application/Features/AiFeedback/Commands/RejectQuestionFeedback/`

**Update logic:**
- Save vào `MentorContentJson`; set `source = "mentor"`; giữ nguyên `status`
- Append version với `changeType = MentorEdited`

**Approve logic:**
- Nếu `status = NeedsReview` → allow approve (Mentor đã review nội dung mới)
- Set `status = Approved`, `approved_by`, `approved_at`
- Append version với `changeType = Approved`
- **Không** sync vào DraftJson (Team Leader: separate storage)

**Reject logic:**
- Set `status = Rejected`, `rejection_reason`
- Append version với `changeType = Rejected`, `changeNote = reason`

**Acceptance Criteria:**
- Edit không tự approve
- Approve ghi đúng `approvedBy` và `approvedAt`
- Reject cần có reason (validated)
- Version record tạo cho mỗi action

---

#### TASK-09 — `RegenerateQuestionFeedbackCommand`

**Layer:** Application  
**Priority:** High | **Complexity:** Medium  
**Dependencies:** TASK-05, TASK-08

**Affected Files (create):**
- `backend/src/Helix.Application/Features/AiFeedback/Commands/RegenerateQuestionFeedback/`

**Logic:**
- If `status = Approved` AND `force = false` → 409 ConflictException (BR-11)
- If `force = true` → allowed (Mentor xác nhận muốn overwrite)
- Call AI, increment `generation_attempt`, reset `status = Pending`
- Giữ nguyên `MentorContentJson` (không xóa)
- Append version với `changeType = Regenerated`

**Acceptance Criteria:**
- `force=false` + approved → 409
- `force=true` + approved → regenerate thành công
- `generation_attempt` tăng mỗi lần regenerate
- `MentorContentJson` không bị xóa

---

#### TASK-10 — Hash Invalidation khi SaveExercise

**Layer:** Application  
**Priority:** High | **Complexity:** Medium  
**Dependencies:** TASK-08

**Affected Files (modify):**
- `backend/src/Helix.Application/Features/Exercises/Commands/SaveExercise/SaveExerciseCommandHandler.cs`

**Logic sau khi save Draft thành công:**
1. Load tất cả `ExerciseQuestionFeedbacks` cho assignment
2. Với mỗi feedback, tính hash mới của question tương ứng
3. Nếu `newHash != stored QuestionHash` và `status ∈ {Approved, Pending}`:
   - Set `status = NeedsReview`, update `QuestionHash`
   - Append version với `changeType = NeedsReview`, `changeNote = "Question content changed"`
4. Lưu tất cả changes

**Acceptance Criteria:**
- BR-03: Thay đổi câu hỏi → feedback `NeedsReview`
- Hash giống nhau → không thay đổi status
- Feedback `Rejected` không bị ảnh hưởng bởi hash change

---

#### TASK-11 — `ExerciseFeedbackController`

**Layer:** API  
**Priority:** High | **Complexity:** Low  
**Dependencies:** TASK-06, TASK-07, TASK-08, TASK-09

**Affected Files (create):**
- `backend/src/Helix.API/Controllers/ExerciseFeedbackController.cs`

```csharp
[Authorize(Roles = Roles.Mentor)]
[Route("api/assignments/{assignmentId:long}/exercise/feedback")]
public class ExerciseFeedbackController : BaseApiController
{
    // POST /generate
    // GET /
    // GET /{questionId}/history
    // PUT /{questionId}
    // POST /{questionId}/approve
    // POST /{questionId}/reject
    // POST /{questionId}/regenerate
}
```

**Acceptance Criteria:**
- 7 endpoints hoạt động đúng
- Authorization đúng (chỉ Mentor)
- Error responses theo existing `ExceptionHandlingMiddleware` pattern

---

### Phase 4: Student AI Feedback Backend — Sprint 2, Week 2

---

#### TASK-12 — Extend `CreateSubmissionCommandHandler` + `GenerateSubmissionAiFeedbackCommand`

**Layer:** Application  
**Priority:** High | **Complexity:** High  
**Dependencies:** TASK-03, TASK-05

**Affected Files:**
- Modify: `backend/src/Helix.Application/Features/Submissions/Commands/CreateSubmission/CreateSubmissionCommandHandler.cs`
- Create: `backend/src/Helix.Application/Features/AiFeedback/Commands/GenerateSubmissionAiFeedback/GenerateSubmissionAiFeedbackCommand.cs`
- Create: `backend/src/Helix.Application/Features/AiFeedback/Commands/GenerateSubmissionAiFeedback/GenerateSubmissionAiFeedbackCommandHandler.cs`

**CreateSubmission changes (after SaveChangesAsync):**
1. Create `SubmissionAiFeedback` record với `GenerationStatus = Pending`
2. SaveChanges (ghi pending record)
3. Fire-and-forget: `_ = Task.Run(() => mediator.Send(new GenerateSubmissionAiFeedbackCommand(submission.Id)), CancellationToken.None)`
4. Trả về SubmissionDto bình thường (không delay)

**GenerateSubmissionAiFeedback Handler:**
1. Load submission với `ExerciseAnswersJson`
2. Load assignment exercise draft
3. Load approved `ExerciseQuestionFeedbacks` cho assignment
4. Parse `exerciseQuestions` và `studentAnswers`

   **Cho MCQ/SC/TF/SA questions:**
   - Lấy `isCorrect` từ `ExerciseRules.Evaluate()` per question
   - Nếu approved feedback exists → include `explanation`, `incorrectOptionExplanations`
   - Nếu `isCorrect = false` → call `GenerateMisconceptionNoteAsync()` (sync, nhanh)

   **Cho Essay/FillBlank questions:**
   - Load approved feedback's `scoringGuide`, `keyExpectedPoints` (nếu có)
   - Call `AnalyzeEssaySubmissionAsync()` cho mỗi Essay question
   - Clamp `suggestedPoints` về [0, maxPoints]

5. Aggregate: `SuggestedScore` = auto-graded points + sum of AI essay suggested points
6. Build `PerQuestionJson`
7. Update `SubmissionAiFeedback`: `GenerationStatus = Generated`, `GeneratedAt = now`

   On any exception: Set `GenerationStatus = Failed`, `FailureReason = ex.Message`

**Acceptance Criteria:**
- Submission response không delay bởi AI (< 200ms overhead)
- `SubmissionAiFeedback` record created với `Pending` ngay sau submit
- MCQ feedback (approved explanations + misconceptions) processed inline
- Essay feedback generated async
- Exception trong AI generation → `Failed` status, submission unaffected

---

#### TASK-13 — `GetSubmissionAiFeedbackQuery`

**Layer:** Application  
**Priority:** High | **Complexity:** Medium  
**Dependencies:** TASK-03, TASK-12

**Affected Files (create):**
- `backend/src/Helix.Application/Features/AiFeedback/Queries/GetSubmissionAiFeedback/GetSubmissionAiFeedbackQuery.cs`
- `backend/src/Helix.Application/Features/AiFeedback/Queries/GetSubmissionAiFeedback/GetSubmissionAiFeedbackQueryHandler.cs`
- `backend/src/Helix.Application/Features/AiFeedback/DTOs/SubmissionAiFeedbackDto.cs`

**Handler Logic:**
1. Load `Submission` → verify `submission.StudentId == currentUserId` (BR-12) → else 403
2. Load `SubmissionAiFeedback` by `submissionId`
3. If `GenerationStatus = Pending` → return DTO với `generationStatus = "pending"`
4. Parse `PerQuestionJson`
5. Load approved `ExerciseQuestionFeedbacks` → merge vào per-question data
   - Chỉ include `explanation` nếu feedback `status = Approved` (BR-02)
6. Load current `Grade` nếu `submission.Status = Returned` → populate `mentorGrade`
7. Return full `SubmissionAiFeedbackDto`

**Acceptance Criteria:**
- Student B không xem được feedback của Student A → 403
- Chỉ show approved explanations
- `generationStatus` đúng trong mọi trạng thái
- `isAiProvisional = true` luôn luôn (cho đến khi Mentor confirm grade)

---

#### TASK-14 — Extend `SubmissionsController`

**Layer:** API  
**Priority:** High | **Complexity:** Low  
**Dependencies:** TASK-13

**Affected Files (modify):**
- `backend/src/Helix.API/Controllers/SubmissionsController.cs`

Thêm:
```csharp
[HttpGet("{submissionId:long}/ai-feedback")]
[Authorize(Roles = Roles.Student)]
public async Task<IActionResult> GetAiFeedback(long submissionId, CancellationToken ct)
    => Ok(await _mediator.Send(new GetSubmissionAiFeedbackQuery(submissionId), ct));
```

**Acceptance Criteria:**
- Chỉ Student được gọi endpoint này
- 403 nếu không phải Student
- 403 nếu Student không sở hữu submission

---

### Phase 5: Mentor Frontend — Sprint 3, Week 1

---

#### TASK-15 — `aiFeedbackApi.ts` và types

**Layer:** Frontend  
**Priority:** High | **Complexity:** Low  
**Dependencies:** TASK-11

**Affected Files (create):**
- `frontend/src/features/exercises/api/aiFeedbackApi.ts`
- `frontend/src/features/exercises/types/aiFeedback.ts`

```typescript
// aiFeedback.ts
export type QuestionFeedbackStatus = 'pending' | 'approved' | 'rejected' | 'needs_review';
export type FeedbackSource = 'ai' | 'mentor';

export interface QuestionFeedbackContent {
  explanation?: string;
  incorrectOptionExplanations?: Record<string, string>;
  relatedKnowledge?: string;
  commonMisconceptions?: string;
  // Essay guide fields:
  scoringGuide?: string;
  keyExpectedPoints?: string[];
  commonStudentErrors?: string[];
  feedbackGuidance?: string;
}

export interface QuestionFeedbackItem {
  questionId: string;
  questionHash: string;
  status: QuestionFeedbackStatus;
  source: FeedbackSource;
  aiContent: QuestionFeedbackContent | null;
  mentorContent: QuestionFeedbackContent | null;
  approvedAt: string | null;
  approvedBy: number | null;
  rejectionReason: string | null;
  versionCount: number;
  lastChangedAt: string | null;
}

export interface ExerciseFeedbackSummary {
  assignmentId: number;
  feedbacks: QuestionFeedbackItem[];
}

export interface FeedbackVersion {
  versionNumber: number;
  changeType: string;
  contentJson: QuestionFeedbackContent;
  statusSnapshot: string;
  changedBy: number;
  changedByName: string;
  createdAt: string;
  changeNote: string | null;
}

// aiFeedbackApi.ts
export const aiFeedbackApi = {
  generate: (id: number, questionIds?: string[]) =>
    client.post<{ questionsGenerated: number; skipped: number }>(
      `/assignments/${id}/exercise/feedback/generate`, { questionIds }),
  getStatus: (id: number, signal?: AbortSignal) =>
    client.get<ExerciseFeedbackSummary>(`/assignments/${id}/exercise/feedback`, { signal }),
  getHistory: (id: number, questionId: string, signal?: AbortSignal) =>
    client.get<{ questionId: string; versions: FeedbackVersion[] }>(
      `/assignments/${id}/exercise/feedback/${questionId}/history`, { signal }),
  update: (id: number, questionId: string, content: QuestionFeedbackContent) =>
    client.put(`/assignments/${id}/exercise/feedback/${questionId}`, { content }),
  approve: (id: number, questionId: string) =>
    client.post(`/assignments/${id}/exercise/feedback/${questionId}/approve`, {}),
  reject: (id: number, questionId: string, reason: string) =>
    client.post(`/assignments/${id}/exercise/feedback/${questionId}/reject`, { reason }),
  regenerate: (id: number, questionId: string, force = false) =>
    client.post(`/assignments/${id}/exercise/feedback/${questionId}/regenerate`, { force }),
};
```

**Acceptance Criteria:**
- Tất cả 7 methods implement
- TypeScript strict, không có `any`

---

#### TASK-16 — `AiFeedbackPanel` Component (ExerciseEditorPage)

**Layer:** Frontend  
**Priority:** High | **Complexity:** High  
**Dependencies:** TASK-15

**Affected Files:**
- Create: `frontend/src/features/exercises/components/AiFeedbackPanel.tsx`
- Create: `frontend/src/features/exercises/components/FeedbackDetailModal.tsx`
- Create: `frontend/src/features/exercises/components/FeedbackVersionHistoryModal.tsx`
- Modify: `frontend/src/features/mentor/pages/ExerciseEditorPage.tsx`

**UI Design:**
```
┌─────────────────────────────────────────────────────────┐
│ AI Feedback Management                     [⚡ Generate All] │
│ 5 questions · 3 approved · 1 pending · 1 needs review    │
├─────────────────────────────────────────────────────────┤
│ Q1 SingleChoice ● Approved    [Edit] [History] [Regen]   │
│ Q2 Essay        ○ Pending     [View] [History] [Regen]   │
│ Q3 TrueFalse    ⚠ Needs Review [Review Now] [History]    │
│ Q4 ShortAnswer  ✗ Rejected    [Regenerate]               │
│ Q5 FillBlank    ○ Pending     [View] [Regen]             │
└─────────────────────────────────────────────────────────┘
```

Sub-components:
- `FeedbackStatusBadge`: Color-coded status badge
- `FeedbackDetailModal`: View/edit content, Approve/Reject actions, inline diff AI vs Mentor
- `FeedbackVersionHistoryModal`: Timeline of all versions

**Acceptance Criteria:**
- Generate All (batch) với confirm dialog
- Generate individual question
- View, Edit, Approve, Reject, Regenerate hoạt động
- Loading states đúng
- NeedsReview badge với explanation tại sao
- Version history modal hiển thị đúng timeline
- Consistent với existing UI (Tailwind, Lucide icons, existing Button/Modal)
- Responsive

---

#### TASK-17 — `MentorEssayGradingPanel` trong SubmissionReviewModal

**Layer:** Frontend  
**Priority:** High | **Complexity:** Medium  
**Dependencies:** TASK-15

**Affected Files:**
- Create: `frontend/src/features/mentor/components/MentorEssayGradingPanel.tsx`
- Modify: `frontend/src/features/mentor/components/SubmissionReviewModal.tsx`

**UI:**
Khi mở submission có Essay questions trong grading modal, hiển thị AI analysis panel:
```
┌─────────────────────────────────────────────────────────┐
│ 🤖 AI Grading Suggestion  [provisional — Mentor decides] │
├─────────────────────────────────────────────────────────┤
│ AI Suggested Score: 8.5 / 10                             │
│                                                         │
│ Evaluation Summary: Good thesis with clear examples...  │
│ ✓ Strengths: Clear structure · Relevant examples        │
│ ⚠ Grammar: 1 issue — Subject-verb agreement in para 2  │
│ 💡 Improvements: Expand conclusion paragraph            │
└─────────────────────────────────────────────────────────┘
│ Mentor Final Score: [___] / 10   Feedback: [__________] │
```

**Acceptance Criteria:**
- AI suggestion rõ ràng là provisional
- Mentor không bị force theo AI score
- Existing grading flow không bị break
- Chỉ hiển thị khi assignment có Essay questions

---

### Phase 6: Student Frontend — Sprint 3, Week 2

---

#### TASK-18 — `submissionAiFeedbackApi.ts` và types

**Layer:** Frontend  
**Priority:** High | **Complexity:** Low  
**Dependencies:** TASK-14

**Affected Files (create):**
- `frontend/src/features/submissions/api/submissionAiFeedbackApi.ts`
- `frontend/src/features/submissions/types/aiFeedback.ts`

```typescript
export type AiFeedbackGenerationStatus = 'pending' | 'generated' | 'failed';

export interface PerQuestionStudentFeedback {
  questionId: string;
  kind: string;
  // MCQ fields:
  studentAnswer?: string;
  correctAnswer?: string;
  isCorrect?: boolean;
  explanation?: string;
  incorrectOptionExplanation?: string;
  possibleMisconception?: string;
  // Essay fields:
  suggestedPoints?: number;
  maxPoints?: number;
  feedback?: string;
  grammarIssues?: string[];
  vocabularyNotes?: string[];
  strengths?: string[];
  improvements?: string[];
  contentAnalysis?: string;
}

export interface SubmissionAiFeedback {
  submissionId: number;
  generationStatus: AiFeedbackGenerationStatus;
  suggestedScore: number | null;
  overallFeedback: string | null;
  perQuestionFeedback: PerQuestionStudentFeedback[];
  isAiProvisional: boolean;
  mentorGrade: { score: number; feedback: string; gradedAt: string } | null;
}

export const submissionAiFeedbackApi = {
  get: async (submissionId: number, signal?: AbortSignal): Promise<SubmissionAiFeedback> =>
    (await client.get<SubmissionAiFeedback>(`/submissions/${submissionId}/ai-feedback`, { signal })).data,
};
```

**Acceptance Criteria:**
- Types đầy đủ, TypeScript strict
- API client đúng endpoint

---

#### TASK-19 — `PostSubmissionFeedback` Component và ExercisePage extension

**Layer:** Frontend  
**Priority:** High | **Complexity:** High  
**Dependencies:** TASK-18

**Affected Files:**
- Create: `frontend/src/features/student/components/PostSubmissionFeedback.tsx`
- Create: `frontend/src/features/student/components/QuestionResultCard.tsx`
- Modify: `frontend/src/features/student/pages/ExercisePage.tsx`

**UI Flow:**
Sau khi Student submit thành công:

```
┌─────────────────────────────────────────────────────────┐
│ ✅ Submitted! Auto-graded score: 15/20                  │
│    Essay questions: AI analyzing... [spinner]           │
├─────────────────────────────────────────────────────────┤
│ Q1 ✓ Correct — You chose "A"                            │
│    📝 "The present perfect is used because..."          │
│                                                         │
│ Q2 ✗ Incorrect — You chose "C", correct is "A"          │
│    💡 You may have confused present perfect with...     │
│    📝 "Option A is correct because..."                  │
│                                                         │
│ Q3 📝 Essay — AI Analysis (Provisional)                 │
│    ⭐ Suggested: 8/10  [Pending Mentor review]          │
│    ✓ Strengths: Clear structure · Good examples         │
│    ⚠ Grammar: 1 issue in paragraph 2                   │
│    💡 Improve: Expand your conclusion                   │
│    ⚠️ This is an AI estimate. Mentor will confirm.      │
└─────────────────────────────────────────────────────────┘
```

**Polling logic:**
```typescript
// Poll mỗi 3 giây khi generationStatus = 'pending'
// Stop khi 'generated' hoặc 'failed'
// Max 20 polls (60 seconds timeout)
// Nếu timeout → hiển thị "AI feedback taking longer than expected"
```

**Acceptance Criteria:**
- Hiển thị ngay sau submit
- MCQ results available ngay (synchronous)
- Essay spinner → kết quả sau khi poll thành công
- Polling dừng đúng lúc (generated/failed/timeout)
- Phân biệt rõ correct/incorrect với màu sắc
- AI provisional label rõ ràng cho Essay
- Fallback graceful khi AI unavailable hoặc failed
- Không block UI khi AI đang pending

---

#### TASK-20 — Mở rộng `GradeFeedbackPage` (Student)

**Layer:** Frontend  
**Priority:** Medium | **Complexity:** Medium  
**Dependencies:** TASK-18

**Affected Files (modify):**
- `frontend/src/features/student/pages/GradeFeedbackPage.tsx`

**Changes:**
- Load AI feedback khi render page
- Hiển thị section "AI Analysis" (trước Mentor Feedback)
- Phân biệt rõ: "AI Suggested Score" vs "Mentor Final Score"
- Hiển thị per-question feedback summary
- Nếu AI failed → không show section này

**Acceptance Criteria:**
- AI và Mentor feedback phân biệt rõ ràng
- AI score vs Mentor score không nhầm lẫn
- Không break layout hiện tại

---

### Phase 7: Testing — Sprint 4

---

#### TASK-21 — Backend Unit Tests (AI Feedback Handlers)

**Layer:** Testing  
**Priority:** High | **Complexity:** Medium  
**Dependencies:** TASK-06 đến TASK-14

**Affected Files (create):**
- `backend/tests/Helix.UnitTests/Features/AiFeedback/GenerateExerciseFeedbackCommandHandlerTests.cs`
- `backend/tests/Helix.UnitTests/Features/AiFeedback/ApproveQuestionFeedbackCommandHandlerTests.cs`
- `backend/tests/Helix.UnitTests/Features/AiFeedback/RejectQuestionFeedbackCommandHandlerTests.cs`
- `backend/tests/Helix.UnitTests/Features/AiFeedback/RegenerateQuestionFeedbackCommandHandlerTests.cs`
- `backend/tests/Helix.UnitTests/Features/AiFeedback/GetSubmissionAiFeedbackQueryHandlerTests.cs`
- `backend/tests/Helix.UnitTests/Features/AiFeedback/GenerateSubmissionAiFeedbackCommandHandlerTests.cs`

**Key Test Cases:**
- Generate: Mentor không phải owner → ForbiddenAccessException
- Generate: Exercise chưa approved → ConflictException
- Generate: QuestionIds.Count > 30 → ValidationException
- Generate: Approved feedback matching hash → skipped
- Approve: status = NeedsReview → cho phép approve (after re-review)
- Regenerate: force=false + approved → ConflictException
- Regenerate: force=true + approved → thành công, MentorContent giữ nguyên
- GetSubmissionAiFeedback: StudentId mismatch → ForbiddenAccessException
- GetSubmissionAiFeedback: Status pending → return pending DTO
- HashInvalidation: Question content changed → NeedsReview

**Acceptance Criteria:**
- Coverage ≥ 80% cho handlers
- Tất cả tests pass
- Moq + MockQueryable pattern theo codebase

---

#### TASK-22 — Hash Logic Unit Tests

**Layer:** Testing  
**Priority:** Medium | **Complexity:** Low  
**Dependencies:** TASK-06

**Affected Files (create):**
- `backend/tests/Helix.UnitTests/Features/AiFeedback/QuestionHasherTests.cs`

**Test Cases:**
- Same question content → same hash
- Prompt changed → different hash
- Options changed → different hash
- AcceptedAnswers changed → different hash
- Context changed → different hash
- Hash is deterministic (same result multiple calls)

---

#### TASK-23 — Regression Tests

**Layer:** Testing  
**Priority:** High | **Complexity:** Low  
**Dependencies:** Tất cả implementation tasks

**Commands:**
```bash
dotnet test backend/Helix.slnx
cd frontend && npm run typecheck
cd frontend && npm run lint
cd frontend && npm run build
```

**Key regression checks:**
- `ExerciseRules.PublicationErrors()` behavior không thay đổi
- `ExerciseRules.ForStudent(revealAnswers)` không thay đổi
- `CreateSubmission` cho text-only assignment không bị ảnh hưởng
- `GradeSubmission` flow không thay đổi
- `SaveExercise` (approve draft) vẫn hoạt động
- Assignment publish/unpublish vẫn đúng

**Acceptance Criteria:**
- Tất cả existing unit tests pass
- TypeScript build thành công
- ESLint pass (0 errors)

