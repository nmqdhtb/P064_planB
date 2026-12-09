# Hướng dẫn tổ chức Pilot với người dùng thật — Tri Thức

> **Mục tiêu đạt yêu cầu dự án:** Thực hiện Pilot với **≥ 5 người dùng thật thuộc nhóm mục tiêu** (sinh viên đại học đang học/ôn thi và/hoặc giảng viên/trợ giảng), thu thập đủ 3 loại bằng chứng (**Feedback form**, **Ghi chú phỏng vấn**, **Log sử dụng thật**) và lập **1 danh sách cải tiến đã thực hiện dựa trên feedback**.

---

## 1. Chuẩn bị trước buổi Pilot (10 phút)

1. **Khởi chạy ứng dụng Tri Thức bằng cơ sở dữ liệu riêng cho Pilot** (để log sạch, không lẫn dữ liệu test phát triển trước đó):
   ```sh
   cd trithuc
   TRITHUC_DB=.data/pilot.sqlite node dev.mjs --port 3000
   ```
   Mở ứng dụng tại `http://127.0.0.1:3000/`.
2. **Tách phiên cho từng người dùng thật**:
   - Mỗi người tham gia (`P01`, `P02`, `P03`, `P04`, `P05`, …) dùng **1 cửa sổ ẩn danh (Incognito/Private)** mới hoặc thiết bị riêng.
   - Khi đóng cửa sổ ẩn danh sau mỗi người, hệ thống tự tạo `session.id` riêng cho người tiếp theo trong `.data/pilot.sqlite`, giúp trích xuất log chuẩn xác từng người.
3. **Chuẩn bị 2 biểu mẫu**:
   - Tạo Google Form (hoặc phát phiếu) theo nội dung tại [01-feedback-form-mau.md](01-feedback-form-mau.md).
   - Mở sẵn file ghi chép [02-ghi-chu-phong-van-mau.md](02-ghi-chu-phong-van-mau.md) để ghi nhận quan sát trực tiếp trong lúc người dùng thao tác.

---

## 2. Tiêu chí chọn ≥ 5 người dùng thật thuộc nhóm mục tiêu

Nên chọn tối thiểu **5 người** phản ánh đúng 2 nhóm người dùng của **Tri Thức**:
- **4 sinh viên** (ưu tiên các bạn đang ôn thi các môn có trong kho mẫu: Nhập môn AI, Đại số tuyến tính, Kinh tế vi mô, Cơ sở dữ liệu, Xác suất thống kê, hoặc sinh viên năm 1–4 nói chung).
- **1 giảng viên / trợ giảng** (hoặc sinh viên năm cuối từng làm trợ giảng/CLB học thuật để kiểm thử thêm luồng nhập và duyệt tài liệu).

> Lưu ý bảo mật: Ẩn danh người tham gia bằng mã `P01`–`P05` trong báo cáo nộp; xin phép trước khi ghi chú hoặc chụp ảnh màn hình làm bằng chứng.

---

## 3. Kịch bản 5 tác vụ thử nghiệm (~12–15 phút/người)

Không hướng dẫn từng cú click — chỉ đọc **đề bài tình huống** và quan sát xem người dùng có tự hoàn thành được không, vấp ở bước nào, mất bao lâu.

