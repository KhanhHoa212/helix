# Giám sát tác vụ cho từng vai trò

> Trạng thái: **đã làm** trên nhánh `feature/DE180444/admin-system-monitoring`.
> Điều phối viên, giáo viên, học viên và đại diện Hope School có thêm trang "Giám sát tác vụ" trong menu. Trang dùng cùng bố cục và cùng thành phần với `/admin/monitoring` (phần đầu trang có nút làm mới, 4 ô số liệu, danh sách từng tác vụ, khung "Cần chú ý") nên đọc giống nhau.
> Trang `/coordinator/monitoring` có sẵn (theo dõi việc học của học sinh) **không bị sửa**; trang mới nằm ở đường dẫn riêng.

## 1. Đường dẫn và API

| Vai trò | Trang | Tác vụ hiển thị |
|---|---|---|
| Điều phối viên | `/coordinator/task-monitoring` | Duyệt danh sách học sinh, ngân hàng câu hỏi AI, điểm danh, chấm bài, nhận xét AI, bài giao theo lịch, xuất file điểm danh, Google Calendar |
| Giáo viên | `/mentor/task-monitoring` | Điểm danh, chấm bài, nhận xét AI, bài giao theo lịch, xuất file điểm danh, Google Calendar |
| Học viên | `/student/task-monitoring` | Bài tập, điểm và chấm bài, nhận xét AI, số buổi vắng, Google Calendar |
| Hope School | `/hope-school-rep/task-monitoring` | Danh sách đã gửi, học sinh có nguy cơ vắng quá buổi, bài tập bị bỏ lỡ |

- API: `GET /api/role-monitoring` (`RoleMonitoringController`), chỉ cho 4 vai trò trên; admin nhận 403 vì đã có trang riêng. Không cache (`NoStore`).
- Vai trò lấy từ tài khoản đang đăng nhập, không nhận tham số. Mỗi con số là dữ liệu **của chính tài khoản đó**: giáo viên chỉ thấy lớp và buổi mình dạy, học viên chỉ thấy bài và buổi của mình, Hope School thấy học sinh đã duyệt, điều phối viên thấy toàn bộ.
- Đọc bằng **một câu SQL** (`ApplicationDbContext.RoleMonitoring.cs`): mỗi tác vụ là một khối `SELECT` 7 cột (key, waiting, attention, failed, done, stuck, at) nối bằng `UNION ALL`, timeout 5 giây. Không thêm bảng, không ghi gì vào DB, không đọc token Google.
- Ngày giờ buổi học lưu theo giờ Việt Nam nên câu SQL so với "bây giờ" theo giờ Việt Nam rồi đổi ngược về UTC khi trả về.

## 2. Trạng thái

Dùng chung thang trạng thái với trang admin: **Ổn định**, **Cần chú ý**, **Có sự cố**, **Đang tắt**, **Chưa rõ**. Trạng thái chung của trang lấy mức nặng nhất, bỏ qua "Đang tắt" và "Chưa rõ".

"Đang tắt" xuất hiện ở các tác vụ do worker nền chạy (nhận xét AI, bài giao theo lịch, xuất file điểm danh) khi máy chủ chạy với `BackgroundJobs:Enabled=false` (máy local). Trên máy chủ Azure worker chạy nên các dòng này có trạng thái thật. Google Calendar "Đang tắt" khi máy chủ chưa cấu hình Google hoặc tài khoản chưa kết nối.

## 3. Ngưỡng (`RoleMonitoringPolicy`)

| Tác vụ | Cần chú ý | Có sự cố |
|---|---|---|
| Điểm danh | Buổi đã kết thúc trong 7 ngày mà chưa ai điểm danh; buổi worker chưa chốt (khi worker chạy) | — |
| Chấm bài (giáo viên, điều phối viên) | Bài nộp chờ chấm quá 3 ngày | — |
| Nhận xét AI | Lỗi trong 24 giờ (giáo viên từ 1, điều phối viên từ 3); chờ duyệt lâu nhất từ 2 ngày | Job kẹt ở trạng thái đang xử lý |
| Bài giao theo lịch | — | Giao lỗi hoặc quá giờ mà chưa giao |
| Xuất file điểm danh | File xuất lỗi | File xử lý quá 10 phút |
| Google Calendar | Đồng bộ lỗi hoặc lâu chưa đồng bộ | Cần kết nối lại |
| Duyệt danh sách học sinh | Chờ quá 2 ngày | Chờ quá 7 ngày |
| Ngân hàng câu hỏi AI | Job kẹt, job lỗi, kết quả chờ duyệt (chỉ tính job cập nhật trong 7 ngày) | — |
| Bài tập (học viên) | Bài quá hạn còn nộp được, hoặc bài đã lỡ trong 14 ngày | — |
| Số buổi vắng / nguy cơ vắng | Vắng đúng số buổi tối đa của lớp | Vắng quá số buổi tối đa |
| Danh sách đã gửi (Hope School) | Bị từ chối trong 7 ngày, hoặc chờ duyệt quá 2 ngày | — |
| Bài tập bị bỏ lỡ (Hope School) | Học sinh bỏ từ 3 bài trong 14 ngày | — |

Quy tắc vắng giống trang tổng kết lớp: vượt khi số buổi vắng lớn hơn `max_absences`, chạm khi bằng `max_absences` (và `max_absences` > 0).

## 4. Frontend

- `features/role-monitoring/`: `api/roleMonitoringApi.ts`, `hooks/useRoleMonitoring.ts` (làm mới giống trang admin), `roleMonitoringConfig.ts` (icon, đường dẫn xử lý, 4 ô số liệu của từng vai trò), `pages/RoleMonitoringPage.tsx`.
- Ô số liệu dùng `MetricBlock` chung với trang admin: ô có việc ghi rõ chỗ xử lý (ví dụ "Mở trang chấm bài"), ô bằng 0 ghi "Không có việc tồn"; ô có vấn đề tô icon cam hoặc đỏ.
- Chữ nằm ở `admin.taskMonitoring.*` (vi/en). Mỗi dòng có một câu giải thích lý do của trạng thái và bấm vào sẽ mở đúng trang xử lý việc đó.

## 5. Kiểm thử

- `RoleMonitoringPolicyTests`, `GetRoleMonitoringQueryHandlerTests`: ngưỡng từng tác vụ, phạm vi theo vai trò, admin bị chặn, dòng thiếu đọc là 0, worker tắt, SQL có đủ khối cho từng tác vụ, bộ lọc của giáo viên và học viên, không đọc cột bí mật, quyền của controller.
- Đã mở thử 4 trang trên trình duyệt với tài khoản seed ở máy local (1440px và 375px).
