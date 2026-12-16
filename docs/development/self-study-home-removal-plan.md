# Kế hoạch: bỏ trang `SelfStudyHome` cũ, Lịch sử thành ngăn kéo trên Hub

Ngày 2026-12-12. Trạng thái: **đã làm 2026-12-12** (người dùng duyệt theo đề xuất ở mục 2). Kết quả và chỗ lệch so với kế hoạch
ở mục 8. Nhánh `feature/de180869/personalised-learning`.

## 1. Mục tiêu

- `/student/learning` (Hub) là nơi duy nhất chọn bài tự học.
- `/student/self-study` chỉ còn là màn làm bài:
  - `?starting=SKILL` (`StartingSet`);
  - `?session=ID`, kèm `then`, `prev` và tham số mới `from=history`;
  - `?review=1`, kèm `topic`, `fromSessionId`.
- Không còn trang trung gian. Mọi nút quay lại về Hub; bài ôn mở từ buổi nói vẫn quay về buổi nói.
- Lịch sử là một ngăn kéo trên Hub, chỉ tải khi học sinh bấm.
- Xóa hết code, prop và chuỗi i18n chỉ trang cũ dùng. Không để lại nhánh chết.

## 2. Cần bạn chốt (đã kèm đề xuất)

1. **Bài bỏ dở.** Đề xuất: giữ bài mở để học sinh bấm "Làm tiếp" trên Hub (đã có sẵn qua `openSessionId`). Hub đóng những bài không ai
   động tới từ 6 giờ trở lên. Con số này đặt trong `SelfStudyPolicy`.
2. **`?skill=X`.** Đề xuất: chuyển về `/student/learning?skill=X`, Hub tô sáng dòng kỹ năng đó và không tự tạo bài.
3. **12 chuỗi i18n đã thừa từ trước** (mục 4.8): dọn luôn trong việc này, hay để riêng.
4. **Xóa file trên máy bạn.** Bạn tự xóa, hoặc cấp quyền xóa cho Claude (hiện Claude không xóa được).
5. **Thứ tự commit.** Nên commit lát 3.1 trước, để diff của việc này sạch.

## 3. Backend (một commit, không migration)

- `LeaveOpenSelfStudySessionsCommand(bool KeepRecent = false)`:
  - `false`: giữ nguyên như cũ, đóng mọi bài trừ bài vừa tạo chưa ai động tới. Web main vẫn gọi lệnh này không kèm tham số từ trang
    cũ của nó, nên không được đổi;
  - `true`: chỉ đóng bài có lần động tới gần nhất (lúc tạo hoặc câu trả lời cuối) cách hiện tại từ
    `SelfStudyPolicy.OpenSetIdleTime` trở lên (đề xuất 6 giờ);
  - giữ nguyên việc nhờ AI soạn sẵn câu (`RequestCheck`, `RequestWarmUp`): hiện việc này chỉ chạy khi trang cũ mở.
- Controller: `POST sessions/leave-open?keepRecent=true`.
- Sửa chú thích: không còn nói tới "self-study home".
- Unit test (viết trước):
  - `KeepRecent` giữ bài vừa trả lời 10 phút trước;
  - `KeepRecent` đóng bài không ai động tới 7 giờ, có câu trả lời thì tính;
  - không tham số thì hành vi như cũ;
  - vẫn nhờ AI soạn sẵn câu.
- Không đổi DTO, không đổi bảng: web main không bị ảnh hưởng.

## 4. Frontend

### 4.1 `self-study/pages/SelfStudyPage.tsx`
- Bỏ import và nhánh `SelfStudyHome`, cùng `goHome`, `preselectedSkill`, `onOpenSession`, `onReviewMistakes`.
- Không có màn nào (`session`, `starting`, `review`) thì `<Navigate replace>` về `/student/learning`, mang theo `skill` nếu hợp lệ
  (`/student/learning?skill=X`). Dùng `replace` để nút Back của trình duyệt không bị dội lại.
