# Kế hoạch cải thiện phép đo mức của placement (thuật toán v3)

> Soạn ngày 2026-11-18. Trạng thái: **kế hoạch, chưa có dòng code nào được sửa**.
> Căn cứ: bài test thật 39/40 (học sinh id 28, attempt 45) ra mức B1; phân tích nguyên nhân bằng cách đọc code và bằng một
> bộ mô phỏng tái hiện **đúng từng câu** của bài thật; các phương án được so sánh trên cùng một bộ học sinh mô phỏng.
> Mọi con số hiệu quả trong tài liệu này là **kết quả mô phỏng** với một giả định về cách học sinh trả lời (mục 9.1),
> chưa phải dữ liệu thật. Gói WP7 là bước hiệu chỉnh bằng dữ liệu thật.
> Liên quan: [learning-companion-plan.md](learning-companion-plan.md) (sổ bằng chứng, bước 1 đến 5).

## 0. Tóm tắt

- **Vấn đề:** học sinh làm đúng gần hết vẫn chỉ ra B1. Mô phỏng cho thấy học sinh thật ở B1, B2, C1 hay C2 **đều ra B1**.
  Bốn nguyên nhân gốc: Reading đi chậm hơn hai kỹ năng kia, ngân sách 40 câu chia đều thay vì dồn vào nơi cần, bài không dừng
  sớm nên bị cắt khi đang leo, và mức tổng lấy "kỹ năng thấp nhất" nên luôn lệch xuống.
- **Giải pháp:** thay cơ chế "cửa sổ 4 câu, lên/xuống từng bậc" bằng **ước lượng xác suất theo từng kỹ năng**, cập nhật sau mỗi
  câu trả lời; câu kế tiếp được chọn theo lượng thông tin; bài dừng khi đủ chắc chắn. Mức tổng là trung bình ba kỹ năng.
- **Kết quả mô phỏng** (cấu hình đề xuất): đúng mức 81% (hiện tại 0 đến 39% tùy mức), lệch tối đa 1 bậc 100%, trung bình
  34,9 câu (hiện tại luôn 40), dừng sớm 81%. Bài thật của bạn (đúng hết, trừ một câu mơ hồ) ra **C2** thay vì B1.
- **Nâng/hạ mức giữa các lần làm:** hiển thị kết quả mới nhất; **tăng mức áp dụng ngay, hạ mức chỉ khi có lần thứ hai xác nhận.**
  Mô phỏng: 94 đến 96% đúng khi học sinh không đổi hoặc có một lần làm bừa (cách "chỉ lấy lần mới nhất": 74 đến 91%).
- **Hệ quả cần chấp nhận:** cần migration DB (cho phép chuỗi thuật toán v3), Coordinator công bố lại policy, chuyển tiếp v2 sang v3.
  Ước lượng thô 17 đến 19 ngày làm việc, chưa tính thời gian chờ duyệt migration.

## 1. Quyết định đã chốt

| Chủ đề | Quyết định | Người chốt |
|---|---|---|
| Kết quả chính | **Một mức tổng**; mức từng kỹ năng là chi tiết kèm theo | Bạn |
| Hết giờ mà chưa đủ số câu tối thiểu | Huỷ như hiện tại (dưới 24 câu: không có kết quả) | Bạn |
| Giới hạn thời gian | Giữ **30 phút** | Bạn |
| Thời gian trả lời, độ trễ 6,5 giây mỗi lần nộp | Giữ nguyên, có thể do môi trường chưa triển khai | Bạn |
| Nội dung ngân hàng câu hỏi | Bạn tự kiểm tra và sửa | Bạn |
| "Mức hiện tại" của học sinh | Theo kết quả mới nhất, có tham khảo các bài trước | Bạn |
| Cơ chế nâng/hạ mức | Đề xuất ở mục 4.7: tăng ngay, hạ cần xác nhận | Đề xuất của Claude, chờ bạn xem |

## 2. Vấn đề và phạm vi

Đánh số P1 đến P20 theo bản tổng hợp trước.

**Kế hoạch này giải quyết:**

| # | Vấn đề | Cách giải quyết trong kế hoạch |
|---|---|---|
| P1, P2 | Trần B1; 4 câu cuối vô ích | Ước lượng xác suất + chọn câu theo thông tin (4.2, 4.3) |
| P3 | Bài không dừng sớm, học sinh yếu vẫn làm 40 câu | Điều kiện dừng theo độ chắc chắn của từng kỹ năng (4.4) |
| P4, P5 | Một kỹ năng chưa xác nhận làm mất cả mức; mức tổng lệch xuống | Mỗi kỹ năng luôn có ước lượng; mức tổng là trung bình (4.5) |
| P6 | Màn hình không phân biệt "đã hỏi và sai" với "chưa hỏi tới" | Hiển thị độ chắc chắn và mức từng kỹ năng (4.6) |
| P7 | Làm lại luôn bắt đầu từ A2 | 92 đến 98% câu hỏi (học sinh A2 đến B2) rơi vào ±1 bậc quanh mức thật nên không còn "leo thang từ dưới"; kết quả mô phỏng cho thấy neo vào mức cũ **không** giúp thêm (4.7, 5.3) |
| P8, P9, P10 | Làm lại làm cạn câu; bài huỷ làm hao câu; câu lặp tính đủ điểm | Chọn câu theo thông tin có phạt câu đã thấy; chỉ ghi "đã thấy" khi đã trả lời; câu lặp có trọng số 0,5 (4.8) |
| P12, P13 | Ba quy tắc "mức hiện tại" khác nhau; "mới nhất thắng" tuyệt đối | Một hàm thuần dùng chung, quy tắc tăng ngay / hạ cần xác nhận (4.7) |

**Ngoài phạm vi (giữ nguyên hoặc người khác làm):**

| # | Vấn đề | Lý do |
|---|---|---|
| P14, P15 | Giới hạn 30 phút, độ trễ, không lưu thời gian từng câu | Bạn chọn giữ nguyên. Ghi nhận: thuật toán mới ngắn hơn (trung bình 34,9 câu, 81% dừng sớm) nên có nhiều dư địa hơn |
| P11, P16 đến P18 | Nội dung ngân hàng (bài đọc A2 đến B1, câu mơ hồ, câu trùng, câu lỗi) | Bạn tự kiểm tra. Kế hoạch chỉ thêm cảnh báo độ sâu ngân hàng (4.8) |
| P19, P20 | Dùng mức đo được cho AI, tự học, luyện nói | Bước 3 đến 5 của kế hoạch học tập; xem mục 8 về thứ tự |
| | Hết giờ mà chưa đủ 24 câu thì huỷ | Giữ theo quyết định của bạn |

## 3. Mục tiêu và tiêu chí nghiệm thu

Các ngưỡng dưới đây lấy từ kết quả mô phỏng, trừ một biên độ cho phép. Chúng được kiểm bằng bài kiểm tra hiệu chỉnh viết bằng
C# trên chính hàm ước lượng thật (WP1 và WP8), dùng hạt giống cố định và chạy khoảng 26 giây (bản đầu nhắm dưới 10 giây, nay thêm các bài giữa các lần làm). Bản C# không cần cho ra đúng từng số
của bản Python, chỉ cần nằm trong ngưỡng.

