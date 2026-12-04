# Báo cáo rà soát và kiểm thử: giám sát hệ thống và giám sát theo vai trò (03–04/12/2026)

Người thực hiện: Nguyễn Phúc Hào (DE180444). Nhánh: `feature/DE180444/admin-system-monitoring`.

## 1. Phạm vi

- 15 commit của nhánh, từ `751fa4e8` (03/12 20:48) đến `12b994e6` (04/12 18:40), cộng với commit sửa lỗi đi kèm báo cáo này.
- Không gồm các commit của thành viên khác được merge từ `develop`: trợ lý học vụ (PR #176) và StreakFlame (PR #175).
- Mọi con số trong báo cáo đều lấy từ API chạy trên máy (localhost) đọc DB dùng chung, hoặc từ kết quả test. Không có số nào tự đặt ra.

## 2. Các việc đã làm

| Commit | Thời gian | Nội dung |
| --- | --- | --- |
| `751fa4e8` | 03/12 20:48 | Trang giám sát hệ thống cho admin; trang tổng quan admin có link sang trang này. |
| `150fd31b` | 03/12 23:58 | Thêm máy chủ API, giới hạn DB và hàng đợi chấm phát âm vào trang giám sát. |
| `30bd6041` | 04/12 00:22 | Theo dõi các tiến trình chạy nền (worker) và lượt gọi Gemini. |
| `afe2caa6` | 04/12 01:10 | Trang giám sát công việc cho coordinator, mentor và Hope School. |
| `64d64c21`, `196d87d8`, `0f9b4dc6` | 04/12 01:12–01:38 | Rút gọn tiêu đề thẻ; câu chữ nói đúng thứ đang đếm; hiện số lần sai mật khẩu liên tiếp. |
| `4669df91` | 04/12 02:21 | Merge `develop`, chuyển báo cáo trợ lý học vụ vào giám sát admin. |
| `fd8f8803` | 04/12 03:56 | Làm lại giao diện giám sát admin và theo vai trò dạng bento. |
| `7f1a7c3b` | 04/12 14:01 | Bỏ dòng ghi chú "việc nền tắt ở máy local". |
| `bed7505e` | 04/12 16:06 | Gộp giám sát của mỗi vai trò vào một trang "Giám sát" có tab; bỏ giám sát của học viên; đồng bộ giao diện trang lớp của coordinator với mentor/học viên. |
| `aeecf185` | 04/12 17:00 | Sửa truy vấn giám sát (Hope chỉ đếm lớp được phép xem, cửa sổ ngày của biểu đồ), làm rõ trạng thái, bố cục mobile. |
| `3fa05d99`, `d82c233b` | 04/12 17:47–17:59 | Chuyển đổi thanh bên/thanh trên, các theme màu, bỏ component giám sát không còn dùng. |
| `591708be` | 04/12 18:30 | Lưu theme/bố cục theo tài khoản (cột mới trong bảng `users`); gộp các truy vấn giám sát để ít lượt gọi DB hơn. |
| `12b994e6` | 04/12 18:40 | Chỉnh màu hover, disabled và chữ phụ của các theme. |

## 3. Cách rà soát

- Đọc từng dòng diff backend và frontend của nhánh so với `develop` tới `bed7505e`, gồm cả hàm bao quanh mỗi chỗ sửa, nơi gọi tới và phần bị xóa.
- Với 5 commit sau `bed7505e`:
  - Backend: đọc toàn bộ phần logic, gồm câu SQL gộp, batch hai câu lệnh, lệnh lưu theme, phân trang và migration.
  - Frontend: đọc phần có logic (lưu theme/bố cục, AuthContext, `useApiResource`, `App.tsx`).
  - File CSS theme (khoảng 1.600 dòng) và phần giao diện của AppShell chỉ được kiểm qua render route và ảnh chụp, chưa đọc từng dòng.

## 4. Lỗi tìm thấy và cách xử lý

| # | Mức | Lỗi | Xử lý |
| --- | --- | --- | --- |
| 1 | Quan trọng | Thẻ "nguy cơ vắng" của Hope đếm cả lớp đã lưu trữ và chương trình Hope không được xem. | Đã sửa trong `aeecf185`: dùng cùng điều kiện với `HopeSchoolClassAccess`. |
| 2 | Quan trọng | Ô "Chờ chấm/Chưa công bố" ở tab Học tập hiện số của cả hàng đợi, trong khi bấm vào lại lọc bảng theo số trong kỳ nên hai bên lệch nhau. | Đã sửa: ô hiện số trong kỳ, khớp với donut và bảng. |
| 3 | Quan trọng | Người dùng tự hủy một lượt gọi AI cũng bị tính là Gemini quá thời gian; 5 lần liên tiếp sẽ báo "ngừng". | Chưa sửa. Ở tầng handler, timeout của HttpClient và việc người gọi hủy dùng chung một token nên không phân biệt được; code đã ghi chú việc này. |
| 4 | Quan trọng | Worker phản hồi AI chỉ báo "còn sống" khi đã xử lý hết hàng đợi. Hàng đợi dài hơn 15 phút làm trang admin báo worker "im lặng" dù nó vẫn đang chạy. | Đã sửa: báo sau mỗi bài được xử lý, có test mới. |
| 5 | Nhỏ | Bấm donut hàng đợi trong tab Hàng đợi không làm gì. | Đã sửa trong `aeecf185`: chọn đúng hàng đợi. |
| 6 | Nhỏ | Việc cần làm về hàng đợi ở trang chủ admin mở trang giám sát nhưng không vào tab Hàng đợi. | Đã sửa trong `aeecf185` (`?tab=queues`). |
| 7 | Nhỏ | Thẻ chấm bài của coordinator dẫn tới danh sách lớp, nơi không có số chờ chấm. | Đã sửa: dẫn tới tab Học tập, nơi có hàng đợi theo từng mentor. |
| 8 | Nhỏ | Câu trả lời AI dạng stream (chat) bị tính là request chậm, có thể làm trang báo "chậm" sai. | Đã sửa: request stream (NDJSON, event-stream) không tính vào số request chậm, có test mới. |
| 9 | Nhỏ | Ô "Lớp đang vận hành" mở danh sách mọi lớp, không khớp con số trên ô. | Đã sửa: bấm vào sẽ cuộn tới bảng lớp vận hành ngay bên dưới. |
| 10 | Nhỏ | Tài liệu `RoleMonitoringCounts` vẫn mô tả các khóa của học viên đã bỏ. | Đã sửa. |
| 11 | Nhỏ | Khóa i18n thừa `classOverview.openContent`. | Đã xóa (vi, en). Khóa `instructor` vẫn đang được dùng nên giữ lại. |

Kết quả: 10/11 đã xử lý (3 trong commit `aeecf185`, 7 trong commit đi kèm báo cáo này), 1 ghi nhận nhưng không sửa được ở tầng này.

## 5. Kiểm thử tự động (sau khi sửa)

| Bộ test | Kết quả |
| --- | --- |
| Backend `dotnet test tests/Helix.UnitTests` | 5262/5262 đạt, 0 lỗi (2 phút 18 giây), gồm 2 test mới |
| Build backend (`Helix.API` và các project) | Không lỗi |
| `tsc --noEmit`, `eslint src`, `prettier --check` | Sạch |
| `test:i18n` | 46/46 |
| `test:dashboard:unit` | 5/5 |
| `test:security` | 22/22 |
| `test:read-retry` | 7/7 |
| `test:auth-refresh` | 7/7 |
| `test:audit-labels` | 8/8 |
| `test:quality` | Sạch (607 file) |
| `test:routes` | 86/86 route render được |
| Unit test class-workspace | 45/47. Hai test "Started teaching locks class mentor…" đã hỏng từ trước, ở file nhánh này không sửa. |

## 6. Kiểm thử trên localhost với dữ liệu thật

**Quyền truy cập (mã HTTP):**

| Tài khoản | role-monitoring | system-monitoring | coordinator operations/learning | mentor learning | Hope learning/students |
| --- | --- | --- | --- | --- | --- |
| coordinator | 200 | 403 | 200/200 | 403 | 403/403 |
| mentor1 | 200 | 403 | 403/403 | 200 | 403/403 |
| hoperep | 200 | 403 | 403/403 | 403 | 200/200 |
| student1 | 403 | 403 | 403/403 | 403 | 403/403 |

Học viên mở `/student/task-monitoring` thì được chuyển về `/student`, và menu học viên không có mục Giám sát.

**Số liệu đối chiếu trên màn hình (04/12, khoảng 19:10):**

- Coordinator, tab Học tập (8 tuần):
  - Các ô hiện 7 chờ chấm, 3 chưa công bố, 37 chưa nộp, trên 67 lượt bài đến hạn.
  - Donut có cùng các số đó. Cột "Chưa nộp" của bảng cộng lại được 36 + 1 = 37.
  - Hàng đợi theo mentor: 5 + 2 = 7 chờ chấm, 1 + 2 = 3 chưa công bố, khớp với các ô.
- Coordinator, tab Vận hành:
  - 17 lớp đang vận hành, 20 học viên riêng biệt, 58 buổi sắp diễn ra.
  - Tổng 156 buổi, gồm 58 sắp diễn ra, 86 hoàn thành và 12 đã hủy.
  - Bảng "Sĩ số và cấu hình lớp" có đúng 17 lớp. Bấm ô "Lớp đang vận hành" thì trang cuộn tới bảng (tiêu đề bảng cách đỉnh màn hình 105 px).
- Hope School, tab Công việc:
  - 5 lượt vượt giới hạn vắng, 7 lượt chạm giới hạn, 43 bài bỏ lỡ trong 14 ngày, 19 học sinh đang học.

**Kiểm tra nút bấm và bố cục:**

- Đã kiểm tra click trên các trang: coordinator 4 tab, mentor 2 tab, Hope 3 tab, admin (trang giám sát, tab Hàng đợi, trang chủ). Không có nút nào bấm mà không có tác dụng. Không có vùng nào có hiệu ứng hover mà không bấm được.
- Ảnh chụp 10 trang ở hai độ rộng 1440 px và 375 px: không tràn ngang, không có lỗi JavaScript.

## 7. Lưu ý và phần chưa kiểm được

- **Tài khoản admin seed:** mật khẩu của `admin@helix.com` trên DB dùng chung không còn khớp với mật khẩu seed (đã bị đổi trước đó).
  - Script kiểm tra quyền đã đăng nhập sai 3 lần, nên bộ đếm sai mật khẩu của tài khoản này đang là 3. Bộ đếm sẽ về 0 ở lần đăng nhập đúng tiếp theo. Sau khi phát hiện, đã dừng hẳn việc thử đăng nhập admin.
  - Giao diện admin chỉ được kiểm với dữ liệu mẫu đã lưu trước đó, chưa kiểm với số thật.
- **Migration `20261204110935_AddUserUiPreferences`** (cột `ui_theme`, `nav_layout` của bảng `users`, thuộc commit `591708be`): migration này đã được áp dụng trên DB dùng chung. Trong đợt rà soát này không chạy migration nào.
- **Hai sửa đổi backend chưa chạy trên API local:** heartbeat của worker AI và cách đếm request chậm mới được kiểm bằng unit test. API ở cổng 5255 do một tiến trình khác bật và chưa được khởi động lại, nên vẫn đang chạy bản cũ.
- **Dev server không tải được font:** file font Inter trả 403 vì `node_modules` nằm ngoài thư mục Vite cho phép đọc. Đây là lỗi của môi trường dev trên máy, không phải lỗi code; trang dùng font dự phòng.
- **Lỗi số 3** (hủy lượt gọi AI bị tính là timeout) vẫn còn. Muốn sửa thì phải để handler tự quản lý timeout thay cho HttpClient; việc này nằm ngoài phạm vi đợt sửa này.