- Một hàm `exit` chung cho mọi màn:
  - có `fromSessionId` thì về buổi nói (giữ như cũ);
  - có `from=history` thì về `/student/learning?history=1`;
  - còn lại về `/student/learning`.
- Sửa chú thích đầu file theo vai trò mới.

### 4.2 Nút quay lại: `SelfStudyPlayer.tsx`, `SessionResult.tsx`, `MistakeReview.tsx`
- Nhãn `selfStudy:backToSelfStudy` đổi thành `selfStudy:backToHub` (chuỗi đã có: "Về Trung tâm học tập").
- Giữ chữ ký `onExit`: `SelfStudyPage` quyết định đi đâu.
- `CompanionRail.tsx`: bỏ nhánh `homeSummary` và `resultSummary`, cùng hai interface `CompanionHomeSummary`, `CompanionResultSummary`.
  Sau khi bỏ trang cũ thì không còn chỗ nào truyền hai prop này (`SessionResult` đã thôi dùng `CompanionRail`).

### 4.3 `self-study/components/StartingSet.tsx`
- Khi không có lệnh bắt đầu nào đang chạy (tải lại trang, bookmark): chuyển về `/student/learning?skill=X` (`replace`) thay cho
  `?skill=X`. Sửa chú thích.

### 4.4 Hub: `AiPracticeHubView.tsx`, `hub/QuickSelfStudyStrip.tsx`
- Gọi `leave-open?keepRecent=true` một lần khi Hub mở (dùng `useRef`). Có bài bị đóng thì làm mới `["self-study"]`.
- `?skill=X`: tô sáng dòng kỹ năng (`data-preselected`, viền theo token) và cuộn tới dải tự học. Tham số được xóa khi học sinh bấm.
- `?history=1`: mở ngăn kéo. Đóng ngăn kéo thì xóa tham số (`replace`).
- Link "Lịch sử và lựa chọn khác" thành nút chữ nhỏ "Lịch sử" mở ngăn kéo, giữ `data-hub-self-study-more` cho test.
- `sessionsReady === false`: hàng dự phòng hiện `selfStudy:notReadyTitle` / `notReadyBody` (chuỗi đã có), không còn nút đi tới trang cũ.
  Lối ôn lỗi sai trên Hub giữ nguyên.
- Bỏ hai nhánh `navigate('/student/self-study?skill=…')` (khi server chưa sẵn sàng). Lúc đó nút gợi ý cuộn tới dải tự học, nơi đang hiện
  dòng "chưa mở".
- `onPracticeMore` (khi đã xong kế hoạch): cuộn tới dải tự học và đặt focus vào dòng gợi ý, không đổi trang.

### 4.5 Ngăn kéo mới `self-study/components/SelfStudyHistoryDrawer.tsx`
- Dùng `Modal presentation="drawer"` có sẵn trong `components/ui`: đã có khóa cuộn, phím Escape, giữ focus và trả focus về nút đã bấm.
- `useQuery(["self-study", "history", page, size], { enabled: open })`: chỉ gọi khi mở; chung key cache với các chỗ khác.
- Mỗi dòng gồm kỹ năng, ngày và điểm. Hàm `getHistoryScoreTone` chuyển từ trang cũ sang. Bấm một dòng thì mở
  `/student/self-study?session=ID&from=history`.
- Phân trang bằng `Pagination` dùng chung. Tải, lỗi, rỗng dùng `AsyncStates` và `selfStudy:historyEmpty`.
- Tiêu đề dùng `selfStudy:historyTitle`. Đủ 4 theme qua token, không icon `Sparkles` / `Wand2`.

### 4.6 Chỗ khác
- `ai-practice/pages/AiPracticePage.tsx`: `?category=skill-drill` thì ở lại Hub (`Navigate replace` về `/student/learning`).
- `proficiency/proficiencyModel.ts`: `SKILL_PRACTICE_ROUTE` của Grammar, Vocabulary, Reading thành `/student/learning?skill=X`; sửa
  chú thích.
