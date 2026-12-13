# Tự học GĐ2: AI soạn trước khi hết câu, lưu nháp

Viết ngày 2026-11-30, đối chiếu với code tại commit `a29c944a`. Kế hoạch gốc: [self-study-plan.md](self-study-plan.md).
Trạng thái (cập nhật 2026-12-08): **lát 2.1 đến 2.5 đã triển khai và commit** (`84d6a44c`, `4b6ab4b6`, `038abafe`; GĐ4 và D9 ở `a3e46240`), đã vào `develop`. Lát 2.0 có số đo máy (2026-12-01) nhưng **chưa có kết luận của người soát**. Lát 2.6: công tắc **đã bật trên một máy phát triển**, chưa có số đo ghi lại. Không cần migration.

**Cập nhật 2026-12-08, khác bản kế hoạch dưới đây (code là nguồn đúng):**

| Mục | Kế hoạch | Code hiện tại (`SelfStudyAiPolicy`, `SelfStudyPolicy`) |
|---|---|---|
| Mức AI soạn | PreA1 đến B2 (D5) | **PreA1 đến C2** (mọi mức tự học luyện), từ `84d6a44c` |
| Nháp chưa duyệt mỗi ô | 30 | **100** (`MaxDraftsPerCell`) |
| Việc soạn mỗi học sinh mỗi ngày | 5 | **12** (`MaxJobsPerStudentPerDay`, khoảng 12 × 5.700 token) |
| Câu AI trong một buổi | lấp phần thiếu | Câu đã duyệt phát trước; tỉ lệ AI mục tiêu **30%** (`AiShare`), AI soạn thêm khi học sinh còn dưới **4** câu AI chưa gặp ở mức đó (`DraftBuffer`), mỗi việc **5** câu |
| Việc tiếp theo | không có | Sau một việc đã lưu câu, kiểm lại sau **30 giây**, tối đa **3** việc liên tiếp mỗi lần bắt đầu hoặc kết thúc buổi |
| Prompt soạn | `self-study-writer-v3` | **`self-study-writer-v4`**; bộ chấm vẫn `self-study-option-judge-v1` |
| Cầu nối DeepSeek | đang chạy trên một máy | **Đã gỡ khỏi máy phát triển ngày 2026-12-09** (chưa từng commit). Bộ viết, bộ chấm và bộ kiểm tra của kho đều chỉ đi qua Gemini |

Mặc định trong `backend/.env.example` vẫn là `SelfStudyAi__Enabled=false`; chỉ môi trường đã bật mới ghi nháp vào kho chung.

**Kiểm tra chạy thật (2026-12-08):** `backend/tools/Helix.LearningAcceptance` chạy API thật với công tắc bật, worker thật và PostgreSQL thật (DB tạm), chỉ thay người viết và người chấm bằng bản viết sẵn để không tốn tiền: một buổi Ngữ pháp đã duyệt làm worker soạn 5 nháp, buổi sau phát 4/5 câu nguồn `AiDraft`. `npm run test:learning:live` kiểm trên trình duyệt rằng cả 4 câu đều có nhãn "Câu do AI soạn, chưa được duyệt". Bộ này không đo chất lượng câu của Gemini; việc đó vẫn là lát 2.0 (`Helix.SelfStudyAiGate`).

**Còn mở:**
- Lát 2.0: người soát 50 câu (ngưỡng 2/50) chưa ghi kết luận, trong khi công tắc đã bật ở một môi trường.
- Khi kho đã duyệt mỏng, một buổi 5 câu có thể có 4 câu AI chưa duyệt (bài chạy thật cho thấy đúng như vậy). Đây là quy tắc "kho hết câu đã duyệt thì thêm câu AI đúng mức" của phương án A ([self-study-improvements-plan.md](self-study-improvements-plan.md), mục 6), không phải lỗi; muốn giữ tối đa 30% thì phải đổi quy tắc đó.
- Việc soạn tự học chưa hiện trong `/admin/ai-reports`, nên chưa theo dõi được chi phí khi công tắc bật.
- D5 (chỉ PreA1 đến B2) đã bị code thay bằng PreA1 đến C2; cần chốt lại có giữ C1, C2 không.

