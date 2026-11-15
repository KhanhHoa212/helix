# HELIX — AI-Assisted Assignment Feedback
## Clarified Feature Plan (Business Intent + Technical Mapping)

> **Document Type:** Clarified Feature Requirements  
> **Updated:** 2026-11-10  
> **Status:** ✅ READY TO MERGE — STAGING CÓ ĐIỀU KIỆN (F-25 & F-26 Resolved)  
> **Implementation:** Tasks 01→21 + F-25 & F-26 completed; AI focused suite 152/152 passed

---

## 1. Business Intent (User Story)

### 👨‍🏫 Mentor Workflow

**Step 1 — Generate AI Feedback**
- Mentor mở Exercise Editor của một Assignment đã có Interactive Exercise.
- Mentor bấm **"Generate AI Feedback"**.
- AI (**Gemini**) đọc toàn bộ danh sách câu hỏi trong Exercise, bao gồm:
  - Nội dung câu hỏi, context, loại câu (MCQ/Essay/FillBlank)
  - Các lựa chọn đáp án (nếu có)
  - **Đáp án đúng** (AcceptedAnswers — đã được Mentor định nghĩa sẵn)
- AI trả về feedback **giải thích** cho từng câu:
  - **Câu MCQ:** Vì sao đáp án đúng là đúng + Vì sao từng đáp án sai là sai + Các misconception phổ biến + Kiến thức liên quan
  - **Câu Essay/FillBlank:** Hướng dẫn chấm bài, các tiêu chí quan trọng, lỗi phổ biến

> ⚠️ **AI KHÔNG tự tạo ra đáp án đúng** — AI chỉ giải thích dựa trên đáp án đúng mà Mentor đã định nghĩa.

**Step 2 — Mentor trực tiếp chỉnh sửa thủ công (Manual Edit & Customize AI Feedback)**
- **Mục đích:** AI chỉ đóng vai trò là **trợ lý đề xuất bản nháp (proposal)**. Mentor là người quyết định nội dung sư phạm cuối cùng, có toàn quyền biên tập, chỉnh sửa câu chữ, bổ sung ví dụ lớp học sao cho sát với trình độ của học sinh.
- **Giao diện thao tác:**
  - Trên từng thẻ feedback câu hỏi trong `AiFeedbackPanel`, Mentor bấm nút **"Edit"** (biểu tượng ✏️).
  - Modal **`EditFeedbackModal`** mở ra, tự động điền sẵn toàn bộ nội dung AI vừa sinh để Mentor trực tiếp chỉnh sửa.
- **5 trường nội dung Mentor tự tay tinh chỉnh:**
  1. **Correct Answer Explanation (`explanation`):** Giải thích cặn kẽ vì sao đáp án đúng là đúng theo phương pháp sư phạm của Mentor.
  2. **Explanations for Wrong Options (`incorrectOptionExplanations`):** Lý do cụ thể vì sao từng phương án sai (Option A, B, C, D) bị loại trừ. Học sinh chọn phương án nào sẽ thấy đúng lý do vì sao phương án đó sai.
  3. **Common Misconceptions (`commonMisconceptions`):** Cảnh báo các bẫy ngữ pháp, lỗi phát âm, hoặc nhầm lẫn tư duy phổ biến mà học sinh Việt Nam thường gặp.
  4. **Related Knowledge (`relatedKnowledge`):** Tóm tắt quy tắc ngữ pháp cốt lõi, từ loại, collocations hoặc ngữ cảnh giao tiếp liên quan để học sinh ôn tập.
  5. **Scoring Rubric (`scoringGuide` - cho câu Essay/FillBlank):** Barem chấm chi tiết, các tiêu chí bắt buộc cần có trong bài viết để hỗ trợ quá trình chấm điểm sau này.