- `layouts/AppShell.tsx` và route trong `App.tsx`: giữ nguyên (mục Học tập vẫn sáng khi đang ở `/student/self-study`).

### 4.7 Xóa file
- `self-study/components/SelfStudyHome.tsx` (559 dòng).
- `self-study/components/HubSelfStudySection.tsx` (284 dòng, hiện đã không còn chỗ nào dùng).

### 4.8 i18n (`en.json`, `vi.json`)
- Đổi giá trị `selfStudy.hub.more` thành "History" / "Lịch sử".
- Xóa 24 chuỗi mà sau thay đổi không còn chỗ nào dùng: `assessedAndPractising`, `chooseTitle`, `combo.action`, `combo.description`,
  `combo.title`, `companion.home`, `companion.homeNotReady`, `historyShowAll`, `hub.continue`, `hub.description`, `hub.measuredShort`,
  `hub.suggested`, `level`, `mistakesBody`, `mistakesTitle`, `size.hint`, `size.option`, `size.readingMeta`, `size.shortLabel`, `start`,
  `subtitle`, `title`, `tips.home`, `backToSelfStudy` (đều trong `selfStudy`, gồm cả dạng `_one` / `_other`).
- Giữ để dùng lại: `historyTitle`, `historyEmpty`, `historyScore`, `notReadyTitle`, `notReadyBody`, `historyShowFewer`.
- Tùy bạn chốt: 12 chuỗi đã không ai dùng từ trước: `card.tag`, `continue`, `minutes`, `nothingBody`, `nothingTitle`, `open`,
  `placement.action`, `placement.link`, `player.resultCounted`, `starting.failedTitle`, `starting.retry`, `today`.
- Sau khi sửa, chạy lại bước quét chuỗi (khóa nào còn được gọi trong `src/` và `scripts/`) để chắc không xóa nhầm khóa đang dùng.

## 5. Kiểm thử

**`test:self-study`** (`scripts/self-study.browser.mjs`):

| Cảnh hiện tại | Sửa thành |
|---|---|
| 1. Trang cũ: ba thẻ, lịch sử, gọi `leave-open` | `/student/self-study` về `/student/learning`; màn làm bài không gọi `leave-open` |
| 2. `?skill=Grammar` tô sáng thẻ | Về `/student/learning?skill=Grammar`, không có POST |
| 3. Chọn 10 câu rồi bấm thẻ Grammar | Chuyển sang `test:learning-hub`; ở đây vào bài bằng `?session=501` (mock trả bài sẵn) |
| 4–9. Câu hỏi, giải thích, báo lỗi câu, combo từ màn kết quả | Giữ nguyên |
| 10. Quay lại trang cũ, mở bài đọc từ lịch sử | Quay lại thì về Hub (kiểm địa chỉ); bài đọc mở bằng `?session=ID&from=history`, quay lại về `/student/learning?history=1` |
| Phần kế hoạch: `go("/student/self-study")` rồi chờ `chooseTitle` | Mở lại `?session=` trực tiếp |
| 12. Tiếng Việt, dựa vào `chooseTitle` | Dựa vào tiêu đề màn kết quả hoặc câu hỏi |
| Ảnh `home-en-mobile` | Bỏ |

**`test:learning-hub`** (`scripts/learning-hub.browser.mjs`):
- Server chưa sẵn sàng (khoảng dòng 875–890): dòng "chưa mở" hiện ngay trên Hub, địa chỉ không đổi; `skill-drill` thì ở lại `/student/learning`.
- Nút Lịch sử (khoảng dòng 1004):
  - trước khi bấm không có request lịch sử;
  - bấm thì ngăn kéo mở, có các dòng;
  - bấm một dòng thì tới `?session=ID&from=history`, quay lại thì ngăn kéo mở lại;
  - Escape đóng ngăn kéo và xóa `history=1`.