**Sửa ngày 2026-11-30, theo ý bạn:** học sinh **không bao giờ chờ AI**. Bản trước soạn ngay lúc học sinh bấm (chờ ước tính 8 đến 12 giây);
bản này soạn **trước khi hết câu**, chạy nền, và đưa phần soạn sẵn của GĐ3 cũ lên GĐ2.

## 1. Mục tiêu và phạm vi

Khi số câu chưa gặp của một học sinh ở một kỹ năng và mức sắp hết, hệ thống tự soạn thêm câu Ngữ pháp hoặc Từ vựng, chạy nền.
Câu đạt kiểm tra tự động được lưu thành **nháp** trong kho tự học và phát ở các buổi sau, có nhãn "Câu do AI soạn, chưa được duyệt".
Coordinator duyệt, sửa hoặc xóa lúc nào cũng được.

Tạo buổi **không bao giờ gọi AI**: thời gian tạo buổi như GĐ1 (trung vị đo được 2,4 giây, DB ở xa).

**Không làm trong GĐ2:** Reading (chỉ dùng câu đã duyệt), kiểm tra lại nháp bị coordinator sửa (GĐ3), màn coordinator xem báo lỗi và lọc nháp AI
tự học (GĐ4), tính câu AI vào hồ sơ năng lực.

## 2. Đã có sẵn từ GĐ1

| Phần | Hiện trạng |
|---|---|
| Nguồn `AiDraft` | Ràng buộc database đã cho phép; màn làm bài đã có nhãn AI |
| Tính điểm, điểm yếu | Chỉ tính câu `Approved`, nên câu AI tự động không vào hồ sơ |
| Báo lỗi | Đã lưu một báo lỗi mỗi học sinh mỗi câu, tối đa 10 mỗi ngày |
| Bản chụp câu hỏi | Buổi đã tạo không đổi khi nháp bị sửa hoặc xóa |
| Lưu nháp vào kho | Dùng lại `CatalogDraftWriter.SaveStandaloneAsync` (câu `OriginKind = AI` bắt buộc có `content_jobs`) |
| Xóa của coordinator | Xóa mềm, nên khóa ngoại từ `self_study_items` không cản |
| Duyệt nháp | Trigger chỉ đòi mức CEFR, 2 đến 8 phương án, đúng một đáp án, giải thích và nguồn gốc; không đòi mục tiêu học hay chủ đề |
| Hàng việc | `content_jobs` đã có `status` (`Queued`, `Processing`, `Completed`, `Failed`…), `lease_until`, `idempotency_key` |

## 3. Điều kiện trước khi bật

1. **Cổng AI chưa đạt.** Lượt đo 2026-11-27 qua 96/100 câu. Chưa ai ghi kết luận; Claude đọc thấy khoảng 6 câu mơ hồ rõ trong 96, cao hơn
   ngưỡng 2/50. Lát 2.0 xử lý việc này.
2. **Khóa Gemini hết số dư** (HTTP 402, ngày 2026-11-30). Viết code và test bằng bộ giả thì làm được ngay; đo và chạy thật phải nạp tiền.
3. **Cầu nối DeepSeek tạm thời** đang chuyển bộ kiểm tra của kho sang DeepSeek trên máy này. Khi đo và chạy GĐ2 phải đặt `Ai__Provider=Gemini`,
   vì số đo trước đó là của Gemini và bản ghi kiểm tra sẽ ghi nhầm tên model. (2026-12-09: cầu nối đã gỡ, mọi lượt gọi đi qua Gemini; `Ai__Provider` và `DeepSeek__*` trong `.env` cục bộ không còn tác dụng.)

Công tắc `SelfStudyAi__Enabled` **mặc định tắt**. Các lát 2.1 đến 2.5 làm được trong khi Cổng AI chưa đạt; chỉ bật sau khi đạt. (2026-12-08: đã bật trên một máy phát triển trước khi lát 2.0 có kết luận.)

## 4. Thiết kế

### 4.1 Khi nào soạn

Sau hai thời điểm, **khi phản hồi đã gửi cho học sinh**:

- một buổi Ngữ pháp hoặc Từ vựng vừa được tạo;
- một buổi vừa kết thúc (làm hết hoặc bấm kết thúc).