- **Cơ chế lưu trữ & Bảo vệ dữ liệu (Data Integrity):**
  - **Lưu riêng biệt (`MentorContentJson`):** Khi Mentor bấm **"Save Changes"**, hệ thống lưu toàn bộ nội dung đã sửa vào cột `mentor_content_json` trong DB, **giữ nguyên vẹn bản AI gốc** (`ai_content_json`) để đối chiếu.
  - **Chuyển trạng thái & Nguồn:** Cột `source` chuyển thành `"mentor"`, trạng thái chuyển về `Pending (Mentor Edited)` để Mentor rà soát lần cuối trước khi phát hành.
  - **Audit Trail & Quản lý phiên bản:** Hệ thống tự động ghi 1 snapshot vào bảng `exercise_question_feedback_versions` với loại thay đổi `mentor_edited`, lưu lại tên Mentor, timestamp và nội dung sửa đổi. Mentor có thể bấm **"History"** để xem lại lịch sử các lần sửa.
- **Nguyên tắc Ưu tiên Tuyệt đối (Mentor Content Precedence):**
  - Khi học sinh làm bài xong và xem lại bài nộp, hệ thống luôn lấy:  
    $$\text{Content} = \text{MentorContentJson} \ ?? \ \text{AiContentJson}$$
  - **Nội dung do Mentor tự tay chỉnh sửa sẽ ghi đè 100% nội dung gợi ý ban đầu của AI** khi hiển thị cho học sinh. Học sinh hoàn toàn không bị ảnh hưởng bởi những chỗ AI diễn đạt chưa chuẩn.
- **Duyệt sau khi sửa:**
  - Sau khi chỉnh sửa ưng ý, Mentor có thể bấm **Approve** cho từng câu hoặc bấm **Approve All** trên thanh công cụ để chính thức mở feedback cho học sinh xem sau khi nộp bài.

**Step 3 — Mentor Approve / Reject**
- Sau khi hài lòng với nội dung, Mentor **Approve** từng câu feedback.
- **Chỉ feedback đã Approve mới được hiển thị cho Student.**
- Nếu Mentor không approve → Student sẽ không thấy feedback cho câu đó.
- Mentor có thể **Reject** nếu feedback kém chất lượng (kèm lý do).
- Mentor có thể yêu cầu **Regenerate** nếu muốn AI tạo lại.

> 🔑 **Đây chính là cơ chế "mở/đóng" feedback cho Student:**
> - Approve → Mở (Student thấy sau khi nộp)
> - Không approve / Reject → Đóng (Student không thấy)

---

### 👨‍🎓 Student Workflow

**Khi Student làm bài và nộp:**

Sau khi Student nộp bài thành công → Hệ thống hiển thị **Post-Submission Review**:

1. **Tất cả câu hỏi** được hiển thị (cả đúng lẫn sai)
2. **Câu làm ĐÚNG:** Hiển thị badge "✅ Correct!" + điểm đạt được
3. **Câu làm SAI:**
   - Hiển thị "❌ Incorrect" + 0 điểm
   - **Nếu Mentor đã approve feedback:** Hiển thị giải thích vì sao đáp án đã chọn sai + giải thích đáp án đúng + misconception notes
   - **Nếu Mentor chưa approve feedback:** Chỉ hiển thị "Incorrect" và câu trả lời đúng (không có giải thích sâu)
4. **Câu Essay:**
   - Hiển thị "⏳ Pending Teacher Review"
   - **AI tự động phân tích** bài Essay của Student (ngữ pháp, từ vựng, nội dung) → gợi ý điểm **provisional** (không phải điểm chính thức)
   - Student thấy phân tích AI như một gợi ý tham khảo, kèm chú thích "Provisional — awaiting Mentor confirmation"

---

## 2. Quy tắc nghiệp vụ quan trọng