- "Luyện thêm" (khoảng dòng 1163): ở lại Hub, dải tự học được cuộn tới.
- Thêm:
  - Hub gọi `leave-open?keepRecent=true` đúng một lần khi mở;
  - `?skill=Grammar` tô sáng dòng;
  - chọn 10 câu rồi bấm Grammar gửi `{ skill, questionCount: 10 }` (chuyển từ `test:self-study`);
  - ảnh ngăn kéo en / vi và trên điện thoại 390px.

**`test:learning:live`, `test:proficiency`:** không kiểm trang cũ hay địa chỉ `?skill=`; chỉ chạy lại.

**Chạy trước khi báo xong:**
- backend: `dotnet test tests/Helix.UnitTests -c Rehearsal`;
- frontend: `npm run typecheck`, `npm run lint`, `test:i18n`, `test:student`, `test:quality`, `test:self-study`, `test:learning-hub`,
  `test:proficiency`, `vite build`.

## 6. Thứ tự làm và commit

1. Backend `leave-open` (commit riêng).
2. Frontend mục 4 cùng phần test mục 5 (một commit "remove the self-study home"). Các file Hub, `QuickSelfStudyStrip`, `en.json`, `vi.json`
   đang lẫn phần bạn sửa dở, nên cần tách bằng `git add -p`, hoặc đợi bạn xong phần của bạn rồi commit chung.
3. Tài liệu:
   - `student-learning-flow-plan.md`: UF5, UF6 ghi là đã bỏ trang cũ;
   - `learning-profile-mechanism-plan.md`, ghi chú cho GĐ4: Hub là nơi duy nhất chọn bài, lịch sử không vào ảnh chụp, `leave-open` tách
     khỏi lệnh GET của ảnh chụp.

## 7. Ảnh hưởng tới GĐ3, GĐ4 và rủi ro

- **3.1:** địa chỉ bài ôn và phiên theo chủ điểm giữ nguyên. Hai nút "Luyện thêm" được sửa ở mục 4.4.
- **3.2:** màn ôn vẫn ở `?review=1`, quay lại về Hub. Hub chỉ còn một lối vào "Ôn N lỗi sai". Hướng B vẫn giữ.
- **3.3, 3.4:** không ảnh hưởng.
- **GĐ4:** ảnh chụp chỉ phục vụ Hub, Tổng quan, Hồ sơ. Lịch sử tải riêng khi mở ngăn kéo.
- **Rủi ro:**
  - bài bỏ dở trên 6 giờ được tính vào lúc học sinh mở Hub, có thể là hôm sau, nên bước kế hoạch được tính xong vào ngày mở Hub;
  - trong lúc bạn sửa giao diện song song, Claude đọc lại từng file ngay trước khi sửa;
  - web main không đổi gì: vẫn có trang cũ và vẫn gọi `leave-open` không kèm tham số.

## 8. Kết quả (2026-12-12)

**Đã làm:**
- Backend: commit `f5a288e1` (`leave-open?keepRecent=true`, `SelfStudyPolicy.OpenSetIdleTime` = 6 giờ, 4 unit test mới). Chưa push.
- Frontend (chưa commit, nằm chung working tree với phần giao diện bạn đang sửa):
  - `SelfStudyPage.tsx` chỉ còn ba màn (`starting`, `session`, `review`). Địa chỉ không có màn nào thì về Hub, có `?skill=` hợp lệ thì
    mang theo. Mọi nút quay lại về Hub. Bài ôn mở từ buổi nói về buổi nói. Bài mở từ ngăn kéo về `?history=1`.
  - File mới `self-study/historyLinks.ts` (địa chỉ của ngăn kéo) và `self-study/components/SelfStudyHistoryDrawer.tsx`.
  - Đã xóa `SelfStudyHome.tsx` và `HubSelfStudySection.tsx`. `CompanionRail` bỏ `homeSummary`, `resultSummary` và `LevelProgressTrack`.
  - `selfStudyApi.leaveOpen()` luôn gửi `keepRecent=true`: sau khi bỏ trang cũ, Hub là nơi duy nhất gọi lệnh này.
  - i18n: `selfStudy.hub.more` thành "History" / "Lịch sử". Xóa 46 chuỗi `selfStudy` không còn chỗ nào dùng trong `src/` và `scripts/`.