Hệ thống đếm số câu chưa gặp **của học sinh đó** ở mức luyện của buổi tiếp theo (câu đã duyệt và nháp được phát). Dưới **10 câu** (2 buổi) thì
xếp một việc soạn 5 câu cho ô kỹ năng × mức đó.

Không xếp việc khi: công tắc tắt; mức ngoài PreA1 đến B2; ô đã đủ 30 nháp chờ duyệt; học sinh đã dùng hết 5 lượt hôm nay; ô đó đang có việc dở;
AI vừa lỗi trong 10 phút qua.

Học sinh mới hay học sinh vừa lên mức: buổi đầu dùng câu hiện có (đã duyệt, mức dưới hoặc ôn lại như GĐ1), việc soạn chạy ngay sau đó, buổi thứ hai
đã có câu mới.

### 4.2 Việc soạn chạy ở đâu

```text
Yêu cầu của học sinh (tạo hoặc kết thúc buổi)
  -> lưu buổi, trả phản hồi
  -> kiểm tra điều kiện 4.1; khóa kho, tạo content_jobs (Queued, lease_until = 2 phút) nếu ô chưa có việc dở
  -> đưa id việc vào hàng đợi TRONG máy chủ vừa nhận yêu cầu
Tiến trình nền của chính máy chủ đó (một việc một lúc)
  1. Nhận việc: Queued -> Processing, gia hạn lease
  2. Đọc nhãn và danh sách tránh lặp từ kho tự học
  3. Gọi AI soạn và kiểm tra (không giữ transaction)
  4. Khóa kho, transaction ngắn: kiểm trùng lần nữa, kiểm giới hạn ô, lưu câu đạt, ghi bản ghi kiểm tra
  5. Đóng việc: Completed (kèm số liệu) hoặc Failed (kèm mã lỗi)
```

- **Chỉ máy nhận yêu cầu mới chạy việc đó**, không có máy nào đi quét bảng tìm việc. Máy phát triển khác nối DB chung không nhận nhầm việc, kể cả máy
  chạy code cũ; máy tắt công tắc không bao giờ xếp việc.
- Máy chủ khởi động lại giữa chừng: hàng đợi trong bộ nhớ mất, dòng việc ở lại. Lease hết hạn thì lần kích hoạt sau coi việc đó đã chết
  (đánh `Failed`, mã `SELF_STUDY_AI_LEASE_EXPIRED`) rồi xếp việc mới.
- Một việc một lúc trên mỗi máy, mỗi lần chỉ mượn một kết nối DB trong thời gian ngắn, vì session pooler chỉ cho 15 kết nối cho cả nhóm.
- Câu soạn ra dùng chung: mọi học sinh cùng ô đều nhận được, nên khi đã có nhiều học sinh, phần lớn buổi không cần soạn.

### 4.3 Thứ tự chọn câu khi tạo buổi (Grammar, Vocabulary)

| # | Nguồn |
|---|---|
| 1 | Đã duyệt, chưa gặp, đúng mức, trúng điểm yếu |
| 2 | Đã duyệt, chưa gặp, đúng mức |
| 3 | Nháp được phát, chưa gặp, đúng mức, trúng điểm yếu |
| 4 | Nháp được phát, chưa gặp, đúng mức |
| 5 | Đã duyệt, chưa gặp, mức kề dưới |
| 6 | Nháp được phát, chưa gặp, mức kề dưới |
| 7 | Ôn lại câu **đã duyệt** gặp lâu nhất |
| 8 | Chỉ khi không có gì: mức kề trên |

Công tắc tắt thì bỏ bước 3, 4, 6 và không soạn: đúng hành vi GĐ1.

### 4.4 Bộ viết

- Interface mới `ISelfStudyQuestionWriter`; bản Gemini dựa trên `Writer.cs` của công cụ thử (prompt `self-study-writer-v2`).
- Đầu vào **chỉ gồm** kỹ năng, mức, tên nhãn (nhãn đang yếu của học sinh làm phát sinh việc đứng trước, không kèm điểm số), số câu, danh sách tránh
  lặp lấy từ kho tự học. Không gửi tên, mục tiêu, bài làm, ghi chú; không bao giờ gửi câu placement.
- Mỗi việc soạn đúng 5 câu (đơn vị đã đo).
- Chỉ soạn cho PreA1 đến B2 (các mức đã có hướng dẫn và đã đo).