| Tác vụ | Đối tượng | Tình huống giao cho người dùng | Tính năng được kiểm chứng | Tiêu chí hoàn thành |
|---|---|---|---|---|
| **T1** | Tất cả | Vào **Trợ lý học thuật**, đặt câu hỏi về một khái niệm môn học (vd: *"Quá khớp và rò rỉ dữ liệu khác nhau thế nào?"* hoặc *"Học có giám sát khác học không giám sát thế nào?"*), sau đó kiểm tra xem câu trả lời lấy từ đoạn nào của giáo trình gốc. | Hỏi đáp có trích dẫn nguồn & điều hướng đúng mục/phiên bản | Gửi được câu hỏi và bấm mở được trích dẫn nguồn gốc |
| **T2** | Tất cả | Vào **Luyện tập → Tạo trắc nghiệm**, chọn 1 môn và ít nhất 1 tài liệu, tạo bộ **5 câu**, làm hết bài. Sau đó mở **Luyện tập → Câu trả lời sai** và thử làm lại các câu sai (nếu có). | Tạo trắc nghiệm, khóa đáp án một lượt, lưu & làm lại câu sai | Hoàn tất 1 bộ trắc nghiệm và xem được kết quả/câu sai |
| **T3** | Tất cả | Vào **Lộ trình ôn tập**, tạo một lộ trình **3 ngày** từ tài liệu đã chọn. Mở **Ngày 1**, bôi đen một thuật ngữ bất kỳ để dùng **Giải thích khái niệm**, rồi bấm **Đánh dấu đã học xong**. | Lộ trình ôn theo ngày, giải thích khái niệm theo ngữ cảnh, lưu tiến độ | Tạo được lộ trình, mở hộp thoại giải thích khái niệm và đánh dấu hoàn thành Ngày 1 |
| **T4** | Tất cả | Vào **Trung tâm tri thức**, tìm từ khóa *"chi phí cơ hội"* (hoặc chủ đề môn đang học), đánh dấu **Lưu** tài liệu và lọc lại danh sách theo **Đã lưu**. | Tìm kiếm, lọc môn và quản lý tài liệu đã lưu | Tìm đúng tài liệu, lưu và lọc lại thành công |
| **T5** | Giảng viên / Trợ giảng (hoặc test mở rộng) | Đổi sang vai trò **Giảng viên** ở thanh bên, mở **Quản lý tài liệu**, nhập thử 1 mục tài liệu ngắn, gửi duyệt và thực hiện duyệt phiên bản đó. | Quy trình nhập, kiểm duyệt và quản lý phiên bản | Gửi duyệt và phê duyệt thành công 1 bản ghi |

---

## 4. Phỏng vấn nhanh & điền Feedback Form (5 phút/người)

Ngay sau khi làm xong các tác vụ:
1. Người dùng tự điền **Feedback Form** (định lượng 1–5 + câu hỏi mở).
2. Hỏi nhanh 3–4 câu theo [02-ghi-chu-phong-van-mau.md](02-ghi-chu-phong-van-mau.md), tập trung vào những chỗ người dùng vừa khựng lại hoặc hỏi lại trong lúc thao tác.

---

## 5. Trích xuất Log sử dụng thật sau buổi Pilot

Chạy lệnh sau từ thư mục gốc của dự án để xuất bằng chứng log sử dụng trực tiếp từ SQLite:

```sh
# Xuất bảng Markdown để dán thẳng vào báo cáo
python3 trithuc/scripts/export-pilot-log.py --db trithuc/.data/pilot.sqlite --format md -o "bao cao p064/pilot/usage-log-that.md"

# Xuất CSV để đính kèm phụ lục / vẽ biểu đồ
python3 trithuc/scripts/export-pilot-log.py --db trithuc/.data/pilot.sqlite --format csv -o "bao cao p064/pilot/usage-log-that.csv"
```

*(Nếu dùng chung `.data/workspace.sqlite`, thêm `--since YYYY-MM-DD` đúng ngày chạy pilot để chỉ lấy phiên pilot thật.)*

---

## 6. Checklist đủ tiêu chí nộp dự án

- [ ] Có **≥ 5 người dùng thật** thuộc nhóm mục tiêu (mã hóa `P01`–`P05`+).
- [ ] Đính kèm **bằng chứng Feedback Form** (link/CSV kết quả Google Form hoặc ảnh chụp bảng tổng hợp thật).
- [ ] Đính kèm **bằng chứng Ghi chú phỏng vấn** của từng người (`P01`–`P05`).
- [ ] Đính kèm **bằng chứng Log sử dụng thật** trích xuất từ `export-pilot-log.py`.
- [ ] Có **danh sách cải tiến đã thực hiện dựa trên feedback**, mỗi cải tiến chỉ rõ: phản hồi nào dẫn tới thay đổi, đã sửa gì trong mã nguồn/UI, và kết quả kiểm chứng (`node --test tests/*.test.mjs`, ảnh trước/sau hoặc commit git).