**Lệch so với kế hoạch:**
- `?skill=X`: Hub đọc tham số một lần khi mở, tô sáng dòng đó, rồi xóa tham số khỏi địa chỉ ngay (`replace`), không đợi học sinh bấm.
  Lý do: quay lại Hub sau khi làm bài sẽ không tô sáng lại.
- Số mục i18n bị xóa là 46 (24 + 12 chuỗi của kế hoạch là 37 mục, vì `mistakesTitle` có hai dạng số nhiều). Chín mục thêm:
  - chuỗi chỉ phần đã bỏ của `CompanionRail` dùng (`companion.snapshotTitle`, `sessionsDone`, `recentAccuracy`, `levelsTitle`,
    `notEnough`; `result.summaryTitle`, `result.mistakesLabel`);
  - `card.title`, `card.description`: chỉ hàng dự phòng cũ của Hub dùng.
- `historyShowFewer` được giữ vì màn kết quả còn dùng. Ngăn kéo không dùng nó (có phân trang, không thu gọn).
- Hàng "Ôn N lỗi sai" trên Hub nay hiện cả khi server chưa có phiên tự học (`sessionsReady = false`). Trước đó lối vào này nằm ở trang
  cũ, nên nếu không sửa thì bỏ trang cũ sẽ làm mất lối ôn lỗi sai.
- Hàng dự phòng của Hub có ba trạng thái: đang tải (khung xám), lỗi (nút thử lại, chuỗi `common` có sẵn), server chưa có tự học
  (`notReadyTitle` / `notReadyBody`).
- Hub đưa dải tự học vào tầm nhìn bằng id `hub-self-study`, không dùng ref. Lý do: luật `react-hooks/refs` báo lỗi khi hàm dùng ref nằm
  trong `nextStep`.
- Đóng ngăn kéo thì về trang 1, để lần mở sau thấy bài mới nhất trước.

**Kiểm tra (2026-12-12, trên bản chép của working tree):**
- Backend: `dotnet test tests/Helix.UnitTests -c Rehearsal` 6221/6221.
- Frontend:
  - qua: `typecheck`, `lint`, `test:i18n` 46/46, `test:student`, `vite build`, `test:routes`;
  - `test:self-study` 15 PASS: Hub thay trang cũ, `?skill=`, ngăn kéo phân trang, quay lại mở lại ngăn kéo, ảnh ngăn kéo en / vi /
    điện thoại;
  - `test:learning-hub` 18 PASS: hàng "chưa mở" ngay trên Hub, `skill-drill` ở lại Hub, `leave-open?keepRecent=true`, ngăn kéo chỉ
    tải khi mở, "Luyện thêm" ở lại Hub.
- Lỗi có sẵn, bản trước khi sửa cũng lỗi y như vậy:
  - `test:quality`: 5 icon `Sparkles` trong `src/features/exercises/components/`;
  - `test:proficiency`: "the retake is a secondary button while practice is the first step".
- Chưa chạy: `test:learning:live` cần backend thật.

**Còn lại:**
- `home/DailyOceanQuestMap.tsx` dòng 39 còn chú thích nhắc `SelfStudyHome`. File này thuộc phần bạn đang sửa nên Claude chưa đụng.
- Màn kết quả khi đã xong kế hoạch có hai nút cùng chữ "Về Trung tâm học tập": nút của màn kết quả và nút của `PlanStation`.