### 4.5 Cổng kiểm tra (chạy theo thứ tự, trượt bước nào loại câu đó)

1. **Cấu trúc:** đề có chỗ trống `___`; đúng 4 phương án khác nhau; đúng một đáp án; có nhãn (tối đa 60 ký tự); giải thích tiếng Việt, không gọi
   phương án bằng chữ cái; qua `QuestionContentPolicy.PublicationErrors`. Server **xáo phương án** trước khi gắn khóa A đến D.
2. **Trùng lặp:** loại câu trùng dấu vân tay với bất kỳ câu nào của hai kho, **kể cả nháp đã xóa** (để câu bị coordinator xóa không quay lại);
   loại câu gần trùng (từ 85% số từ) với câu của hai kho. So sánh hoàn toàn trên server.
3. **Bộ kiểm tra của kho** (`ICatalogAiReviewer`, không sửa prompt): loại `AI_AMBIGUOUS_QUESTION`, `AI_ANSWER_DISAGREEMENT`,
   `AI_EXPLANATION_UNSUPPORTED`, `AI_CLASSIFICATION_MISMATCH`; `AI_LEVEL_DIFFERENCE` từ 2 bậc; mã lạ.
4. **Mới, chấm từng phương án** (`ISelfStudyOptionJudge`): điền từng phương án vào chỗ trống, trộn lẫn các câu, hỏi model "câu này có chấp nhận
   được trong một cách hiểu tự nhiên nào không", **không cho biết đáp án**. Chỉ đạt khi phương án chấp nhận được là đúng một và trùng khóa.
   Câu trả lời thiếu mục hoặc không đọc được thì loại cả lượt.

Bước 3 hoặc 4 không chạy được thì **không câu nào đạt**.

Vì việc chạy nền, chậm không còn ảnh hưởng học sinh: có thể dùng model chấm mạnh hơn model soạn nếu lát 2.0 cho thấy cần.

### 4.6 Lưu nháp

Trong `ExecuteCatalogAuthoringAsync`, ngân hàng tự học:

1. Kiểm tra lại trùng lặp và giới hạn ô.
2. Mỗi câu: `SaveStandaloneAsync` với `SingleChoice`, `OriginKind = AI`, `ContentJobId`, nhãn, giải thích
   `{ rationale, commonMistakeNote }`; người tạo là học sinh làm phát sinh việc soạn. Không tạo quyết định duyệt, không đụng trigger.
3. **Đọc lại câu từ database** rồi mới tính `QuestionContentPolicy.DraftFingerprint`: cột `jsonb` sắp lại JSON, nên dấu tính từ bản trong bộ nhớ
   sẽ không khớp về sau.
4. Ghi `content_quality_checks`: `policy_version = self-study-gate-v1`, `Succeeded`, model, phiên bản prompt, các ghi chú của bộ kiểm tra.

`content_jobs`: `kind = SelfStudyAi`, `parameters` (kỹ năng, mức, nhãn), `result_manifest` (số soạn, đạt, lưu, lý do loại, thời gian từng bước),
`lease_until`.

Lưu từng câu tốn nhiều lượt gọi database trong khi giữ khóa chung của kho (coordinator đang soạn hay duyệt sẽ chờ). Test native phải đếm; nếu vượt
ngân sách thì tách phần chèn theo lô của `CatalogBulkQuestionSaver` ra dùng chung, không viết bộ lưu thứ hai.

### 4.7 Nháp được phát

Đủ **tất cả**:

- Thuộc kho tự học; bộ một câu và phiên bản đều `Draft`, chưa xóa.
- Việc nguồn có `kind = SelfStudyAi`.
- Có bản ghi `self-study-gate-v1` đạt, dấu vân tay bằng nội dung hiện tại.
- Không có báo lỗi đang mở (của bất kỳ học sinh nào).

Hệ quả: coordinator sửa thì ngừng phát; xóa hoặc trả lại thì ngừng; duyệt thì thành câu chính thức. Nháp do coordinator tạo (kể cả bằng AI)
không bao giờ được phát. Buổi đã tạo trước khi có báo lỗi vẫn giữ câu đó.

### 4.8 Giới hạn và xử lý lỗi