| # | Quy tắc | Lý do |
|---|---|---|
| BR-01 | AI KHÔNG tự tạo đáp án đúng | Chỉ giải thích dựa trên đáp án Mentor đã định nghĩa |
| BR-02 | Feedback phải được Mentor Approve mới public cho Student | Mentor kiểm soát chất lượng nội dung |
| BR-03 | Nội dung câu hỏi thay đổi → feedback cần review lại | Hash invalidation tránh feedback lỗi thời |
| BR-04 | Student chỉ xem feedback của chính mình | Authorization theo submissionId + studentId |
| BR-05 | Không lộ đáp án khi Student đang làm bài | `ExerciseRules.ForStudent()` chỉ reveal sau khi nộp |
| BR-06 | AI KHÔNG tự chốt điểm chính thức cho Essay | AI chỉ gợi ý `suggestedScore`, Mentor xác nhận qua grading flow |
| BR-07 | Regenerate không ghi đè feedback đã Approve | Bảo vệ công sức review của Mentor; cần `force=true` để overwrite |
| BR-08 | Feedback lịch sử (AI generated → Mentor edited → Approved) đều được lưu | Full audit trail |
| BR-09 | **Ưu tiên tuyệt đối nội dung Mentor tự tay sửa (Mentor Content Precedence)** | Khi Mentor đã chỉnh sửa (`MentorContentJson`), hệ thống lấy nội dung này hiển thị cho Student, ghi đè 100% bản gợi ý thô ban đầu của AI |

---

## 3. Luồng hoạt động End-to-End

```
MENTOR SIDE                              STUDENT SIDE
─────────────────────────────────────    ─────────────────────────────────────

1. Mentor mở Exercise Editor
   └→ Thấy danh sách câu hỏi đã có

2. Mentor bấm "Generate AI Feedback"
   └→ AI sinh feedback nháp cho từng câu
   └→ Status: pending (chờ review)

3. Mentor REVIEW & TỰ TAY EDIT FEEDBACK:
   ├→ Bấm nút "Edit" ✏️ mở EditFeedbackModal
   ├→ Trực tiếp sửa: Giải thích đáp án đúng, lý do từng đáp án sai, bẫy thường gặp, quy tắc ngữ pháp
   ├→ Bấm "Save Changes" → Lưu vào MentorContentJson (ghi đè AI, lưu lịch sử phiên bản)
   ├→ Có thể REJECT nếu câu hỏi/feedback không đạt (kèm lý do)
   └→ Bấm "Approve" (từng câu) hoặc "Approve All" khi hài lòng
      └→ Status: approved ✅ (Chính thức MỞ feedback cho Student)

4. Assignment được publish cho Student     → Student thấy assignment trong danh sách

                                           5. Student làm bài
                                              └→ Chưa thấy explanation/đáp án trong khi làm

                                           6. Student nộp bài
                                              └→ System chấm MCQ ngay lập tức
                                              └→ Nếu có Essay → AI chấm background

                                           7. Post-Submission Review hiển thị:
                                              ├→ Tổng điểm MCQ & tỷ lệ %
                                              ├→ Question Sidebar đổi màu (Xanh: Đúng, Đỏ: Sai)
                                              ├→ Nút "Jump to mistakes" nhảy ngay đến câu sai
                                              └→ Câu Sai (nếu Mentor đã Approve):
                                                 ├→ Lấy 100% nội dung Mentor đã sửa (MentorContentJson)
                                                 ├→ "Vì sao đáp án bạn chọn sai"
                                                 ├→ "Đây là lý do đáp án đúng"
                                                 └→ "Misconception phổ biến"

                                           8. Câu Essay:
                                              └→ AI phân tích background (async)
                                              └→ Gợi ý điểm provisional
                                              └→ Chờ Mentor chấm chính thức
```

---

## 4. Phạm vi Feature (In Scope / Out of Scope)

### ✅ In Scope (đã implement)
- Sinh AI feedback cho MCQ (explanation + incorrect option explanations + misconceptions + related knowledge)
- Sinh AI grading guide cho Essay questions (scoring guide, expected points, common errors)
- Mentor review/edit/approve/reject/regenerate workflow với full audit trail
- Hash-based invalidation khi Mentor sửa nội dung câu hỏi
- Student xem post-submission review (đúng/sai + approved feedback cho câu sai)
- AI phân tích bài Essay của Student (async background, provisional score)
- Polling UI cho Essay pending state
- Mentor xem AI suggested score khi grading Essay submissions

### ❌ Out of Scope (deferred)
- Assignment learning summary (tổng kết học tập theo thời gian)
- Text-only assignments (không có Interactive Exercise)
- File-upload assignments (chỉ upload PDF/Word, không có câu hỏi tương tác)
- Nhập CSV câu hỏi