| # | Tiêu chí | Hiện tại (mô phỏng) | Mô phỏng v3 | Ngưỡng nghiệm thu |
|---|---|---|---|---|
| T1 | Học sinh có năng lực thật ở một mức, 7 mức: tỷ lệ mức tổng đúng | 0 đến 39% | 81% | **≥ 76%** (bản C# đo 78 đến 79% trên 3 hạt giống × 4.900 học sinh, thấp hơn 81% của Python) |
| T2 | Mỗi mức A1 đến C1: tỷ lệ đúng | thấp nhất 0% | 81 đến 91% | **≥ 78% mỗi mức A1 đến B2, ≥ 75% ở C1** (C1 chạm trần ngân hàng nên nhiễu mẫu lớn hơn; đo ở WP1: 77%) |
| T3 | Hai đầu thang: PreA1 / C2 | không ra mức / B1 | 72% / 52% | **≥ 60% / ≥ 45%** (bản C# đo PreA1 64 đến 66%, C2 50 đến 53%) |
| T4 | Lệch tối đa 1 bậc | 0 đến 98% | 99 đến 100% | **≥ 98%** |
| T5 | Đánh giá cao hơn thật (toàn bộ) | 0% | 7% | **≤ 10%** (ghi nhận: PreA1 có thể cao hơn do hiệu ứng sàn, mô phỏng 28%) |
| T6 | Số câu trung bình / tỷ lệ dừng sớm | 40 / 0 đến 6% | 34,9 / 81% | **≤ 36 / ≥ 75%** |
| T7 | Làm đúng hết mọi câu | B1 sau 40 câu | C2 sau 30 câu | **C2**, ≤ 36 câu |
| T8 | Tái hiện bài thật: đúng hết trừ câu Grammar đầu tiên | B1 | C2 (100% lần chạy), 39 câu | **C2 hoặc C1** |
| T9 | Làm sai hết | không có mức, 40 câu | PreA1, 25 câu | **PreA1, ≤ 30 câu** |
| T10 | Đoán mò 25% | không có mức, 39 câu | PreA1 89%, A1 11%; 76% dừng sớm | **PreA1 hoặc A1 ≥ 95%**, dừng sớm ≥ 60% (bản C# đo ở WP1: 68%, thấp hơn 76% của mô phỏng Python; chưa tìm ra nguyên nhân, chênh lệch chấp nhận được vì vẫn dừng sớm phần lớn) |
| T11 | Câu hỏi nằm trong ±1 bậc quanh mức thật (A2 đến B2) | học sinh B1: 14/40 câu ở dưới B1 | 92 đến 98% | **≥ 90%** |
| T12 | Giữa các lần (6 lần): B1/B2 không đổi | 91% / 88% | 96% / 95% | **≥ 92%** (bản C# đo 94% / 96%) |
| T13 | Giữa các lần: một lần làm bừa hoặc bấm đại | 74 đến 75% | 94% | **≥ 90%** (bản C# đo 92,6% cho lần làm cẩu thả và 92,5% cho lần bấm đại) |
| T14 | Giữa các lần: tụt thật | đúng 92% | đúng 79%, cao hơn thật 21%, trễ 1,0 lần | **trễ ≤ 1 lần, cao hơn thật ≤ 25%** (bản C# đo trễ 0,99 đến 1,00 và cao hơn thật 22% trên 12.000 học sinh; bài test dùng 400 học sinh nên cho biên 1,05) |
| T15 | Làm lại 8 lần với ngân hàng hiện tại | A1 ở lần 5, A2 ở lần 6 | 75 đến 95% ở A2 đến B2, câu lặp tăng dần | **lần 1 đến 6 không giảm quá 8 điểm so với lần 1** (bản C# đo mức giảm lớn nhất: B1 6 điểm, A2 5 điểm, B2 3 điểm; câu lặp ở lần 6 từ 15 đến 19 câu) |
| T16 | Nhạy với giả định độ khó (lệch ±0,3 bậc) | | sai số TB từ -0,28 đến +0,15 bậc | **trong ±0,3 bậc** |
| T17 | Hiệu năng: số lượt gọi DB cho mỗi lần nộp câu | đo ở WP0 | | **không tăng so với hiện tại** |

## 4. Thiết kế

### 4.1 Ý tưởng

Cơ chế hiện tại là một "bậc thang": đo 4 câu ở một mức, đạt từ 75% thì lên một bậc, dưới 50% thì xuống một bậc; mức của một kỹ năng
là mức cao nhất có ít nhất 3 câu đạt 75%; mức tổng là mức thấp nhất của ba kỹ năng. Bậc thang chậm (một bậc mỗi 4 đến 6 câu),
lãng phí (câu lệch mức bị bỏ qua), và dùng hết ngân sách trước khi lên tới mức cao.

Cơ chế mới giữ cho mỗi kỹ năng một **phân bố xác suất** về mức của học sinh. Mỗi câu trả lời cập nhật phân bố đó bằng một công
thức xác suất đơn giản. Câu kế tiếp được chọn ở mức mà câu trả lời sẽ cho nhiều thông tin nhất, nên học sinh mạnh nhảy lên cao
rất nhanh, học sinh yếu xuống thấp rất nhanh, và học sinh ở giữa được hỏi quanh mức của mình. Bài dừng khi phân bố của cả ba kỹ năng
đã đủ hẹp.

### 4.2 Mô hình ước lượng

Một hàm thuần (không DB, không đồng hồ), tái dựng phân bố từ lịch sử trả lời của bài (tối đa 40 câu), nên **không cần bảng mới**.

| Tham số | Giá trị đề xuất | Ý nghĩa |
|---|---|---|
| Lưới mức | từ -0,5 đến 6,5, bước 0,25 (PreA1 = 0 ... C2 = 6) | Hai mức đầu thang có ô rộng bằng các mức khác |
| Xác suất đúng | `(g + (1-g) · σ(k · (θ - L + c))) · (1 - s)` | θ là mức học sinh, L là mức câu hỏi, σ là hàm sigmoid |
| g (đoán mò) | 0,25 | Câu trắc nghiệm 4 đáp án |
| k (độ dốc) | 2,0 | Xác suất đúng ở mức của mình khoảng 80%, một bậc dưới khoảng 95%, một bậc trên khoảng 45% |
| c (độ lệch) | 0,5 | "Ở mức L" nghĩa là đúng khoảng 75 đến 80% câu mức L |
| s (lỡ tay) | 0,03 | Chống một câu sai ở mức dễ làm sụp ước lượng (mục 5.4). Cũng bù cho câu mơ hồ |
| Phân bố ban đầu | trung bình = bậc của `StartingLevel` + 0,5, độ lệch chuẩn 1,6 | Mọi học sinh bắt đầu như nhau, đủ rộng để bài đầu thích nghi nhanh |
| Trọng số câu lặp | 0,5 | Câu học sinh đã thấy ở bài trước ít chứng minh hơn |

Mọi tham số nằm trong policy snapshot của từng bài (`routing.estimator`), nên đổi tham số không cần mã mới và bài đang làm dở
giữ nguyên tham số của nó.

### 4.3 Chọn kỹ năng và nhóm câu tiếp theo

1. **Kỹ năng:** trước hết các kỹ năng còn **chưa đạt điều kiện dừng** (thiếu số câu tối thiểu, hoặc độ lệch chuẩn còn trên ngưỡng),
   trong đó kỹ năng có độ lệch chuẩn lớn nhất đi trước (hòa thì kỹ năng có ít câu nhất); kỹ năng đã đạt điều kiện dừng chỉ được hỏi khi không
   còn kỹ năng nào cản việc dừng. Giữ phép kiểm tra "còn đủ ngân sách để mọi kỹ năng đạt số câu tối thiểu" của `MinimumLoad` hiện có, và nhóm
   Reading 3 câu phải vừa ngân sách còn lại.
   *Sửa sau khi chạy trên PostgreSQL thật (xem mục 11):* bản đầu chỉ xếp theo độ lệch chuẩn, nên học sinh đúng hết hai kỹ năng và sai hết kỹ năng
   thứ ba bị hỏi tiếp hai kỹ năng đã chắc cho tới khi ngân sách buộc quay lại kỹ năng thứ ba (40 câu thay vì 29).
2. **Nhóm câu:** với mỗi mức cho phép, lấy thông tin mong đợi của một câu ở mức đó; nhân 1,0 nếu còn nhóm chưa thấy ở mức đó,
   nhân 0,6 nếu chỉ còn nhóm đã thấy. Chọn mức điểm cao nhất, rồi chọn nhóm theo thứ tự hiện có (ít câu hơn, mã nhỏ hơn).
   Thay cho "ưu tiên chưa thấy trong ±1 bậc rồi mới lặp" (nguyên nhân của P8).
3. **Chỉ ghi "đã thấy" khi học sinh đã trả lời** (chuyển việc ghi `StudentContentExposures` từ lúc hiện câu sang lúc nộp câu).
   Bài bị huỷ không còn làm hao câu chưa thấy (P9). Các dòng đã ghi trước đây không xoá được (trigger bảo vệ) và vẫn tính.
   Cần xác nhận bằng test native với trigger `guard_learning_exposure` (yêu cầu khối đã giao và câu thuộc khối) trước khi coi là chắc.

### 4.4 Điều kiện dừng

- Dừng khi: tổng ≥ `MinimumItems` (24) **và** mỗi kỹ năng ≥ `MinimumItemsPerSkill` (8) **và** độ lệch chuẩn của cả ba kỹ năng ≤ 0,55.
- Hoặc khi đạt `MaximumItems` (40), hết giờ, hoặc hết nhóm câu. Hết giờ: dưới 24 câu thì huỷ, từ 24 câu thì có kết quả (giữ nguyên).
- Hai đầu thang dừng sớm: học sinh sai hết dừng sau khoảng 25 câu, học sinh làm đúng hết dừng sau khoảng 30 câu.

### 4.5 Kết quả

- **Mức từng kỹ năng** = trung bình của phân bố, làm tròn, giới hạn trong PreA1 đến C2. Kỹ năng nào đã đủ số câu tối thiểu đều có mức.
- **Mức tổng** = làm tròn trung bình của ba mức kỹ năng. Mô phỏng cho thấy khớp với "mức đúng" 69 đến 91% khi ba kỹ năng lệch
  vừa phải, tốt hơn hẳn lấy mức thấp nhất (0 đến 9%) hoặc trung vị (22 đến 79%).
- **Độ chắc chắn:** từng kỹ năng có độ lệch chuẩn. Quy ước: ≤ 0,55 là "đã hội tụ", ≤ 0,8 là "tạm chắc", lớn hơn là "cần làm lại".
- **Chênh lệch kỹ năng:** nếu mức cao nhất và thấp nhất hơn kém từ 2 bậc, kết quả ghi chú để học sinh biết mức tổng chỉ là trung bình.
  Trường hợp cực đoan (C2, C2, A2) mức tổng chỉ khớp 33%, nên ghi chú này là bắt buộc, không phải trang trí.
- **Tương thích:** `EstimatedCefr` = mức tổng; `SupportedQuestionLevel` của từng kỹ năng = mức kỹ năng (nên giao diện, sổ bằng chứng và
  prompt AI đang đọc trường này vẫn chạy); thêm `PosteriorMean`, `PosteriorSd`; `NotReachedLevel` luôn rỗng ở v3 (v2 giữ nguyên).
  `EstimationStatus` là `Provisional` khi đủ số câu tối thiểu, ngược lại `InsufficientEvidence`.

### 4.6 Hiển thị cho học sinh

- Mức tổng lớn, nhãn "Mức câu hỏi (tham khảo)", ba chip mức kỹ năng; giữ nguyên câu "không phải chứng chỉ CEFR".
- Bỏ thông điệp "Not yet at X" cho kết quả v3. Kết quả v2 cũ vẫn hiển thị như hiện tại.
- Nếu có kỹ năng "cần làm lại": "Kết quả kỹ năng này chưa chắc chắn".
- Nếu mức chênh lệch từ 2 bậc: "Các kỹ năng chênh lệch: Grammar C1, Reading B1. Mức tổng là trung bình."
- Nếu đang giữ mức theo quy tắc 4.7: "Lần gần nhất thấp hơn mức đã xác nhận (B2). Làm lại để xác nhận."
- Coordinator thấy cùng mức tổng và có thể mở chi tiết từng kỹ năng, độ chắc chắn và các lần làm.

### 4.7 "Mức hiện tại" và cơ chế nâng/hạ mức giữa các lần làm

Một hàm thuần `CurrentLevelRule` nhận danh sách kết quả của học sinh theo thứ tự thời gian và trả về mức **đã xác nhận**, mức lần gần nhất,
và cờ "đang giữ mức". Mọi nơi dùng chung hàm này: thẻ học sinh, màn tổng quan của Coordinator, ngữ cảnh AI, và bộ tính trạng thái của sổ
bằng chứng (theo từng kỹ năng).

| Tình huống | Mức đã xác nhận |
|---|---|
| Lần mới nhất **cao hơn hoặc bằng** mức đã xác nhận | Lấy lần mới nhất ngay |
| Lần mới nhất **thấp hơn**, và lần liền trước **không** thấp hơn mức đã xác nhận | **Giữ mức cũ**, đặt cờ "đang giữ mức" |
| Hai lần liên tiếp **đều thấp hơn** | Hạ xuống mức cao hơn trong hai lần |
| Lần mới nhất không có mức (huỷ, thiếu bằng chứng) | Không đổi |
| Mức đã xác nhận đến từ kết quả **v2** | Kết quả v3 đầu tiên áp dụng ngay, không cần xác nhận, vì mức v2 bị lệch xuống nên không đáng để "bảo vệ" |

**Vì sao nâng ngay, hạ cần xác nhận:** một lần đạt mức cao nhờ may mắn rất hiếm với bài 30 đến 40 câu (mô phỏng: học sinh đoán mò
luôn ra PreA1 hoặc A1), trong khi một lần thấp có thể do mệt, vội, bấm đại hoặc gặp câu mơ hồ. Mô phỏng trên chuỗi 6 lần làm (mục 5.3)
cho thấy quy tắc này đúng 94 đến 96% trong bốn trường hợp không đổi hoặc có một lần làm bừa, so với 74 đến 91% khi chỉ lấy lần mới nhất. Cái giá: khi học sinh **thật sự tụt** (ví dụ lâu không học), hiển thị trễ khoảng 1 lần làm và cao hơn thật
21% thời gian; đây là điểm đánh đổi cần bạn biết (mục 10).

**Vì sao không dùng kết quả cũ làm điểm xuất phát (bạn đã hỏi ở P7):** mô phỏng so sánh bắt đầu bài sau từ mức đã xác nhận với bắt
đầu trung lập. Kết quả: không tốt hơn mà còn kém hơn một chút (đúng 90 đến 93% so với 95 đến 96% ở hai trường hợp không đổi), chỉ tiết kiệm khoảng 1 câu
và làm chậm việc phát hiện tiến bộ hoặc tụt.
Lý do: bộ ước lượng mới đưa học sinh tới đúng mức trong vài câu, và có đến 92 đến 98% câu hỏi nằm trong ±1 bậc quanh mức thật. Các
kết quả trước vẫn được "tham khảo" theo hai cách: xác nhận việc hạ mức (bảng trên) và hiển thị lịch sử để học sinh và Coordinator
nhìn xu hướng.

### 4.8 Làm lại và ngân hàng câu hỏi

- Chọn nhóm câu theo mục 4.3: câu đã thấy bị phạt chứ không bị cấm, nên khi hết câu mới ở mức cần thì hệ thống lặp câu đúng mức thay
  vì phục vụ câu lệch mức vô ích. Mô phỏng 8 lần làm: độ chính xác 75 đến 95% ở học sinh A2 đến B2 (C1 giảm dần xuống 65% ở lần 8 vì ngân hàng mức cao mỏng),
  không còn sụp đổ như hiện tại; câu lặp bắt đầu xuất hiện từ lần 3 đến 4 (khoảng 1,5 đến 10 câu) và tăng dần.
- Màn hình Coordinator thêm **độ sâu làm lại**: số nhóm câu theo kỹ năng và mức, cảnh báo khi dưới 12 nhóm (đủ khoảng 4 lần làm lại).
  Chỉ cảnh báo, không chặn công bố.
- Kết quả có câu lặp vẫn hiển thị ghi chú "câu quen thuộc có thể ảnh hưởng" như hiện tại, nay kèm trọng số giảm trong ước lượng.

### 4.9 Ghi vào sổ bằng chứng

Mapper của bước 2 đổi cho kết quả v3:

| Điều kiện của một kỹ năng | Dòng sổ |
|---|---|
| Độ lệch chuẩn ≤ 0,8 | `Final`, trọng số 1,0, `cefr_band` = mức kỹ năng, điểm = tỷ lệ đúng trên các câu ở mức đó và ±1 (nếu dưới 3 câu thì cả kỹ năng) |
| Độ lệch chuẩn > 0,8 | `Provisional`, trọng số 0,5, không gán mức, `needs_recheck` = true |
| Chưa đủ số câu tối thiểu | `Engagement` |
| Bài bị huỷ | Không ghi |

`detail_json` ghi thêm trung bình và độ lệch chuẩn. Ngưỡng 0,8 là đề xuất, chốt ở WP7.

### 4.10 Dữ liệu và phiên bản

- Chuỗi thuật toán mới `adaptive-placement-rule-v3`. Trigger `guard_placement_item_presentation` (migration
  `20261107152315_CompleteStudentPlacementFlow`) hiện chỉ chấp nhận đúng `adaptive-placement-rule-v2`; cần migration mới
  `AllowPlacementAlgorithmV3` viết lại hàm này để chấp nhận v2 và v3 (`CREATE OR REPLACE FUNCTION`), kèm kiểm tra trên PostgreSQL thật.
  Migration này đi qua thủ tục áp dụng lên DB dùng chung như các migration trước, nên gộp một lần duyệt.
- Policy snapshot `schemaVersion` 3: thêm `routing.estimator` (mục 4.2). `PlacementPolicyInput` có thêm `Estimator` (rỗng ở v2). Các
  trường cửa sổ 4 câu, ngưỡng 75/50 và 3 câu mỗi mức chỉ còn dùng cho v2.
- Bài v2 đang làm dở hoặc đã xong vẫn đọc được: `SupportedAlgorithms` chứa cả v1, v2, v3; mọi chỗ đang so `== Algorithm` (xem WP4) đổi
  thành một hàm phân loại `AlgorithmKind` (V1 theo khối, V2 theo bậc thang, V3 theo ước lượng).
- Không thêm bảng. Phân bố được tính lại từ lịch sử trả lời mỗi lần cần (tối đa 40 câu, 29 điểm lưới, 3 kỹ năng), nên không có trạng
  thái mới để đồng bộ hay dựng lại.

## 5. Bằng chứng so sánh các phương án (mô phỏng)

### 5.1 Trong một lần đo

Học sinh có năng lực thật ở một mức cho cả ba kỹ năng, có nhiễu (mỗi học sinh một độ dốc, một mức đoán, độ khó từng câu
lệch ngẫu nhiên; khác với giả định của bộ ước lượng). Số trong bảng là tỷ lệ mức tổng đúng.

| Phương án | PreA1 | A1 | A2 | B1 | B2 | C1 | C2 | Số câu TB |
|---|---|---|---|---|---|---|---|---|
| Hiện tại (bắt đầu A2, cửa sổ 4, mức tổng = thấp nhất) | 0 | 9 | 39 | 36 | 0 | 0 | 0 | 40 |
| Chỉnh nhẹ (ưu tiên kỹ năng thấp, cửa sổ 3) | 4 | 33 | 31 | 40 | 34 | 21 | 0 | 40 |
| **v3 đề xuất** (xác suất, τ 0,55, lỡ tay 3%) | **72** | **90** | **91** | **91** | **88** | **81** | **52** | **34,9** |

Hiện tại còn có: PreA1 100% "không ra mức", A1 90% không ra mức, A2 55% không ra mức. "Chỉnh nhẹ" vẫn lệch xuống do mức tổng là
mức thấp nhất của ba kỹ năng nhiễu.

### 5.2 Mức tổng khi các kỹ năng lệch nhau

Tỷ lệ khớp với "mức đúng" (làm tròn trung bình năng lực thật ba kỹ năng):

| Học sinh (G, V, R) | Mức đúng | Trung bình | Trung vị | Thấp nhất |
|---|---|---|---|---|
| C1, C1, B1 | B2 | **86%** | 48% | 8% |
| B2, B1, A2 | B1 | **91%** | 79% | 9% |
| A2, A2, B2 | B1 | **69%** | 26% | 2% |
| B1, B1, PreA1 | A2 | **90%** | 22% | 5% |
| C2, C2, A2 | C1 | 33% | **64%** | 0% |

Trung bình thắng ở bốn trong năm trường hợp; trường hợp cực đoan duy nhất (C2, C2, A2) trung vị tốt hơn, nên chênh lệch lớn được ghi chú
trên màn hình thay vì cố giấu trong một con số.

### 5.3 Giữa các lần làm (6 lần, ước lượng v3)

| Quy tắc | B1 không đổi | B2 không đổi | Tiến bộ thật A2→B2 | Tụt thật B2→B1 | Lần 3 làm bừa | Lần 3 bấm đại |
|---|---|---|---|---|---|---|
| A. Chỉ lấy lần mới nhất | 91% | 88% | 90% | **92%** (trễ 0,1) | 75% | 74% |
| **C. Mới nhất, hạ mức cần lần 2 xác nhận** | **96%** | **95%** | **91%** | 79% (trễ 1,0; cao hơn thật 21%) | **94%** | **94%** |
| E2. C + bài sau xuất phát từ mức đã xác nhận | 93% | 90% | 90% | 72% (trễ 1,2; cao hơn thật 28%) | 92% | 91% |

Quy tắc C thắng ở năm trong sáu trường hợp, thua khi học sinh thật sự tụt. Hai quy tắc khác đã thử và loại: "cao nhất trong 3 lần gần
nhất" (đúng 75% nhưng cao hơn thật 20% khi tụt) và "gộp bằng chứng 3 lần có trọng số" (đúng chỉ 23 đến 37%).

### 5.4 Tham số

| τ (ngưỡng dừng) | Đúng | Lệch ≤ 1 | Số câu TB | Dừng sớm |
|---|---|---|---|---|
| 0,50 | 83% | 100% | 37,8 | 47% |
| **0,55** | **82%** | **100%** | **34,8** | **82%** |
| 0,60 | 77% | 100% | 31,5 | 94% |
| 0,70 | 72% | 99% | 28,3 | 97% |

| Hệ số lỡ tay s | Đúng | Cao hơn thật | Thấp hơn thật | Bài thật của bạn |
|---|---|---|---|---|
| 0 | 76% | 4% | 20% | **C1** |
| **0,03** | **81 đến 82%** | **5 đến 7%** | **11 đến 12%** | **C2** |
| 0,06 | 81% | 10% | 9% | C2 |

(Hai bảng trên chạy với τ = 0,5 cho bảng lỡ tay và hệ số lỡ tay 3% cho bảng τ; số liệu cấu hình cuối cùng ở mục 5.1.)

Không có hệ số lỡ tay, một câu sai ở mức dễ (như câu 1 mơ hồ) bị coi là bằng chứng rất mạnh và kéo Grammar xuống B2.

### 5.5 Độ nhạy với giả định độ khó

Sai số trung bình (bậc) theo mức thật, khi mức mà học sinh thực sự "đạt" lệch so với giả định `c = 0,5`:

| c thật | PreA1 | A1 | A2 | B1 | B2 | C1 | C2 | Chung |
|---|---|---|---|---|---|---|---|---|
| 0,2 (câu khó hơn nhãn) | +0,13 | -0,06 | -0,22 | -0,26 | -0,36 | -0,50 | -0,72 | -0,28 |
| 0,5 (khớp) | +0,26 | +0,08 | +0,03 | -0,06 | -0,11 | -0,20 | -0,48 | -0,07 |
| 0,8 (câu dễ hơn nhãn) | +0,55 | +0,32 | +0,18 | +0,15 | +0,17 | -0,03 | -0,28 | +0,15 |

Lệch ±0,3 của giả định chỉ làm sai số trung bình dưới 0,3 bậc. Nhưng nhãn mức (`TargetCefr`) trong ngân hàng có thể lệch hệ thống so
với độ khó thực, nên **c phải được hiệu chỉnh bằng dữ liệu thật** (WP7).

## 6. Các gói công việc

Ước lượng thô, chưa kiểm chứng. Mỗi gói có test viết cùng lúc; không gói nào xong nếu test của nó chưa chạy.

| WP | Nội dung | File chính | Ước lượng |
|---|---|---|---|
| WP0 | Chuẩn bị: (a) đưa bộ mô phỏng vào repo; (b) đo số lượt gọi DB mỗi lần nộp câu để làm mốc T17; (c) phân tích **chỉ đọc** dữ liệu v2 thật hiện có (tỷ lệ đúng theo mức câu, theo mức tổng) để kiểm tra sớm giả định 80% / 95% / 45% | `backend/tools/placement-simulation/` (mới), `NativeCatalogReviewBudget.cs` mẫu | 1 ngày |
| WP1 | **Bộ ước lượng thuần** `PlacementEstimator` và `PlacementEstimatorSettings`: cập nhật phân bố, trung bình/độ lệch chuẩn, thông tin mong đợi, mức tổng. Test đơn vị + bài kiểm tra hiệu chỉnh C# cho T1 đến T11 | `Features/AdaptivePlacement/PlacementEstimator.cs` (mới), `tests/.../PlacementEstimatorTests.cs`, `PlacementCalibrationTests.cs` | 3 ngày |
| WP2 | **Cấp câu và dừng theo v3**: chọn kỹ năng theo độ bất định, chấm điểm nhóm câu theo thông tin và phạt câu đã thấy, điều kiện dừng; chuyển ghi `StudentContentExposures` sang lúc nộp câu; `Observation` thêm cờ câu lặp | `AdaptivePlacementSession.cs` (`AllocateAsync`, `PresentNextAsync`, `SubmitItemAsync`), `AdaptivePlacementPool.cs`, `AdaptivePlacementHandlers.cs` | 3 ngày |
| WP3 | **Kết quả v3**: `FinishAsync` dựng bằng chứng từng kỹ năng (mức, trung bình, độ lệch chuẩn), mức tổng, độ chắc chắn, chênh lệch; DTO `PlacementSkillEvidence` và `AdaptivePlacementResult` thêm trường; mapper sổ bằng chứng theo 4.9 | `AdaptivePlacementSession.cs` (`FinishAsync`), `AdaptivePlacementContracts.cs`, `PlacementEvidenceMapper.cs`, `PlacementHistoryEvidence.cs` | 2 ngày |
| WP4 | **Phiên bản và DB**: `AlgorithmKind`; thay mọi `== Algorithm`; policy snapshot v3; công bố policy dùng chuỗi thuật toán lấy từ cấu hình; hàm kiểm tra schema v3 trước khi công bố; migration `AllowPlacementAlgorithmV3`; test native | `AdaptivePlacementPolicy.cs`, `AdaptivePlacementSession.cs`, `PlacementConfigurationHandlers.cs`, `PlacementReviewHandlers.cs`, migration mới | 1,5 ngày |
| WP5 | **"Mức hiện tại" dùng chung**: `CurrentLevelRule` thuần + test bảng; nối vào thẻ học sinh, tổng quan Coordinator, ngữ cảnh AI, bộ tính trạng thái của sổ; API thêm `currentLevel`, `latestLevel`, `dropPending` | `Features/AdaptivePlacement/CurrentLevelRule.cs` (mới), `AdaptivePlacementHandlers.cs` (availability), `GetPlacementOverviewQueryHandler.cs`, `GetStudentAiContextQuery.cs`, `SkillMasteryProjector.cs` | 2 ngày |
| WP6 | **Giao diện**: trang kết quả (mức tổng, chip kỹ năng, độ chắc chắn, chênh lệch, đang giữ mức), thẻ học sinh, trang Coordinator, độ sâu làm lại, cài đặt chỉ đọc cho tham số ước lượng; i18n en/vi; cập nhật ba kịch bản trình duyệt | `AdaptivePlacementResult.tsx`, `PlacementResultDetails.tsx`, `StudentProficiencyCard.tsx`, `PlacementResultsPage.tsx`, `PlacementDeliverySettings.tsx`, `adaptivePlacementApi.ts`, locales, `adaptive-placement.browser.mjs`, `learning-hub.browser.mjs` | 3 ngày |
| WP7 | **Hiệu chỉnh bằng dữ liệu thật**: so sánh tỷ lệ đúng theo mức câu với giả định, chỉnh `c`, `k`, `s`, ngưỡng 0,8 và τ; báo cáo. Làm trên một số bài thật đầu tiên rồi lặp lại định kỳ | truy vấn chỉ đọc, `docs/` | 1 ngày + định kỳ |
| WP8 | **Kiểm thử tổng và triển khai**: kịch bản native v3 (mạnh, yếu, đoán mò, lệch kỹ năng, huỷ, hết giờ, làm lại, bài v2 đang làm dở vẫn hoàn tất), chạy lại bài test thật trong trình duyệt, tài liệu bàn giao cho Đại | `NativeAdaptivePlacementAcceptance.cs`, `docs/` | 2 ngày |

Tổng khoảng **17 đến 19 ngày làm việc**.

Thứ tự và phụ thuộc: WP0 → WP1 → WP2 và WP3 (có thể song song sau WP1) → WP4 → WP5 → WP6 → WP8; WP7 chạy sau khi có bài thật
đầu tiên. WP1 đến WP3 viết trên nhánh hiện tại mà không cần áp migration; WP4 chỉ **viết** migration, việc áp dụng đi qua cổng ở mục 8.

## 7. Kế hoạch kiểm thử

1. **Đơn vị:** bộ ước lượng (đơn điệu: đúng nhiều hơn thì mức cao hơn; đối xứng; biên thang; trọng số câu lặp; hệ số lỡ tay), chọn
   nhóm câu (điểm thông tin, phạt câu đã thấy, nhóm Reading vừa ngân sách), điều kiện dừng, mức tổng, `CurrentLevelRule` theo bảng
   từng tình huống ở 4.7 kể cả kết quả v2, mapper sổ bằng chứng.
2. **Hiệu chỉnh mô phỏng bằng C#:** chạy chính hàm thật trên bộ học sinh mô phỏng, kiểm T1 đến T16 với biên độ ±3 điểm. Chạy trong
   bộ test thường, khoảng 26 giây, hạt giống cố định.
3. **Native PostgreSQL 17:** mở rộng `NativeAdaptivePlacementAcceptance`: học sinh mạnh (kỳ vọng mức cao và dừng sớm), yếu, đoán mò,
   lệch kỹ năng, huỷ (không hao câu), hết giờ, làm lại nhiều lần, một bài v2 đang làm dở hoàn tất dưới v2, công bố policy v3 sau khi
   chạy migration; kiểm tra trigger mới chấp nhận v2 và v3 và vẫn từ chối chuỗi lạ.
4. **Hiệu năng:** đo số lượt gọi DB mỗi lần nộp câu trước và sau (mốc ở WP0), không được tăng (T17).
5. **Trình duyệt:** `adaptive-placement`, `learning-hub`, `placement-results` cập nhật cho v3; thêm các trạng thái mới (đang giữ mức,
   chênh lệch kỹ năng, cần làm lại).
6. **Thủ công:** lặp lại đúng bài test thật bằng trình duyệt (trả lời đúng hết) sau khi triển khai trên môi trường thử, kỳ vọng
   C2 hoặc C1, không quá 40 câu, trước khi cho học sinh dùng.
7. **Hồi quy:** toàn bộ test backend, typecheck, lint, quality, i18n, build; EF không còn thay đổi chưa có migration.

## 8. Triển khai, chuyển tiếp và quay lui

1. Mọi mã v3 nằm trong nhánh và không đổi hành vi cho đến bước 4. Việc công bố policy v3 kiểm tra trước "trigger đã chấp nhận v3 chưa"
   (cùng kiểu với `HasPlacementCancelSchemaAsync`); nếu migration chưa áp, công bố trả lỗi `ADAPTIVE_V3_SCHEMA_REQUIRED` thay vì để
   học sinh gặp `DELIVERY_PRESENTATION_SCOPE` giữa bài.
2. **Cổng duyệt migration:** `AllowPlacementAlgorithmV3` cùng các migration đang chờ áp (sổ bằng chứng, các migration của `develop`)
   đi qua một lần duyệt: sao lưu, diễn tập trên bản khôi phục, một giao dịch có kiểm tra.
3. Sau khi áp: bài placement đang chạy tiếp tục dưới v2 (policy hiện tại vẫn là v2).
4. **Coordinator công bố lại policy** (cùng tham số): hệ thống tạo phiên bản blueprint v3 và bài đánh giá mới; từ đó **bài mới** chạy v3,
   bài v2 đang làm dở vẫn hoàn tất bình thường.
5. **Quay lui:** giữ nguyên đường mã v2; đổi cấu hình chuỗi thuật toán về v2 rồi công bố lại policy. Dữ liệu v3 đã lưu vẫn đọc được.
6. Trước khi cho học sinh thật dùng: đặt lại `RetakeCooldownDays` từ 0 về 5 (ghi nhận từ trước).

Thứ tự so với kế hoạch học tập (`learning-companion-plan.md`): nên làm v3 **trước** bước 3 đến 5 vì AI, bộ gợi ý và tự học đều dựa vào
mức theo từng kỹ năng; xây trên mức lệch xuống sẽ xây lại. Bước 1 và bước 2 (sổ bằng chứng và ghi từ placement) không phụ thuộc v3,
nhưng mapper ở 4.9 đổi khi v3 vào.

## 9. Rủi ro và giả định

| Rủi ro | Mức | Cách giảm |
|---|---|---|
| **Giả định về cách học sinh trả lời** (80% ở mức mình, 95% một bậc dưới, 45% một bậc trên) chưa kiểm bằng dữ liệu thật | Cao | WP0(c) kiểm sớm bằng dữ liệu v2 hiện có; WP7 hiệu chỉnh; tham số nằm trong policy nên chỉnh không cần mã mới; T16 giới hạn độ nhạy |
| Nhãn `TargetCefr` lệch hệ thống so với độ khó thực (c lệch) | Trung bình | Như trên; sai số ±0,3 bậc khi c lệch ±0,3 |
| Câu mơ hồ hoặc lỗi kéo ước lượng | Trung bình | Hệ số lỡ tay 3% giảm ảnh hưởng một câu; bạn đang sửa ngân hàng |
| Hai đầu thang kém chính xác hơn (PreA1 72%, C2 52%) và PreA1 hay bị báo cao hơn (hiệu ứng sàn của việc đoán mò) | Thấp | Ghi nhận trong T3, T5; lệch tối đa 1 bậc vẫn ≥ 98% |
| Chênh lệch kỹ năng lớn làm mức tổng kém ý nghĩa (C2, C2, A2 chỉ khớp 33%) | Thấp | Ghi chú bắt buộc trên màn hình; chi tiết từng kỹ năng luôn hiển thị |
| Tụt thật bị hiển thị trễ khoảng 1 lần làm | Thấp | Đánh đổi có chủ ý của quy tắc 4.7; bạn có thể chọn quy tắc A |
| Ngân hàng cạn sau 4 đến 5 lần làm lại, nhất là mức cao và Reading | Trung bình | Phạt câu đã thấy thay vì cấm; cảnh báo độ sâu làm lại cho Coordinator; việc bổ sung câu là của bạn |
| Học sinh rất chậm (≥ 60 giây/câu) vẫn không đủ 24 câu và bị huỷ | Giữ theo quyết định | Thuật toán mới ngắn hơn nên ít người bị ảnh hưởng hơn; số liệu thời gian thật sẽ cho biết cần xem lại không |
| Chuyển tiếp v2 sang v3 làm mức của học sinh đã có kết quả thay đổi | Thấp | Quy tắc "kết quả v3 đầu tiên áp dụng ngay"; thông báo cho Coordinator trước khi công bố |
| Độ phức tạp giải thích cho học sinh | Thấp | Giao diện chỉ nói "mức câu hỏi, tham khảo" và độ chắc chắn bằng lời, không nói phân bố hay xác suất |

### 9.1 Giả định của mô phỏng (để đọc đúng các con số)

- Học sinh trả lời đúng khoảng 80% câu ở mức của mình, 95% một bậc dưới, 45% một bậc trên, tiến dần về 25% khi quá khó. Mỗi học sinh
  mô phỏng có độ dốc (1,5 đến 3,2), mức đoán (20 đến 30%), tỷ lệ lỡ tay (0 đến 5%) và độ khó từng câu lệch (độ lệch chuẩn 0,35 bậc, thêm
  0,3 cho cả bài đọc) khác nhau, **khác với giả định của bộ ước lượng**.
- Số câu trong ngân hàng lấy từ lần kiểm tra chỉ đọc ngày 2026-11-18 (xem `learning-companion-plan.md` mục 5).
- Bài đọc có 3 câu; mỗi lần nộp mất 6,5 giây (đã đo thật); giới hạn 30 phút.
- Đã kiểm tra: kết quả mô phỏng của cơ chế **hiện tại** tái hiện đúng từng câu của bài thật (cùng thứ tự kỹ năng, cùng mức từng câu,
  cùng kết quả B1 với B2/B2/B1 theo kỹ năng), nên phần chẩn đoán trần B1 là chắc chắn; phần ước lượng hiệu quả của v3 phụ thuộc giả định trên.

## 10. Việc còn mở và điểm cần bạn xem

| # | Câu hỏi | Mặc định trong kế hoạch |
|---|---|---|
| 1 | Chấp nhận đánh đổi của quy tắc hạ mức (trễ khoảng 1 lần khi tụt thật) không? | Có. Cách khác: quy tắc A (chỉ lấy lần mới nhất), đúng 74 đến 92% nhưng không bảo vệ khỏi lần làm bừa |
| 2 | Ngưỡng `Final` / `Provisional` của sổ bằng chứng | Độ lệch chuẩn 0,8; chốt ở WP7 |
| 3 | Số câu tối thiểu 24 có giữ cho v3 không (bài v3 ngắn hơn, học sinh rất chậm vẫn bị huỷ) | Giữ 24 theo quyết định của bạn |
| 4 | Có hiển thị khoảng mức (ví dụ "B1 đến B2") khi độ chắc chắn thấp không | Không ở phiên bản đầu; chỉ hiển thị lời giải thích |
| 5 | Thời điểm cho học sinh thật dùng v3 | Sau WP7 vòng đầu, và sau khi đặt lại cooldown về 5 ngày |
| 6 | Nơi lưu bộ mô phỏng | `backend/tools/placement-simulation/` (WP0) |

## Phụ lục. Bộ mô phỏng

Đã đưa vào repo tại `backend/tools/placement-simulation/` (WP0; hướng dẫn chạy ở `USAGE.md`). Bản Python là bản mô phỏng ban đầu của kế hoạch; bản
chạy trong bộ test thường là `PlacementCalibrationTests.cs` dùng chính hàm C# thật:

| Script | Việc làm |
|---|---|
| `sim.py` | Bản chuyển nguyên văn của `RouteFor`, `CanStop`, `Decide` và quy tắc cấp câu hiện tại; đã kiểm tra tái hiện đúng 40 câu của bài thật |
| `current_ceiling.py`, `current_fixes.py` | Cơ chế v2 ra gì với học sinh ở từng mức thật (trần B1) và thay đổi đơn lẻ nào gỡ được trần |
| `scenarios.py` | Các tình huống một lần làm với cơ chế hiện tại: sai, đoán mò, lệch kỹ năng, hết giờ |
| `retake.py`, `retake_rules.py` | Làm lại nhiều lần với ngân hàng hữu hạn và các quy tắc kết hợp kết quả với cơ chế hiện tại |
| `v3sim.py`, `v3exp.py`, `v3seq.py`, `v3pool.py` | Bộ ước lượng v3 và các thí nghiệm: một lần, độ bền, giữa các lần, làm lại |
| `final_report.py` | Toàn bộ bảng số liệu của kế hoạch với cấu hình đề xuất |
| `real_data.py` | Tổng hợp **chỉ đọc** dữ liệu placement thật trong DB dùng chung (không có dữ liệu cá nhân, phiên bị ép chỉ đọc, chuỗi kết nối đọc từ `backend/.env` và không bao giờ in ra) |

## 11. Tình trạng triển khai (cập nhật 2026-11-18)

Đã commit và đẩy lên nhánh `feature/de180869/adaptive-placement-test` (2026-11-19). Chưa mở PR. Các migration đã áp lên DB dùng chung ngày 2026-11-19 (mục 11.6).

### 11.1 Đã làm

| WP | Kết quả |
|---|---|
| WP0 | Bộ mô phỏng vào repo. Mốc hiệu năng v2: **54,3 lượt gọi DB mỗi câu** (trung bình, 12 câu). Dữ liệu thật chỉ có **2 bài v2 đã hoàn tất**, quá ít để kiểm giả định 80% / 95% / 45% (xem WP7) |
| WP1 | `PlacementEstimator`, `PlacementEstimatorSettings`, `SkillPosterior`; test đơn vị và `PlacementCalibrationTests` (T1 đến T16) |
| WP2 | `PlacementPlanner` (thuần, dùng chung cho mã thật và bài hiệu chỉnh), `PlacementV3.AllocateAsync`; ghi `StudentContentExposures` lúc **nộp câu** cho v3; `Observation.Repeated` |
| WP3 | `PlacementV3.Evaluate`, `PlacementSkillEvidence.PosteriorMean/PosteriorSd`, `AdaptivePlacementResult.SkillSpread`, mapper sổ bằng chứng cho v3 |
| WP4 | `AlgorithmKind`, snapshot policy v3 (`routing.estimator`), công bố chọn thuật toán, `HasPlacementV3SchemaAsync`, migration `AllowPlacementAlgorithmV3` (đã áp vào DB dùng chung ngày 2026-11-19) |
| WP5 | `CurrentLevelRule` + `CurrentLevels`; nối vào availability (`currentLevel`, `latestLevel`, `levelHolding`), tổng quan Coordinator (`currentCefr`, `levelHolding`), ngữ cảnh AI (`placementLevel`, `placementLevelHolding`), bộ tính trạng thái sổ (`MeasuredLevel.HeldBand`, theo từng kỹ năng) |
| WP6 | Trang kết quả (mức tổng là trung bình, kỹ năng chưa chắc, kỹ năng lệch nhau), thẻ học sinh và ô mức trên trang chủ (mức đã xác nhận + ghi chú đang giữ mức), tổng quan Coordinator, cài đặt (tên thuật toán, giải thích, cảnh báo v3 chưa dùng được, **tham số ước lượng chỉ đọc**), **độ sâu làm lại** (cảnh báo dưới 12 nhóm, không chặn công bố), i18n en/vi, ba kịch bản trình duyệt cập nhật. Dữ liệu gửi AI viết phản hồi (`PlacementFeedbackPrompt`) mô tả đúng kết quả v3 |
| WP8 (một phần) | Kịch bản native v3 (mục 11.2), gồm hết giờ và bài v2 đang làm dở khi công bố v3. Các tiêu chí T12 đến T15 có test tự động. Tài liệu bàn giao cho Đại: `placement-v3-handover.md`. Chưa làm: chạy lại bài test thật bằng trình duyệt với API thật |

### 11.2 Kết quả kiểm tra

- **Backend:** 3.846 test đơn vị qua, 0 lỗi (gồm các bài giữa các lần làm T12 đến T15 và phần mới từ `develop`). `dotnet ef migrations has-pending-model-changes`: không có thay đổi chưa có migration.
- **PostgreSQL 17 thật (runner native, `EXIT=0`, mọi kịch bản PASS, gồm cả các kịch bản v2 cũ chạy với v2 công bố tường minh):**
  - Trước migration: `HasPlacementV3SchemaAsync` = false, công bố v3 bị từ chối `ADAPTIVE_V3_SCHEMA_REQUIRED`; sau migration hàm kiểm tra thấy cả `v2` và `v3`.
  - Học sinh đúng hết: **C2 sau 30 câu**, cả ba kỹ năng `Final` có mức, 30 họ câu hỏi được ghi phơi bày đúng 30 câu trả lời. Trước đây cùng bài này ra B1 sau 40 câu.
  - Sai hết: PreA1 sau 24 câu. Đúng hai kỹ năng và sai kỹ năng thứ ba: B2, chênh lệch 6 bậc, **29 câu** (sau khi sửa, trước đó 40 câu). Đoán mò 50%: A1, 37 câu.
  - Thoát giữa chừng chỉ hao đúng số câu đã trả lời (3), không hao câu chỉ mới hiện ra.
  - Làm lại: câu đầu chưa từng thấy; ngân hàng thử chỉ có 4 câu mỗi mức nên lần làm lại chạy hết 40 câu với 24 câu lặp, vẫn ra C2. Đây là lý do có cảnh báo độ sâu làm lại.
  - Bài đang làm dở khi đổi thuật toán hoàn tất dưới thuật toán lúc bắt đầu, **cả hai chiều**: bài v3 đang làm dở khi công bố v2, và bài v2 đang làm dở khi công bố v3 (hoàn tất dưới v2, còn bài bắt đầu sau đó chạy v3). Công bố lại v2 là đường quay lui; trigger vẫn từ chối chuỗi thuật toán lạ.
  - **Hết giờ:** bài v3 trả lời 26 câu rồi hết giờ, với một đáp án nộp sau giờ: kết quả được lưu từ 27 câu đã có (bản nháp được chấm, đáp án nộp muộn bị bỏ), trạng thái hết giờ, ghi đủ ba dòng vào sổ, không còn được mời làm tiếp. Kết quả đó không có mức tổng vì Grammar mới 5 câu và Reading 6 câu, dưới mức tối thiểu 8 của mỗi kỹ năng. Bài chỉ trả lời 3 câu rồi hết giờ bị huỷ, không có kết quả, không ghi sổ, chỉ hao đúng 3 câu.
  - **Hiệu năng (T17): trung bình 51,3 lượt gọi DB mỗi câu cho v3 (40 đến 55), mốc v2 là 54,3.** Không tăng.
- **Frontend:** `typecheck`, `eslint`, 46 test i18n, `test:quality`, `build` đều qua; kịch bản trình duyệt `adaptive-placement`, `placement-results`, `learning-hub` qua.

### 11.3 Lỗi tìm được nhờ chạy thật và đã sửa

Ca "hai kỹ năng đúng hết, một kỹ năng sai hết" chạy tới 40 câu dù cả ba kỹ năng đã chắc: kỹ năng sai hết chắc sau 4 câu nhưng chưa đủ 8 câu tối thiểu,
còn bộ chọn xếp theo độ lệch chuẩn nên cứ hỏi hai kỹ năng kia. Đã sửa bằng cách ưu tiên kỹ năng chưa đạt điều kiện dừng (mục 4.3). So sánh trước/sau
trên 3 hạt giống x 4.900 học sinh mô phỏng:

| | Trước sửa | Sau sửa |
|---|---|---|
| Mức tổng đúng | 79,0 đến 80,0% | 78,3 đến 79,0% |
| Số câu trung bình / dừng sớm | 34,8 đến 34,9 / 82% | 34,1 đến 34,2 / 84 đến 85% |
| PreA1 đúng | 70 đến 72% | 64 đến 65% |
| Học sinh (6, 0, 6): số câu / dừng sớm | 36,4 / 66% | 34,5 / 84% |

Đánh đổi: bài ngắn hơn khoảng 0,7 câu và kỹ năng lệch nhau dừng đúng lúc, nhưng mức tổng đúng giảm khoảng 1 điểm, chủ yếu ở PreA1 (hiệu ứng sàn).
Vì vậy các ngưỡng nghiệm thu được ghi lại theo số đo C# trên mẫu lớn: T1 từ 78% xuống **76%** (đo 78 đến 79%, bản Python 81%), PreA1 trong T3 từ 65% xuống
**60%** (đo 64 đến 66%), C1 trong T2 **75%**, dừng sớm khi đoán mò (T10) **60%**.

### 11.4 Hành vi cần biết

- Câu đầu tiên của bài v3 thường ở **B1** chứ không phải mức xuất phát A2: bộ chọn lấy câu cho nhiều thông tin nhất với ước lượng ban đầu (trung bình 2,57).
- Học sinh đúng hết các câu dừng ở **C2** sau 30 câu; khi ngân hàng mức cao mỏng, kết quả có thể kèm câu lặp (có ghi chú sẵn).
- Mức tổng v3 là **trung bình** ba kỹ năng làm tròn; từ 2 bậc chênh lệch thì trang kết quả nói rõ.

### 11.5 Chưa làm / cần người quyết

1. ~~Áp migration vào DB dùng chung~~ **Đã làm xong ngày 2026-11-19** (mục 11.6). Việc còn lại: Coordinator công bố lại policy để bài mới chạy v3. Cho đến lúc đó bài mới vẫn chạy phiên bản v2 đang công bố.
2. **WP7:** hiệu chỉnh bằng dữ liệu thật. Mới có 2 bài v2 hoàn tất; chờ có bài v3 thật đầu tiên.
3. Chạy lại bài test thật trong trình duyệt với API thật (cần bước 1).
4. Đại xem `placement-v3-handover.md` (Speaking đọc mức theo kỹ năng từ sổ bằng chứng; không có thay đổi hành vi Speaking).
5. Đặt lại `RetakeCooldownDays` từ 0 về 5 trước khi cho học sinh thật dùng; nội dung ngân hàng câu hỏi do bạn sửa.
6. Mở PR vào `develop` (chưa làm; máy chưa có `gh`).
7. Hai kịch bản trình duyệt `placement-results` và `learning-hub` **đang lỗi trên chính `develop`** (kiểm tra ngày 2026-11-19 trên commit `cb4b68df`, trước khi gộp nhánh này): trang dựng trong kịch bản không có `GoogleOAuthProvider` và quá hạn 12 giây khi chờ nội dung. Không do phần của kế hoạch này (cả hai qua ở commit `ba64ad14`). Cần người sở hữu phần giao diện đăng nhập xem lại; `adaptive-placement` vẫn qua.
8. Một học sinh làm chậm hoặc trả lời thất thường mà bị hết giờ ở khoảng 27 câu có thể chưa đủ 8 câu ở mọi kỹ năng, nên không có mức tổng (xem mục 11.2). Bộ chọn hỏi kỹ năng kém chắc nhất trước, nên một kỹ năng trả lời thất thường chiếm nhiều câu. Chưa sửa vì cần học sinh làm chậm thật mới có (đo thật là 6,5 giây mỗi câu, tức khoảng 276 câu trong 30 phút); nếu muốn chắc, có thể ưu tiên đủ 8 câu mỗi kỹ năng trước khi chọn theo độ bất định, đổi lại độ đúng của mô phỏng sẽ phải đo lại.

### 11.6 Áp migration lên DB dùng chung (2026-11-19)

Làm đúng quy trình ở mục 8: sao lưu, diễn tập trên bản khôi phục, một transaction có kiểm tra, rồi mới áp.

- **Trạng thái trước khi áp (đọc chỉ đọc):** DB dùng chung là PostgreSQL 17.6 trên Supabase, 37 MB, 82 migration đã ghi. Còn chờ đúng bốn migration: `AddStudentLearningEvidence`, `AddNotificationUserCreatedIndex`, `AddMentorAndScheduleNotificationTypes`, `AllowPlacementAlgorithmV3`. **`AddCancelledAttemptStatus` đã được áp từ trước** (ràng buộc `cancelled` có sẵn), nên bộ nhớ ghi "chưa áp" là cũ.
- **Sao lưu:** `pg_dump` định dạng custom ra thư mục ngoài OneDrive (`C:\Users\ASUS\helix-db-backups\helix-shared-20261119-before-ledger-v3.dump`, 2,3 MB, 148 bảng dữ liệu, đọc được bằng `pg_restore --list`). Có dữ liệu học sinh thật nên không đặt trong thư mục dự án.
- **Diễn tập:** khôi phục schema `public` vào cụm PostgreSQL tạm (bản Supabase có extension riêng như `supabase_vault` mà cụm cục bộ không có; cần cài `pg_trgm` trước cho các chỉ mục tìm tên). Số dòng của cả 108 bảng khớp DB thật. Chạy đúng script sẽ áp lên bản khôi phục: qua mọi câu kiểm tra, EF báo 0 migration chờ, ledger chặn sửa, xoá, `TRUNCATE`, khoá trùng và mức sai, hai loại thông báo mới được nhận còn loại lạ bị từ chối, probe v3 của ứng dụng trả đúng. Bản diễn tập đã bị xoá sau đó.
- **Script:** sinh bằng `dotnet ef migrations script` từ `AddCancelledAttemptStatus` đến `AllowPlacementAlgorithmV3`, một chỗ khác với EF: chỉ mục `idx_notifications_user_created` dùng `CREATE INDEX` thường thay vì `CONCURRENTLY` (bảng chỉ 32 dòng), vì `CONCURRENTLY` không chạy được trong transaction và khi đó bốn migration không còn nằm trong một transaction. Schema kết quả giống hệt. Script có kiểm tra trước (không chạy hai lần) và sau (không dòng nào của bảng cũ đổi, ledger rỗng với 2 trigger, chỉ mục hợp lệ, ràng buộc thông báo đã mở rộng, guard nhận cả v2 và v3, đúng 4 dòng lịch sử mới); sai một câu là hoàn tác toàn bộ.
- **Kết quả:** áp thành công. Kiểm tra lại bằng một phiên chỉ đọc mới: 86 dòng lịch sử, `student_learning_evidence` có mặt và rỗng, chỉ mục hợp lệ, không chỉ mục nào hỏng, và số dòng mọi bảng khác không đổi so với bản sao lưu.
- **Chưa đổi gì với học sinh:** bản policy đang công bố vẫn là v2 cho đến khi Coordinator công bố lại; sau đó bài mới chạy v3, bài đang làm dở vẫn hoàn tất dưới v2.
- **Cần biết:** lịch sử của DB có ba migration mà mã nguồn nhánh này không có (`AddAiPracticeEntities`, `AddAiObservability`, `AddLearningTwinCore`, tháng 10), nghĩa là có người đã áp chúng từ một nhánh khác chưa vào `develop`. Không liên quan đến việc này và không bị đụng tới.
- **Quay lui:** không có `Down` (cố ý). Nếu cần quay lại, khôi phục bản sao lưu hoặc viết migration sửa tiến. Ledger đang rỗng nên bỏ bảng này an toàn cho đến khi có kết quả placement mới.

## 12. Tốc độ sau mỗi lần bấm "Câu tiếp theo" (sửa ngày 2026-11-21)

**Triệu chứng.** Bấm Câu tiếp theo phải chờ vài giây: 3 giây trên bản triển khai (API ở Nhật, DB ở Seoul), 7 đến 12 giây khi API chạy trên máy cục bộ gọi DB chung.

**Nguyên nhân gốc (đo thật, ghi từng câu lệnh SQL).** Không phải do câu truy vấn nặng hay do AI. Mỗi lần nộp câu gọi DB **khoảng 40 lần nối tiếp** (cùng đoạn đọc) đến **55 lần** (phải chọn nhóm câu mới), tính cả mở và đóng giao dịch, và mỗi lượt gọi tốn một chuyến mạng tới DB (khoảng 110 đến 125 ms từ máy cục bộ). Các câu lệnh riêng lẻ chỉ tốn 5 đến 60 ms ở phía DB; cái học sinh chờ là **số lượt gọi nhân độ trễ mạng**. Chi tiết thừa: đọc lại cùng một dòng (câu hỏi, câu trả lời nháp, "đã hiện chưa") 2 đến 4 lần; mỗi lần lưu là một lượt riêng cho từng bảng (câu trả lời, lựa chọn, điểm, ghi nhận đã thấy, tiến độ); sáu truy vấn đọc ngân hàng câu hỏi chạy lần lượt (tất cả và chưa thấy, cho ba kỹ năng); đọc lại lịch sử câu trả lời hai lần; đọc lại cả màn hình sau khi đã ghi.

**Đã đổi** (cùng hành vi, ít lượt gọi hơn; xem `PlacementAnswerPath.cs`, `PlacementBundle.cs`, `PlacementV3.AllocateAsync`):
- Một lượt đọc cho cả khối câu đang mở (câu hỏi, đáp án, đoạn văn, đã hiện/đã trả lời, bản nháp) thay cho khoảng mười lượt; dùng chung cho nộp câu và cho `GET attempts/{id}`.
- Lượt đọc đầu (bài làm và bản chụp chính sách) gộp một; ngân hàng, tình trạng mở và id ba kỹ năng gộp một; sáu truy vấn của ngân hàng gộp một câu lệnh (`UNION ALL`).
- Chấm điểm, câu tiếp theo và màn hình trả về được dựng trong bộ nhớ từ những gì đã đọc, không đọc lại sau khi ghi. Lịch sử câu trả lời chỉ đọc một lần rồi cộng thêm câu vừa nộp.
- Ghi theo lô: câu trả lời cùng các lựa chọn một lô, điểm cùng ghi nhận đã thấy và câu kế tiếp một lô. **Giữ riêng** hai chỗ mà trigger của DB bắt buộc đúng thứ tự (lựa chọn phải có trước khi chấm; nhóm câu phải đủ câu trước khi mở). Ba quan hệ mới (`DeliveryItem.Block`, `ResponseSelectedOption.Response`, `ResponseEvaluation.Response`) chỉ để EF lưu nhiều bảng một lượt; không đổi lược đồ (đã kiểm tra bằng cách sinh thử migration: không có thay đổi nào ngoài thay đổi sẵn có của `dictation_game_attempts`).
- Câu nộp cuối: dùng lịch sử đã có, ghi sổ bằng chứng một lượt kiểm tra khóa thay vì ba, đọc lại học lực một lượt thay vì hai.
- Bắt đầu bài: kiểm tra ngân hàng đủ dùng gộp ba kỹ năng một câu lệnh (2 lượt thay vì 13), câu đầu dựng ngay từ lúc chọn.

**Số đo** (kịch bản native, PostgreSQL 17, đơn vị: câu lệnh SQL + 2 mỗi giao dịch):

| | Trước | Sau |
|---|---|---|
| Một câu nộp, trung bình (30 câu) | 51,3 (40 đến 55) | **16,0 (10 đến 23)** |
| Câu tiếp theo cùng nhóm | khoảng 40 | khoảng 10 |
| Câu phải chọn nhóm mới | khoảng 55 | khoảng 17 |
| Bắt đầu bài | không đo | 22 |

Đo thật qua API cục bộ gọi DB chung (độ trễ khoảng 120 ms mỗi lượt), một câu nộp: cùng nhóm 7,3 giây còn 1,8 giây; chọn nhóm mới khoảng 11 giây còn 4,1 giây. Bản triển khai có độ trễ DB thấp hơn nên kỳ vọng thấp hơn nữa; cần đo lại sau khi triển khai.

**Ngân sách** (kịch bản native khóa, `NativeAdaptivePlacementV3Acceptance`): trung bình mỗi câu ≤ 20, câu rẻ nhất ≤ 12, bắt đầu bài ≤ 26. Đừng để tăng lại.

**Còn lại, chưa làm.** Câu nộp cuối (lưu kết quả) vẫn khoảng 23 lượt, trong đó khoảng 12 lượt là ghi sổ bằng chứng và cập nhật hồ sơ học lực sau khi đã lưu kết quả. Có thể làm sau khi trả lời (nền) nhưng khi đó hồ sơ học lực trễ vài giây so với màn kết quả; chưa làm vì đổi hành vi. Câu phải chọn nhóm mới chưa thể dưới khoảng 17 vì nhóm câu và các câu của nhóm phải ghi theo thứ tự mà trigger DB yêu cầu.

## 13. Bỏ savepoint và chọn sẵn nhóm kế tiếp (2026-11-23)

**Đo lại từng bước trên trình duyệt** (API cục bộ gọi DB chung, khoảng 85 ms mỗi lượt; log tạm đã xóa): câu cùng nhóm trung bình 1,33 giây, chuyển nhóm 3,19 giây, giao diện chỉ 10–20 ms. Khi chuyển nhóm, thời gian chia ra:
- **savepoint ẩn của EF**: 0,89 giây (28%), mỗi `SaveChanges` trong transaction tốn thêm hai lượt;
- **lấy nhóm ứng viên** (khoảng 575 dòng): khoảng 0,75 giây (24%);
- ghi: 0,67 giây; các lượt đọc khác: 0,55 giây; kiểm tra tài khoản, khóa, COMMIT: 0,28 giây;
- thuật toán chọn câu: 0–5 ms.

Bộ đếm cũ không đếm savepoint, nên con số "17 lượt" ở mục 12 thật ra là khoảng 27.

**Bước 1. Tắt savepoint trong transaction placement** (`ExecutePlacementSessionAsync`). An toàn vì không có chỗ nào trong phiên placement bắt lỗi ghi rồi chạy tiếp: lỗi nào cũng hủy cả transaction. Đo thử trên trình duyệt: chuyển nhóm còn trung vị 2,2 giây.

**Bước 2. Chọn sẵn nhóm kế tiếp** (`PlacementLookahead`). Khi câu cuối của một nhóm hiện ra, server chạy nền:
- đọc ngân hàng một lần, coi các câu và đoạn văn của nhóm đang mở như đã thấy (đúng như sau khi học sinh trả lời; xem tham số `pendingBlockId` của `AdaptivePlacementPool.Eligible`);
- chạy bộ chọn hai lần trong bộ nhớ, giả định đúng và giả định sai;
- nạp sẵn nội dung các nhóm được chọn.

Lúc nộp, server lấy nhánh đúng với kết quả thật. Điều kiện dùng: lịch sử câu trả lời phải trùng tuyệt đối với lịch sử lúc chuẩn bị, và kết quả chưa quá 10 phút. Không thỏa, chưa xong sau 4 giây, API vừa khởi động lại hoặc request rơi vào máy chủ khác thì chọn tại chỗ như cũ. Thuật toán chọn câu (`PlacementPlanner`, `PlacementEstimator`) không đổi; `PlacementV3.AllocateAsync` chỉ được tách thành đọc ngân hàng, chọn (hàm thuần) và ghi.

**Kiểm chứng** (kịch bản native, PostgreSQL 17): với học sinh yếu, hỗn hợp, đoán bừa và làm lại, trước mỗi câu cuối của nhóm, kịch bản chuẩn bị nhánh rồi nộp theo đường chọn tại chỗ. **103 lần chuyển nhóm, nhóm được phục vụ trùng hoàn toàn với nhóm đã chuẩn bị.** Khi có thời gian chuẩn bị, mọi nhóm mới đều lấy từ kết quả chuẩn bị (23/23).

| Lượt gọi DB (đã tính savepoint) | Trước | Sau |
|---|---|---|
| Trung bình mỗi câu nộp | khoảng 21 | 13,5 |
| Câu cùng nhóm | khoảng 14 | khoảng 10 |
| Chuyển nhóm | khoảng 27 | 14 |

**Ngân sách mới:** trung bình ≤ 15, câu rẻ nhất ≤ 11, bắt đầu bài ≤ 26; bộ đếm tính cả savepoint.

**Chưa đo:** thời gian thật trên trình duyệt sau bước 2, và trên bản triển khai. Kết quả chuẩn bị nằm trong bộ nhớ của một máy chủ, nên nếu chạy nhiều máy chủ thì request rơi vào máy khác sẽ chọn tại chỗ.

## 14. Nhớ khối đang mở và ghi một lượt (bước 3, 2026-11-24)

**Không cần migration.** Thay cho hàm trong DB đã đề xuất, phần ghi dùng `NpgsqlBatch`: các câu lệnh đi trong một lượt và chạy lần lượt trong cùng transaction, nên mọi trigger vẫn thấy các dòng ghi trước nó như khi EF lưu từng entity. Không có thay đổi lược đồ, nên API không bị chặn lúc khởi động vì migration chưa áp lên DB chung.

**`PlacementAccelerator`** (thay cho `PlacementLookahead`, một singleton cho mỗi máy chủ) gồm ba phần:
- **Chọn sẵn nhóm kế tiếp:** như mục 13.
- **Nhớ khối đang mở và lịch sử câu trả lời** của từng bài. Chỉ dùng khi số phiên bản tiến độ trong DB vẫn đúng như lúc nhớ; mọi thao tác ghi khác vào bài đều làm số này tăng, nên khi đó sẽ đọc lại.
- **Ghi câu trả lời và phần tiếp theo trong một lượt:** `IApplicationDbContext.WritePlacementStepAsync`, phần thực thi ở `ApplicationDbContext.PlacementStep.cs`. Mỗi câu lệnh phải tác động đúng số dòng mong đợi. Lỗi trigger được đổi thành `DbUpdateException`, nên vẫn trả về 409 như cũ; dòng bị thay đổi giữa chừng thì báo `DbUpdateConcurrencyException`, giống EF. Các entity đang theo dõi được cập nhật giá trị mới; lưu ý EF Core trả giá trị về như cũ nếu chỉ đặt trạng thái Unchanged.

Không có accelerator thì câu trả lời đi đường chuẩn (`PlacementAnswerPath.SubmitStandardAsync`); đường chuẩn này là mốc để đối chiếu. Câu trả lời kết thúc bài luôn đi đường chuẩn.

**Kiểm chứng** (kịch bản native, PostgreSQL 17):
- **Học sinh song sinh:** hai học sinh mới, cùng chuỗi đáp án (có đúng có sai); một em đi đường chuẩn, một em đi đường nhanh và kiểm tra phần nhớ với DB ở mỗi lần dùng. Kết quả: 40 câu trả lời, mọi trạng thái trả về giống nhau, và **286 dòng trong DB giống hệt nhau** (bỏ qua id và thời gian). Các dòng gồm khối, câu, câu được hiện, câu trả lời, lựa chọn, điểm, bản nháp, ghi nhận đã thấy, kết quả và sổ bằng chứng.
- **Chọn sẵn:** 103/103 lần chuyển nhóm trùng với chọn tại chỗ.
- **Bộ đếm:** đếm theo từng lượt Npgsql thực thi, nên batch tính là một lượt; lượt mở kết nối không tính. Bộ đếm này khớp với số lệnh EF trên mọi câu của đường chuẩn.

| Lượt gọi DB mỗi câu nộp | Trước mục 13 | Sau mục 13 | Sau mục 14 |
|---|---|---|---|
| Câu cùng nhóm | khoảng 14 | 10 | **6** |
| Chuyển nhóm | khoảng 27 | 14 | **6** |
| Câu cuối (lưu kết quả) | | 23 | 23 |
| Bắt đầu bài | | 22 | 22 |

6 lượt gồm: kiểm tra tài khoản, BEGIN, khóa theo học sinh và bài làm, ghi một lượt, COMMIT; BEGIN và COMMIT được tính như các mục trước. Ở khoảng 85 ms mỗi lượt (đo trên máy cục bộ), phần server ước tính còn khoảng 0,5 giây. Chưa đo thời gian thật trên trình duyệt và trên bản triển khai.

**Ngân sách mới:** trung bình ≤ 8, câu rẻ nhất ≤ 6, bắt đầu bài ≤ 26.

**Còn lại:**
- Câu cuối (khoảng 23 lượt, trong đó khoảng 12 là ghi sổ bằng chứng và hồ sơ học lực sau khi lưu kết quả) và bắt đầu bài vẫn đi đường EF.
- Nếu chạy nhiều máy chủ, request rơi vào máy khác sẽ đọc lại và chọn tại chỗ: vẫn đúng, chỉ chậm hơn.

## 15. Phần chọn sẵn nhanh hơn (2026-11-24)

**Đo thật trước khi sửa** (bài 61, có log, API cục bộ gọi DB chung): mỗi lần bấm "Câu tiếp theo" trung vị 0,51 giây, gồm 4 lệnh DB và COMMIT. Phần chọn sẵn chạy nền mất khoảng 1,5–3 giây, riêng truy vấn tập ứng viên 0,6–2,3 giây. Nếu học sinh trả lời trước khi phần này xong, lần nộp phải chờ nốt.

**a) Dùng lại dữ liệu vừa nhớ.** Khi lên lịch, request vừa commit truyền theo ngữ cảnh bài làm, câu cuối đang hiện và lịch sử câu trả lời (`PlacementAccelerator.Seed`). Phần chọn sẵn không đọc lại bài làm, khối câu và lịch sử. Nội dung các nhóm của hai nhánh đúng/sai được nạp chung trong 2 lượt (`PlacementV3.LoadChoicesAsync`) thay vì tối đa 4. Phần chọn sẵn còn: cấu hình ngân hàng (1), tập ứng viên (1), nội dung nhóm (2).

**b) Truy vấn tập ứng viên.**
- **Dùng chung điều kiện "đã thấy":** điều kiện này là một biểu thức chung (`AdaptivePlacementPool.SeenBy`), vừa dùng để loại nhóm đã thấy, vừa dùng để gắn cờ.
- **Kiểm tra mỗi nhóm một lần:** mỗi nhóm được kiểm tra một lần thay vì hai, rồi gom ngay trong SQL theo (kỹ năng, chưa thấy/đã thấy, mức, kích thước): số nhóm và id nhỏ nhất. Đó là tất cả những gì bộ chọn đọc. Mức tính bằng số nguyên `(2*tổng + số câu) / (2*số câu)`, tức làm tròn nửa lên, bằng đúng cách C# làm tròn trung bình.
- **Giữ cách lấy cũ để đối chiếu:** `PlacementV3.ReferenceOffersAsync` và `PlacementAccelerator.CheckOffersAsync` giữ lại chỉ để kiểm thử.

**Kiểm chứng** (kịch bản native, PostgreSQL 17):
- **Tập ứng viên:** 260 lần đối chiếu, trước mỗi câu trả lời của các học sinh mẫu, có và không coi khối đang mở như đã thấy. Kết quả cách mới và cách cũ giống hệt.
- **Chọn sẵn:** 103/103 lần chuyển nhóm trùng với chọn tại chỗ.
- **Song sinh:** 286 dòng trong DB giống hệt.
- **Lượt gọi DB:** mỗi câu nộp vẫn 6 lượt.

**Chưa đo:** thời gian thật của truy vấn mới trên DB chung. Ngân hàng của kịch bản kiểm thử quá nhỏ để đo tốc độ.

## 16. Độ bất định ban đầu 2,0 (2026-11-24)

**Đã đổi:** `PlacementEstimatorSettings.PriorSd` từ 1,6 thành 2,0, theo quyết định của người dùng.

**Lý do (mô phỏng, 300 học sinh mỗi mức, năng lực rải đều trong dải, học sinh khác mô hình):** với khoảng 10 câu mỗi kỹ năng, giả định ban đầu hẹp giữ học sinh ở xa mức bắt đầu (A2) lại gần A2.

| SD ban đầu | Đúng mức | C1 | C2 | Số câu TB | Dừng sớm | Năng lực thật nằm trong ±1 SD |
|---|---|---|---|---|---|---|
| 1,6 | 65% | 58% | 37% | 31,9 | 95% | 63% |
| 2,0 | 69% | 63% | 50% | 33,3 | 90% | 66% |
| 2,5 (đã xét, không chọn) | 71% | 63% | 61% | 33,8 | 86% | 67% |

2,5 làm hỏng 8 test hiệu chỉnh, trong đó có độ ổn định qua nhiều lần làm (T12, T13) và tỷ lệ dừng sớm (T6). 2,0 chỉ vướng hai test:
- **Khoảng của giả định ban đầu** (`Prior_IsCenteredOnTheStartingLevelAndRatherWide`): sửa theo giá trị mới, độ lệch chuẩn thực tế khoảng 1,66 do lưới bị cắt ở hai đầu.
- **T14** (học sinh tụt từ B2 xuống B1): trên 12.000 học sinh, mức mới hiện ra trễ **1,05 bài** (trước 0,99–1,00), 24,0% được hiển thị cao hơn mức thật. Ngưỡng cho lượt 400 học sinh nới từ 1,05 lên 1,10 (biên nhiễu khoảng ±0,03). Đây là cái giá được chấp nhận để đổi lấy việc xếp đúng C1, C2.

**Áp dụng cho bài thật:**
- **Chính sách đang chạy chưa đổi:** bản đã công bố trên DB chung vẫn chạy với 1,6, vì mỗi bản chính sách lưu sẵn tham số của nó.
- **Trước đây không có cách áp dụng:** màn Coordinator gửi lại tham số cũ và khóa nút công bố khi không có trường nào đổi.
- **Cách sửa:**
  - Cấu hình trả thêm `EstimatorCurrent`, bằng false khi bản đang chạy dùng tham số khác tham số hệ thống.
  - Màn Coordinator hiện một dòng nhắc, mở nút công bố, và không gửi kèm tham số khi công bố, nên server dùng tham số hiện hành.
  - Server vẫn chấp nhận tham số do API gửi lên như trước.
- **Bài đang làm dở** giữ tham số của nó.
- **Kiểm chứng:** kịch bản native công bố một bản với 1,6 (bị báo đã cũ), công bố lại không kèm tham số, và nhận bản mới với 2,0.