| Giới hạn | Mặc định | Cách tính |
|---|---|---|
| Ngưỡng bắt đầu soạn | Dưới 10 câu chưa gặp | Của học sinh đó, ở ô của buổi tiếp theo |
| Nháp chưa duyệt mỗi ô kỹ năng × mức | 30 | Mọi nháp `SelfStudyAi` chưa xóa, chưa duyệt, kể cả câu bị báo lỗi |
| Việc soạn mỗi học sinh mỗi ngày (giờ Việt Nam) | 5 | Số việc học sinh làm phát sinh, **trừ** việc hỏng do nhà cung cấp AI |
| Việc dở mỗi ô | 1 | Ô đang có việc `Queued` hoặc `Processing` còn lease thì không xếp thêm |
| Thời hạn một việc | 2 phút | Quá hạn thì `Failed` |
| Nghỉ sau khi nhà cung cấp lỗi | 10 phút | Còn việc hỏng do hết tiền, hết hạn mức, quá hạn… trong khoảng này thì không xếp việc |

(2026-12-08: số trong code đã đổi, xem bảng ở đầu tài liệu: 100 nháp mỗi ô, 12 việc mỗi ngày, 7 mức.)

Chi phí bị chặn trên (bản kế hoạch): 2 kỹ năng × 5 mức × 30 = tối đa 300 nháp chờ duyệt (code hiện tại: 2 × 7 × 100 = 1.400); đầy thì không gọi AI nữa cho đến khi coordinator duyệt hoặc xóa.
Số đo 2026-11-27 cho một lượt 5 câu (soạn và bộ kiểm tra của kho): 3 request, trung bình khoảng 3.400 token vào, 1.400 token ra, trung vị 5,8 giây.
Bước chấm từng phương án thêm một request, **chưa đo**.

### 4.9 API và giao diện

- Tạo buổi không đổi API. `SelfStudySessionDto` thêm `notice` (chỉ trả khi vừa tạo buổi, không lưu): `NewQuestionsPreparing` khi buổi phải bù bằng câu
  mức dưới hoặc ôn lại và một việc soạn vừa được xếp; `NewQuestionsLimit` khi không soạn được (hết lượt, đầy ô, AI lỗi).
- Màn hình hiện thông báo ngắn, ví dụ "Câu mới đang được chuẩn bị cho buổi sau". **Không có màn chờ.** Giữ thiết kế hiện tại; thêm chuỗi dịch vào
  `en.json`, `vi.json`.
- Trang chủ tự học không đổi: kỹ năng "sẵn sàng" vẫn tính theo câu đã duyệt.

### 4.10 Cấu hình

`SelfStudyAi__Enabled` (mặc định `false`), `SelfStudyAi__Model` và `SelfStudyAi__JudgeModel` (để trống thì dùng `Gemini__Model`), các giới hạn ở 4.8.
Chỉ thêm tên khóa vào `backend/.env.example`. Đăng ký dịch vụ và tiến trình nền trong **file mới** `SelfStudyAiRegistration.cs`, không sửa
`AiTextProviderRegistration.cs` vì file đó đang chứa thay đổi DeepSeek chưa commit.

### 4.11 Phía coordinator

Nháp AI tự học nằm chung danh mục (lọc nguồn AI), duyệt, sửa, xóa bằng luồng hiện có: mở nháp, chạy kiểm tra hoặc bỏ qua, bấm duyệt (tối đa 20 câu
mỗi lần). "Xóa mọi nháp" sẽ xóa cả chúng; số câu nháp và tỷ lệ đã duyệt trên trang kho sẽ đổi theo. Giao diện hiện không hiển thị người tạo;
nhãn "Hệ thống tạo" và bộ lọc riêng để GĐ4.

## 5. Các lát triển khai