---

## 5. Mapping sang Implementation (Technical)

| Business Action | Backend Component | Frontend Component |
|---|---|---|
| Mentor bấm Generate AI Feedback | `GenerateExerciseFeedbackCommandHandler` → Gemini API | `AiFeedbackPanel.tsx` → Generate button |
| Mentor xem danh sách feedback | `GetExerciseFeedbackStatusQuery` | `AiFeedbackPanel.tsx` → item list với badges |
| **Mentor tự tay edit feedback** | `UpdateQuestionFeedbackCommandHandler` (lưu vào `MentorContentJson`, tạo version `mentor_edited`, precedence over AI) | `EditFeedbackModal.tsx` (5 trường: Explanation, Incorrect Options, Misconceptions, Related Knowledge, Scoring Guide) |
| Mentor approve từng câu | `ApproveQuestionFeedbackCommandHandler` | `AiFeedbackPanel.tsx` → Approve button (chỉ hiển thị khi status là Pending) |
| Mentor Approve All Pending (hàng loạt) | Frontend loop gọi `ApproveQuestionFeedbackCommandHandler` cho từng câu Pending (kèm ConfirmDialog tone primary + báo danh sách questionId fail) | `AiFeedbackPanel.tsx` → Approve All Pending button |
| Mentor reject | `RejectQuestionFeedbackCommandHandler` | `AiFeedbackPanel.tsx` → Reject button |
| Mentor regenerate | `RegenerateQuestionFeedbackCommandHandler` | `AiFeedbackPanel.tsx` → Regenerate button |
| Xem lịch sử versions | `GetFeedbackVersionHistoryQuery` | `FeedbackHistoryModal.tsx` |
| Student nộp bài → chấm MCQ | `CreateSubmissionCommandHandler` → `ExerciseRules.EvaluateDetailed()` | Auto on submit |
| Student nộp bài → chấm Essay AI | `SubmissionAiFeedbackWorker` → Gemini API | Polling in `PostSubmissionFeedback.tsx` |
| Student xem kết quả + feedback | `GetSubmissionExerciseReviewQuery` | `PostSubmissionFeedback.tsx` |
| Mentor xem gợi ý điểm Essay | `GetSubmissionAiFeedbackQuery` | `MentorEssayGradingPanel.tsx` |

---

## 6. Điểm khác biệt giữa Plan gốc và Clarification này

Không có thay đổi kỹ thuật nào — implementation đã đúng hoàn toàn với business intent. Clarification này chỉ **diễn đạt lại** business logic rõ ràng hơn:

| Khía cạnh | Plan gốc (kỹ thuật heavy) | Clarification này (business-first) |
|---|---|---|
| Mô tả "approve" | "Feedback status = approved gate" | "Approve = Mentor mở feedback cho Student xem" |
| Mô tả "not approved" | "Student không thấy" | "Không approve = Đóng, Student không thấy giải thích" |
| Essay AI | "EvaluateSubmissionEssayAiCommand, background worker" | "AI tự phân tích bài Essay, gợi ý điểm provisional, Mentor xác nhận" |
| MCQ feedback reveal | "revealAnswers=true" | "Chỉ hiển thị khi Student đã nộp bài" |

---

## 7. Trạng thái Implementation

| Phase | Tasks | Trạng thái |
|---|---|---|
| DB & Domain | Task 01-03 | ✅ Done |
| AI Integration | Task 04-05 | ✅ Done |
| Backend Mentor CQRS | Task 06-11 | ✅ Done |
| Backend Student & Background Worker | Task 12-14 | ✅ Done |
| Frontend Mentor UI | Task 15-18 | ✅ Done |
| Frontend Student UI | Task 19-21 + Student Review UX Enhancement | ✅ Done |
| Senior Review Fixes (F-03, F-18, F-20, F-22, F-23, F-24) | Option A | ✅ Done |

