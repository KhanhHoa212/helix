# Lộ trình hôm nay: thứ tự gợi ý và bước cụ thể (kế hoạch hoàn chỉnh)

> Viết 2026-12-14, đọc từ code nhánh `feature/de180869/personalised-learning` (HEAD `d302ff15`, đã gộp develop `a3cc8e52`).
> Chưa làm lát nào. Không có migration, không ghi gì lên DB chung.

## 0. Đã chốt (trao đổi ngày 14/12)

1. **Không khóa bước.** Bước nào cũng bấm được. Hoạt động đúng loại vẫn được tính dù làm theo thứ tự nào (`DailyPlanner.Done` và
   chuỗi ngày học giữ nguyên). Lý do không khóa:
   - Học sinh vẫn vào được Hub, AI practice, tự học và bài lớp từ chỗ khác.
   - Bước Nói cần micro, Gemini và pronunciation service; khóa thì một sự cố chặn cả ngày.
   - Kế hoạch ngày là một khẩu phần nhiều loại bài, không phải giáo trình nối tiếp.
2. **Thứ tự gợi ý có lý do: Ôn → Dùng → Nghe.** Bước viết ôn hoặc luyện, bước Nói dùng điều vừa ôn, bước Nghe khép ngày bằng một
   video.
3. **Con đường ghi lại hành trình thật.** Bước đã xong đứng trước (theo thứ tự kế hoạch), các bước còn lại đứng sau theo thứ tự gợi ý.
   Chỉ đổi cách hiển thị: kế hoạch lưu trong DB, số x/y và `nextStepIndex` giữ nguyên.
4. **Mỗi bước là một bài cụ thể, một chạm là vào.** Tổng quan mở đúng chủ đề nói và video mà Hub gợi ý.
5. **Nối chủ điểm vào cuộc gọi là phần của Đại** (D9). Phải hỏi Đại trước, không nằm trong các lát của mình.

**Ví dụ học sinh thấy sau khi làm.** Kế hoạch 15 phút: Ôn "Thì quá khứ", Nói, Nghe. Học sinh làm Nói trước. Về Tổng quan, con đường
hiện Nói ✓ ở chặng 1, đường xanh liền tới chặng 2 "Ôn lỗi sai · Thì quá khứ" (Làm ngay, có cá heo), rồi tới chặng 3 là một video tên
cụ thể. Bấm chặng 3 thì mở thẳng màn video đó, chọn Quiz hay Chính tả đều được tính.

## 1. Hiện trạng (đã kiểm trong code)