| Lát | Việc | Xong khi | Cần AI thật |
|---|---|---|---|
| 2.0 | Viết bộ chấm từng phương án; công cụ thử chạy lại trên 96 câu đã lưu, rồi một lượt 100 câu mới qua đủ cổng; bạn (nên thêm giáo viên) soát 50 câu | Không quá 2/50 câu sai hoặc mơ hồ; có số câu tốt bị loại oan, tỷ lệ đạt, thời gian | Có |
| 2.1 | Hàm thuần: cổng cấu trúc, xáo phương án, phán xét mã loại, thứ tự chọn câu có nháp, điều kiện xếp việc, các giới hạn | Unit test | Không |
| 2.2 | Bộ viết, bộ chấm, cấu hình, đăng ký | Unit test với HTTP giả | Không |
| 2.3 | Lưu nháp, bản ghi kiểm tra | Test native: qua trigger thật, dấu vân tay khớp sau khi đọc lại, coordinator **duyệt được** nháp | Không |
| 2.4 | Xếp việc, hàng đợi trong máy chủ, tiến trình nền, lease, đóng việc | Unit và native: một việc mỗi ô, khởi động lại thì lease hết hạn, công tắc tắt thì không xếp gì | Không |
| 2.5 | Lọc nháp được phát, thứ tự chọn mới, `notice`, chuỗi dịch | Unit, native và kịch bản trình duyệt; công tắc tắt thì test GĐ1 giữ nguyên | Không |
| 2.6 | Chạy thật với công tắc bật: kiểm tra DB, thời gian việc nền, thử báo lỗi và duyệt | Bạn đồng ý trước vì sẽ ghi nháp vào kho chung; có số đo | Có |

Lát 2.1 và 2.2 làm song song với 2.0 được. 2.6 chỉ chạy khi 2.0 đã đạt.

**Kết quả (2026-11-30): lát 2.1 đến 2.5 xong; 2.0 và 2.6 chưa làm** (cần Gemini có tiền). Đã commit ngày 2026-12-02 và 2026-12-04 (xem trạng thái ở đầu tài liệu).

- Code mới ở `Features/SelfStudy/Ai/` (chính sách, cổng, bộ quyết định, đọc dữ liệu, xếp việc, kiểm tra nền, chạy việc), bộ viết và bộ chấm Gemini,
  hàng đợi và tiến trình nền trong `SelfStudyAiWorker.cs`, đăng ký trong `SelfStudyAiRegistration.cs`. Không sửa `AiTextProviderRegistration.cs`.
- **Khác bản kế hoạch:**
  - Tạo buổi, trả lời câu cuối và kết thúc buổi chỉ **gửi lệnh kiểm tra vào hàng đợi**; việc đếm câu và xếp việc chạy nền. Chỉ khi buổi vừa tạo
    đã phải bù (câu ôn, câu mức dưới, thiếu câu) thì mới quyết định ngay trong yêu cầu, để màn hình biết báo gì.
  - Ô kỹ năng × mức của việc nằm ở đầu `idempotency_key` (`self-study:Grammar:A1:<guid>`), để kiểm "ô đang có việc" bằng một phép so chuỗi.
  - Lượt trong ngày chỉ đếm việc không thất bại (cả việc hết hạn do khởi động lại cũng không tính).
  - Prompt soạn là `self-study-writer-v3`: v2 đã đo cộng một dòng bắt buộc đúng một chỗ trống `___`. Prompt bộ chấm là `self-study-option-judge-v1`, **chưa đo**.
  - Thông báo hiện bằng toast khi vừa tạo buổi, không thêm khung mới trên màn hình.
- **Test:** 4583/4583 test backend qua (có 45 test mới: cổng, bộ quyết định, thứ tự chọn câu, bộ viết và bộ chấm với nhà cung cấp giả).
  Native PostgreSQL 17, `--self-study-ai` (AI giả lập, không gọi mạng): kiểm tra nền xếp đúng một việc; việc lưu 3/5 câu qua bộ ghi của kho và
  trigger thật, có bản ghi cổng, không có quyết định duyệt, người tạo là học sinh, `questions.is_active=false`; buổi sau phát câu đã duyệt trước rồi
  nháp, không ôn nháp, không tính điểm nháp; báo lỗi, coordinator sửa, coordinator duyệt đều làm ngừng phát; duyệt được cả khi chạy kiểm tra và khi
  bỏ qua; việc hết hạn được đóng; hai yêu cầu cùng lúc chỉ tạo một việc. Một việc lưu 3 câu tốn 37 câu lệnh DB.
  `--self-study` cũ vẫn qua, số câu lệnh không đổi (tạo buổi 12, trả lời 5, câu cuối 11, gợi ý 9).
  Giao diện: typecheck, lint, build, `test:quality`, `test:i18n` (46), `test:self-study` (thêm bước thông báo và nhãn AI) qua.