### 8. Các cải tiến UX đã cập nhật theo yêu cầu thực tế
1. **Student Post-Submission Review Experience (`ExercisePage.tsx` & `PostSubmissionFeedback.tsx`):**
   - **Thanh điều hướng Sidebar câu hỏi trực quan:** Phân biệt rõ ràng trạng thái từng câu bằng màu sắc và biểu tượng sau khi nộp bài:
     - 🟢 **Correct (Đúng):** Nền xanh lá (`bg-emerald-50 border-emerald-300`) kèm dấu `✓`.
     - 🔴 **Incorrect (Sai):** Nền đỏ hồng (`bg-rose-50 border-rose-300`) kèm dấu `✕`.
     - 🔵 **Pending Review (Essay):** Nền xanh dương (`bg-blue-50 border-blue-300`) kèm icon `⏳`.
   - **Nút thao tác nhanh "Jump to mistakes":** Cho phép sinh viên 1-click nhảy ngay đến câu làm sai đầu tiên để đối chiếu giải thích mà không cần lật từng câu.
   - **Top Score Summary Banner:** Đưa phần tổng quan điểm (`Earned / Possible pts`), tỷ lệ %, phân bố số câu đúng/sai/essay lên đầu trang, tránh trùng lặp hiển thị nhiều lần.
   - **Khối Educational Feedback cho câu SAI:**
     - 💡 **Explanation:** Vì sao đáp án đúng là đúng.
     - 🔍 **Why chosen option was wrong:** Vì sao phương án sinh viên chọn bị sai.
     - ⚠️ **Common Misconceptions:** Lỗi sai tư duy thường gặp.
     - 📖 **Key English Concept:** Điểm ngữ pháp/từ vựng trọng tâm.
   - **Nếu Mentor chưa duyệt/mở feedback:** Hiển thị thông báo rõ ràng giảng viên chưa công bố giải thích chi tiết.
2. **Mentor Authoring & Safe Bulk Approval (`AiFeedbackPanel.tsx` — F-25 & Residual Polish):**
   - Nút **"Approve All Pending ({count})"**: Chỉ duyệt các câu có trạng thái `Pending` (loại bỏ hoàn toàn các câu đã bị `Rejected` hoặc đang `NeedsReview`).
   - Nút **Approve** từng câu: Chỉ hiển thị khi `status === "Pending"`, ẩn khi `Rejected` hoặc `NeedsReview` để hướng dẫn Mentor Edit/Regenerate trước khi duyệt.
   - Bổ sung **ConfirmDialog** (tone `primary`) nêu rõ số câu sắp publish trước khi tiến hành.
   - Thống kê kết quả: Liệt kê rõ ràng danh sách `questionId` thất bại nếu có câu bị lỗi hash để Mentor xử lý nhanh.
3. **Student Polling Guard (`ExercisePage.tsx` & `PostSubmissionFeedback.tsx` — F-26 & Residual Polish):**
   - Polling đồng bộ tại một nguồn ở cấp trang (`ExercisePage`), thiết lập trần giới hạn cứng **20 lần (~60 giây)**, tránh tình trạng infinite polling khi background worker hoặc mạng chậm.
   - Tự động reset bộ đếm poll và trạng thái exhausted khi `submissionId` thay đổi (đảm bảo sinh viên nộp lại bài thì attempt mới được cấp đủ 20 lượt poll).
   - Khi hết 20 lần mà AI vẫn đang xử lý, tự động dừng polling và hiển thị cảnh báo thân thiện: *"AI analysis is taking longer than expected. Please check back later."*

**Tất cả kiểm thử:**
- Focused AI/Review/Submission suite: **152 / 152 unit tests PASSED (0 failures)**
- Full solution suite: **2,305 / 2,311 passed** (6 test fail có từ trước trong module `Classes` do drift helper `ExpectedSessionsVersion` từ commit `fcc3681`, không thuộc phạm vi AI feedback)
- Frontend: TypeScript 0 errors, ESLint 0 errors, Vite build success (3684 modules)
- Status: **READY TO MERGE / STAGING CÓ ĐIỀU KIỆN (F-25 & F-26 FULLY POLISHED)**