| # | Chỗ | Hiện trạng | Hệ quả |
|---|---|---|---|
| H1 | [DailyOceanQuestMap.tsx:356](../../frontend/src/features/student/home/DailyOceanQuestMap.tsx#L356), [:627](../../frontend/src/features/student/home/DailyOceanQuestMap.tsx#L627) | Đường tô xanh từ mỗi chặng đã xong; cá heo và "Làm ngay" ở bước đầu chưa xong | Làm bước sau trước: một khúc xanh lơ lửng giữa đường, cá heo đứng lùi lại |
| H2 | [VoyageJourneyCard.tsx:485-530](../../frontend/src/features/student/ai-practice/components/hub/VoyageJourneyCard.tsx#L485-L530), [PlanStation.tsx:60](../../frontend/src/features/student/self-study/components/PlanStation.tsx#L60) | Thanh bước của Hub và trạm kế hoạch ở kết quả tự học đánh số theo vị trí trong kế hoạch | Cùng vấn đề H1: bước xong nằm sau bước chưa xong |
| H3 | [StudentDashboardPage.tsx:375-396](../../frontend/src/features/student/pages/StudentDashboardPage.tsx#L375-L396) | Chặng Nói và Nghe của Tổng quan chỉ mở danh sách roleplay hoặc video | Tổng quan và Hub mở hai chỗ khác nhau cho cùng một bước; ở Tổng quan học sinh phải tự chọn |
| H4 | [AiPracticeHubView.tsx:271](../../frontend/src/features/student/ai-practice/components/AiPracticeHubView.tsx#L271) | Hub gọi `recommendScenario(context, localized)` mà không truyền lịch sử phiên; sảnh nói của Đại có truyền 100 phiên gần nhất ([AiTopicLobby.tsx:184-195](../../frontend/src/features/student/ai-practice/components/AiTopicLobby.tsx#L184-L195)) | Hub có thể gợi ý chủ đề đã nói rồi, và khác chủ đề sảnh gợi ý |
| H5 | [AiPracticeHubView.tsx:85-96](../../frontend/src/features/student/ai-practice/components/AiPracticeHubView.tsx#L85-L96), [:168](../../frontend/src/features/student/ai-practice/components/AiPracticeHubView.tsx#L168) | Video chọn theo mức chung (`currentLevel`), không theo mức Nghe mà quiz dùng (`ListeningLevel.For`: mức Listening trong sổ trước), và không bỏ video đã làm | Ngày nào cũng gợi ý cùng một video, có thể lệch mức với quiz |
| H6 | [DailyPlanQueries.cs:160-166](../../backend/src/Helix.Application/Features/LearningCompanion/DailyPlan/DailyPlanQueries.cs#L160-L166) | Bước Nghe chỉ được tính bằng quiz | Màn video cho chọn Quiz hoặc Chính tả, nhưng làm chính tả xong thì bước Nghe vẫn chưa xong |
| H7 | `studentHome:hub.voyage.speakingStepReason` | Câu vi "Đổi nhịp sau bài trắc nghiệm..." giả định học sinh đã làm bài viết trước; bước Nghe không nhắc tới chính tả | Lý do không khớp thứ tự thật |
| H8 | [DailyPlanMission.tsx](../../frontend/src/features/student/self-study/components/DailyPlanMission.tsx) | Không còn file nào dùng | Mã chết |

Hồ sơ ([ProficiencyProfilePage.tsx:262-276](../../frontend/src/features/student/proficiency/pages/ProficiencyProfilePage.tsx#L262-L276))
không vẽ đường đánh số: nút chính là `nextStepIndex`, mục "Tiếp theo" là các bước còn lại. Nên Hồ sơ đã đúng và không cần đổi.

## 2. Thiết kế

### 2.1 Luật thứ tự hiển thị: một hàm thuần, dùng chung

File mới `frontend/src/features/student/self-study/planRoute.ts`, đặt cạnh kiểu `DailyPlan` trong `types.ts`:

```ts
export interface PlanRouteEntry {
  step: DailyPlanStep;
  /** Vị trí trong kế hoạch: dùng để mở bước, đổi môn, và làm khóa chọn của Hub. */
  planIndex: number;
  /** Vị trí trên đường đi hôm nay, đếm từ 1: dùng để hiển thị số. */
  position: number;
}
/** Bước đã xong trước, theo thứ tự kế hoạch; rồi tới bước chưa xong, theo thứ tự kế hoạch. Thứ tự ổn định. */
export function planRoute(steps: readonly DailyPlanStep[]): PlanRouteEntry[];
```

Bất biến:
- Phần đã xong luôn là một khúc liền từ đầu đường.
- Bước "Làm ngay" là bước đầu tiên chưa xong, bằng đúng `plan.nextStepIndex` của server. Server không phải sửa.
- Thứ tự các bước chưa xong vẫn là thứ tự gợi ý (Ôn → Nói → Nghe).

Bản 6 chặng dự phòng (không có kế hoạch) dùng cùng luật cho cả 6 chặng. Các chặng "Luyện thêm" vẫn đứng sau nhãn của chúng, không đổi
thứ tự và không tính vào tiến độ.

### 2.2 Áp luật vào các màn

| Màn | Đổi | Không đổi |
|---|---|---|
| Tổng quan (`StudentDashboardPage` dựng `route`, `DailyOceanQuestMap` vẽ) | `route` dựng theo `planRoute`; `aria-label` lấy số `position`. Đường tô xanh giữ luật cũ (`pt.stop.done && !nextPt.stop.bonus`): khi các chặng đã xong đứng liền nhau, đường tự liền một mạch | Bố cục, màu, hiệu ứng (thiết kế của bạn), các chặng "Luyện thêm" |
| Hub (`VoyageJourneyCard`) | Thanh bước sắp theo `planRoute`; `stepPill` dùng `position`; bước được chọn vẫn tính theo `planIndex` | Nút đổi môn, nút đổi chủ đề hay video, cách mở bước |
| Kết quả tự học (`PlanStation`) | Danh sách bước sắp theo `planRoute` | Nút bước tiếp theo |
| Hồ sơ | Không đổi (đã theo `nextStepIndex`) | |

### 2.3 Bước cụ thể, một chạm

Hook mới `usePlanStepContent()` trong `frontend/src/features/student/ai-practice/hooks/`, Hub và Tổng quan dùng chung:

- **Nói:** `recommendScenario(context, localized, recentSessions)`, truyền lịch sử phiên như sảnh. Hook dùng chung khóa cache
  `["ai-practice","sessions","recent"]` với sảnh nên không gọi thêm. Ở Hub, danh sách để đổi chủ đề giữ như cũ, chủ đề được gợi ý đứng
  đầu. Việc này sửa H4.
- **Nghe:** hàm thuần mới `pickListeningVideos(videos, level, results)`:
  - `level` là mức Listening trong snapshot (`skillLevels`); không có thì dùng `currentLevel`. Mức PreA1 đổi thành A1 như hiện nay.
  - Video đúng mức chưa làm lần nào (quiz hay chính tả, theo `getListeningQuizResults`, đã đọc ở Tổng quan) đứng trước. Tiếp theo là
    video đúng mức đã làm, cái làm lâu nhất trước. Cuối cùng là video khác mức.
  - Việc này sửa H5.
- **Tổng quan:**
  - Dòng gợi ý của chặng Nói là tên chủ đề, của chặng Nghe là tên video. Dùng thẳng dữ liệu, không cần chuỗi i18n mới. Tên dài cắt bằng
    `truncate` với `max-width`.
  - Chặng Nghe mở `/student/learning?category=listening&video={videoId}` (link đã có).
  - Chặng Nói mở thẳng chủ đề: xem câu hỏi Q1 ở mục 4.

### 2.4 Lý do theo chuỗi Ôn → Dùng → Nghe

Lý do hiện ở ô của Hub (chỗ đã có `reason`). Câu nào cũng phải đúng dù học sinh làm theo thứ tự nào, nên không câu nào được viết "vừa
ôn". Chuỗi đề xuất ở Q2, mục 4.

### 2.5 Chính tả được tính cho bước Nghe (backend, phần của bạn)

- `DailyPlanReader.ReadAsync` thêm tham số `bool? listeningDictation`. Khi bằng `true`, câu UNION ALL của kế hoạch nối thêm
  `ListeningDictationAttempts` có `CreatedAt >= dayStart && TotalSentences > 0`, tính là một bài Nghe (giống quiz có
  `TotalQuestions > 0`).
- Không thêm lượt đi về DB:
  - Snapshot đã đọc cờ `HasListeningDictationSchemaAsync` ([GetLearningSnapshotQuery.cs:220](../../backend/src/Helix.Application/Features/LearningCompanion/Snapshot/GetLearningSnapshotQuery.cs#L220)) nên chỉ cần truyền vào.
  - Endpoint `daily-plan` tự đọc cờ. Cờ được nhớ suốt tiến trình khi đã là `true` (`static volatile`), và bảng đã có trên DB chung.
- `PracticedToday` tự có Listening vì đọc cùng danh sách. Kế hoạch lưu trong DB không đổi dạng.
- Ghi bài chính tả vào sổ (để tính mức Listening và chủ điểm) nằm trong lệnh lưu chính tả của Đại, nên không thuộc lát này (mục 5).

## 3. Các lát làm

Mỗi lát xong thì chạy kiểm tra của lát đó. Chưa commit cho tới khi bạn bảo.

| Lát | Nội dung | File chính | Kiểm tra |
|---|---|---|---|
| **R1** backend | Mục 2.5 | `DailyPlanQueries.cs`, `GetLearningSnapshotQuery.cs`, `DailyPlanTests.cs` | Test mới: chính tả trả bước Nghe; chính tả không trả bước viết; không có bảng thì như cũ; chính tả có trong `PracticedToday`. Chạy `dotnet test -c Rehearsal` toàn bộ, `has-pending-model-changes`, và bộ native của CatalogAcceptance trên cluster tạm (ngân sách: kế hoạch ≤ 3, snapshot ≤ 8, snapshot đầu ngày ≤ 9) |
| **R2** thứ tự | Mục 2.1–2.2 | `planRoute.ts` (mới), `StudentDashboardPage.tsx`, `DailyOceanQuestMap.tsx` (chỉ phần số thứ tự), `VoyageJourneyCard.tsx`, `PlanStation.tsx` | `scripts/plan-route.unit.test.mjs` mới, gắn vào `test:learning-hub`. Sửa `learning-hub.browser.mjs`: Nói xong, Ôn chưa xong thì route là `["speaking","self-study","listening"]`, chặng `current` là `self-study`, `aria-label` đánh số 1-2-3. Chạy `test:learning-hub`, `test:self-study`, `test:proficiency`, `typecheck`, `lint`, `build`, `test:quality`, `test:i18n`. Chụp Tổng quan ở 4 theme, máy tính và điện thoại |
| **R3** bài cụ thể | Mục 2.3 | `usePlanStepContent.ts` (mới), `AiPracticeHubView.tsx`, `StudentDashboardPage.tsx`, và theo Q1 có thể thêm `AiPracticePage.tsx` | Unit test cho `pickListeningVideos` và cho chủ đề nói có lịch sử. Script trình duyệt: chặng Nghe mở `?video=`, chặng Nói mở đúng chủ đề (dùng mock, không gọi Gemini). Chạy lại các script của R2 |
| **R4** lý do | Mục 2.4, các chuỗi bạn duyệt ở Q2 | `en.json`, `vi.json`, `VoyageJourneyCard.tsx` | `test:i18n`; kiểm câu tiếng Việt có dấu đầy đủ |
| **R5** dọn | Xóa `DailyPlanMission.tsx` nếu bạn đồng ý (Q3) | | `typecheck`, `build` |

Thứ tự làm: R1 → R2 → R3 → R4 → R5. R1 và R2 không phụ thuộc nhau. R4 dùng chủ điểm và video do R3 chọn.

## 4. Cần bạn chọn trước khi làm

**Q1. Chặng Nói ở Tổng quan mở thế nào?**
- **A (khuyên):** một chạm. `navigate("/student/learning?category=roleplay", { state: { startScenarioId } })`. `AiPracticePage` đọc
  `state` một lần, gọi `handleQuickStartScenario` (đã có, Hub đang dùng), rồi `replace` để xóa `state`, nên tải lại trang hay bấm Back
  không bắt đầu cuộc gọi mới. Chỉ sửa phần nối dây của trang, không đụng cuộc gọi. Tuy vậy trang này có cả phần nói của Đại, nên báo
  Đại.
- **B:** hai chạm. Mở Hub với bước Nói được chọn sẵn. Không đụng `AiPracticePage`.

**Q2. Duyệt chuỗi i18n** (khóa trong `studentHome`):

| Khóa | en | vi | Loại |
|---|---|---|---|
| `hub.voyage.speakingStepReasonTopic` | Today's topic: {{topic}}. Try to use it as you speak. | Chủ điểm hôm nay: {{topic}}. Thử dùng nó khi nói nhé. | mới, khi bước viết là ôn một chủ điểm |
| `hub.voyage.speakingStepReason` | A short voice chat with instant feedback. | Một cuộc gọi ngắn, có nhận xét ngay. | sửa, bỏ "sau bài trắc nghiệm" |
| `hub.voyage.listeningStepReasonWithLevel` | A short {{level}} video: take the quiz or write the dictation. | Video ngắn mức {{level}}: làm quiz hoặc chép chính tả. | sửa, nhắc tới chính tả |

**Q3. Xóa `DailyPlanMission.tsx`** (không còn file nào dùng)? Khuyên xóa.

## 5. Ghi chú gửi Đại (không nằm trong các lát trên)

1. Kế hoạch ngày sẽ tính bài chính tả cho bước Nghe (R1). Nhờ Đại cân nhắc ghi bài chính tả vào sổ học tập (`LearningActivity`), như
   quiz nghe đang làm, để bài chính tả nâng được mức Listening.
2. Từ `3ad29b93`, "Fix it" không còn lối vào và `FixItView` không còn được dùng. Đại bỏ có chủ ý không?
3. Nếu chọn Q1-A: `AiPracticePage` đọc `state.startScenarioId` một lần để mở thẳng một chủ đề.
4. Việc sau: cuộc gọi nhận một chủ điểm trọng tâm (ví dụ "Thì quá khứ") để AI tạo tình huống buộc học sinh dùng nó. Khi có, câu lý do
   ở Q2 đổi thành lời hứa chắc hơn.

## 6. Rủi ro và cách xử lý

- **Chặng đổi chỗ sau mỗi bước xong.** Học sinh có thể thấy chặng "nhảy". Đây là chủ ý, vì con đường kể lại hành trình thật. Số thứ tự
  đi theo vị trí nên không mâu thuẫn. Nếu thấy giật thì thêm `transition` nhẹ.
- **Bản web main dùng chung DB.** R2–R5 chỉ sửa frontend. R1 không đổi dạng kế hoạch lưu trong DB, nên main vẫn đọc được.
- **Tên video và chủ đề dài** làm vỡ nhãn của bản đồ. Cắt bằng `truncate`, rồi kiểm ở 375 px và ở 4 theme.
- **Chưa có lịch sử phiên hoặc kết quả nghe** (đang tải, hoặc lỗi): giữ cách chọn hiện nay (chủ đề đầu danh sách, video đúng mức đầu
  tiên), không chặn bản đồ.