- **Chưa làm:** đo thật (2.0), chạy thật (2.6); chưa chạy toàn bộ `--native`; chưa đo thời gian giữ khóa kho trên DB ở xa.
- **GĐ4 và D9 (2026-11-30; commit `a3e46240` ngày 2026-12-02):**
  - Bộ lọc "Nguồn" của kho tự học có thêm "AI soạn cho tự học" và "Có học sinh báo lỗi" (giá trị `SelfStudyAi`, `Reported`, không phải nguồn lưu trong DB).
  - Thẻ câu hiện "Hệ thống tạo (tự học)" và số báo lỗi đang mở; khung xem câu liệt kê lý do và ghi chú (không có tên học sinh) với nút "Đóng báo lỗi".
    API trả `CreatedByName` rỗng cho câu AI tự học. Đóng báo lỗi có ghi audit; nháp AI bị ẩn vì báo lỗi sẽ được phát lại.
  - HTTP 402 nay báo `CATALOG_AI_BALANCE_EXHAUSTED` (bản dịch đã có), áp cho mọi dịch vụ dùng `GeminiProviderErrors`.
  - Bộ native `--self-study-ai` có thêm bước kiểm tra hai bộ lọc, báo lỗi, tên người tạo và đóng báo lỗi.
- **Lưu ý trên máy này:** khi `Ai__Provider=DeepSeek`, bộ kiểm tra của kho trong việc soạn cũng đi qua cầu nối DeepSeek; bộ viết và bộ chấm luôn gọi Gemini.

**Kết quả lát 2.0, phần máy đo (2026-12-01, Gemini đã nạp tiền, chờ người soát):**

- Công cụ `Helix.SelfStudyAiGate` có thêm hai chế độ dùng chính các lớp của app (`AppPipeline.cs`): `--judge-saved` (chỉ bộ chấm, trên
  câu đã lưu) và `--app-run` (bộ viết v3, cổng hình thức, trùng lặp so với bản xuất kho chỉ đọc, bộ kiểm tra của kho, bộ chấm). Không ghi DB.
  Kết quả ở `C:\Users\ASUS\helix-ai-gate\2026-12-01`. Model cho cả ba vai: `gemini-3.1-flash-lite`.
- **Bộ chấm trên 96 câu đã qua của lượt v2 (2026-11-27):** bắt 5/6 câu mơ hồ rõ (sót câu 15 "Who/What"), 5/6 câu còn phân vân,
  loại 16/84 câu còn lại; đọc lại thì phần lớn là mơ hồ thật (rarely/never/always, can/might/must), khoảng 3–4 câu bị loại oan
  (20, 32, 36). 20 lần gọi, mỗi lần khoảng 1,1–2,7 giây.
- **Lượt mới 100 câu qua đủ cổng:** 63/100 đạt. Loại: bộ chấm 27 (21 câu có 2 phương án điền được), bộ kiểm tra của kho 11, trùng 1, hình thức 0.
  Không việc nào lỗi; bộ kiểm tra của kho đọc được cả 40 lần gọi (bản sửa eba328b2 chạy đúng với Gemini thật). Mỗi việc 5 câu tốn
  4 lần gọi và khoảng 6,5–9 giây (soạn 2,4–3,4 s, kiểm tra 2,2–3,9 s, chấm 1,1–1,8 s).
- Claude đọc 63 câu đạt: 0 câu mơ hồ rõ, 2 câu đáng hỏi (72 "put off the lights", 74 "get on your coat"). Chưa phải kết luận:
  ngưỡng 2/50 do người soát trang `soat-50-cau.html` (50 câu chia đều theo kỹ năng và mức) quyết.

**Nếu 2.0 không đạt:** chỉnh prompt hoặc đổi model chấm, đo lại tối đa một vòng nữa. Vẫn không đạt thì dừng, giữ công tắc tắt.

Lượng gọi ước tính cho 2.0: khoảng 20 request để chạy lại 96 câu, khoảng 80 request cho lượt mới 100 câu.

## 6. Kiểm thử

| Loại | Trường hợp |
|---|---|
| Unit | Từng điều kiện cổng; bộ kiểm tra hoặc bộ chấm hỏng thì không câu nào đạt; thứ tự 8 bước; điều kiện xếp việc (ngưỡng, hết lượt, đầy ô, đang có việc, đang nghỉ, công tắc tắt); nội dung gửi AI không có dữ liệu cá nhân và câu placement |
| Native PostgreSQL (cụm cục bộ, không dùng DB chung) | Lưu nháp qua trigger; sửa, xóa, báo lỗi thì ngừng phát; duyệt cả hai cách (có kiểm tra, bỏ qua); hai yêu cầu cùng lúc chỉ xếp một việc mỗi ô; lease hết hạn; không vượt 30 mỗi ô; tạo buổi không gọi AI; đếm lượt gọi DB và thời gian giữ khóa kho |
| Hồi quy | Placement và đề cũ không thấy nháp; điểm, mức luyện, điểm yếu không đổi vì câu AI; thời gian tạo buổi không tăng |
| Giao diện | typecheck, lint, `test:quality`, `test:i18n`, build, `test:self-study` thêm hai thông báo |

## 7. Rủi ro và hạn chế đã biết

| Vấn đề | Ghi chú |
|---|---|
| Học sinh đã hết câu đã duyệt thì **mức luyện đứng yên** | Câu AI không tính điểm (quyết định Q2); mức chỉ đổi khi có thêm câu đã duyệt hoặc kết quả placement mới. Cần coordinator duyệt dần nháp |
| Câu sai vẫn có thể lọt | Người viết và người chấm cùng là AI; giảm bằng bước chấm từng phương án, nhãn AI, báo lỗi ẩn ngay |
| Học sinh làm quá nhanh vẫn có thể hết câu trước khi việc soạn xong | Khi đó buổi dùng câu mức dưới hoặc ôn lại, kèm thông báo; không bao giờ chờ |
| Việc nền mất khi máy chủ khởi động lại | Lease hết hạn, lần kích hoạt sau xếp lại; không mất dữ liệu |
| Việc nền giữ khóa kho lúc lưu | Coordinator đang soạn hay duyệt có thể chờ thêm một chút; test native đo thời gian giữ khóa |
| Một học sinh báo lỗi để ẩn nhiều câu | Tối đa 10 mỗi ngày; GĐ4 cho coordinator đóng báo lỗi |
| Ô bị lấp bởi câu bị báo lỗi | Chúng vẫn tính vào 30 cho đến khi coordinator xử lý |
| Máy khác dùng chung DB bật công tắc | Mọi nháp vào cùng kho; chỉ bật ở môi trường đã thống nhất |

## 8. Quyết định

**Đã chốt (2026-11-30):** học sinh không chờ AI; soạn trước, chạy nền (bản này).

| # | Câu hỏi | Đề xuất |
|---|---|---|
| D0 | Cách duyệt: phát sau khi đạt cổng, coordinator duyệt dần (C); hay bắt buộc coordinator duyệt mới phát (B) | C. Code cho B chỉ khác ở điều kiện 4.7, đổi sau được |
| D1 | Thêm bước chấm từng phương án và bắt buộc đề có chỗ trống | Có (cả 100 câu đo thử đều đã có chỗ trống) |
| D2 | Nhà cung cấp AI cho GĐ2 | Gemini sau khi nạp tiền; dùng DeepSeek thì phải đo lại từ đầu |
| D3 | Công tắc mặc định | Tắt; bật trên môi trường thật là một lần bạn đồng ý riêng |
| D4 | Loại cả câu gần trùng với kho tự học (kế hoạch gốc chỉ loại gần trùng placement) | Có |
| D5 | Chỉ soạn PreA1 đến B2 | Có (2026-12-08: code soạn cả C1, C2; cần chốt lại) |
| D6 | Ngưỡng 10 câu chưa gặp; việc tối đa 2 phút; nghỉ 10 phút khi AI lỗi | Có |
| D7 | Việc nền chạy trong máy chủ nhận yêu cầu, không có máy nào quét bảng | Có |
| D8 | Cổng AI không đạt sau hai vòng | Dừng, giữ tắt (hoặc chuyển sang D0 = B) |
| D9 | Sửa kèm lỗi HTTP 402 đang báo mã chung thay vì "hết số dư" | Có, commit riêng |
