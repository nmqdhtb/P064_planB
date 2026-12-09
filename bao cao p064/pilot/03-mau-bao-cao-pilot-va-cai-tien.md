# Báo cáo Pilot với người dùng thật & Danh sách cải tiến — Tri Thức

> **TRẠNG THÁI TÀI LIỆU:** **`BẢN MẪU (TEMPLATE)`** — Các ô có `[MẪU MINH HỌA]` hoặc `[Điền ...]` dùng để hướng dẫn cách trình bày đạt chuẩn yêu cầu dự án. Thay toàn bộ bằng số liệu thật, log xuất từ `export-pilot-log.py` và các cải tiến code thực tế trước khi nộp.

---

## 1. Tổng quan đợt Pilot

- **Sản phẩm thử nghiệm:** Tri Thức — Kho tri thức hỗ trợ học thuật (`trithuc/`)
- **Thời gian thực hiện:** `[Từ ngày ... đến ngày ...]`
- **Số lượng người dùng thật:** `[≥ 5 người]` thuộc nhóm mục tiêu (gồm `[X]` sinh viên và `[Y]` giảng viên/trợ giảng)
- **Phương pháp:** Kiểm thử tác vụ có quan sát (5 tác vụ cốt lõi) + Phỏng vấn bán cấu trúc (5 phút) + Feedback Form + Ghi nhận log sử dụng tự động trong SQLite.

### Hồ sơ người tham gia (ẩn danh)

| Mã | Vai trò trong nhóm mục tiêu | Ngành / Học phần liên quan | Hình thức test | Thời lượng |
|---|---|---|---|---|
| `P01` | `[Sinh viên năm ...]` | `[...]` | `[Trực tiếp / Online]` | `[... phút]` |
| `P02` | `[Sinh viên năm ...]` | `[...]` | `[Trực tiếp / Online]` | `[... phút]` |
| `P03` | `[Sinh viên năm ...]` | `[...]` | `[Trực tiếp / Online]` | `[... phút]` |
| `P04` | `[Sinh viên năm ...]` | `[...]` | `[Trực tiếp / Online]` | `[... phút]` |
| `P05` | `[Giảng viên / Trợ giảng]` | `[...]` | `[Trực tiếp / Online]` | `[... phút]` |

---

## 2. Tóm tắt kết quả Pilot

### 2.1. Tỷ lệ hoàn thành tác vụ (Task Completion Rate)

| Tác vụ | Mô tả ngắn | Hoàn thành tự lực | Cần gợi ý | Chưa xong | Nhận xét chính |
|---|---|---:|---:|---:|---|
| **T1** | Hỏi đáp & mở nguồn trích dẫn | `[.../5]` | `[.../5]` | `[.../5]` | `[Tóm tắt]` |
| **T2** | Tạo trắc nghiệm & ôn Câu trả lời sai | `[.../5]` | `[.../5]` | `[.../5]` | `[Tóm tắt]` |
| **T3** | Tạo lộ trình ôn, giải thích khái niệm, đánh dấu xong | `[.../5]` | `[.../5]` | `[.../5]` | `[Tóm tắt]` |
| **T4** | Tìm kiếm, lưu & lọc tài liệu đã lưu | `[.../5]` | `[.../5]` | `[.../5]` | `[Tóm tắt]` |
| **T5** | Giảng viên nhập & duyệt tài liệu | `[.../1]` | `[.../1]` | `[.../1]` | `[Tóm tắt]` |

### 2.2. Điểm đánh giá từ Feedback Form (thang 1–5)

| Tiêu chí | Điểm trung bình | Cao nhất / Thấp nhất | Ghi chú |
|---|---:|---:|---|
| Q1 — Dễ làm quen | `[x.x / 5]` | `[... / ...]` | `[...]` |
| Q2 — Độ tin cậy của trích dẫn nguồn | `[x.x / 5]` | `[... / ...]` | `[...]` |
| Q3 — Hiệu quả luyện tập & ôn câu sai | `[x.x / 5]` | `[... / ...]` | `[...]` |
| Q4 — Lộ trình ôn & giải thích khái niệm | `[x.x / 5]` | `[... / ...]` | `[...]` |
| Q5 — Mức độ sẵn sàng dùng tiếp | `[x.x / 5]` | `[... / ...]` | `[...]` |

### 2.3. Tổng hợp các nhóm phản hồi lặp lại (Insights từ phỏng vấn)
1. **Điểm mạnh được đánh giá cao:** `[Liệt kê 2–3 điểm có nhiều người cùng khen kèm mã P01..P05]`
2. **Điểm vướng / Pain points nổi bật:**
   - **FB-01:** `[Mô tả vấn đề được ≥ 2 người nhắc tới hoặc gây cản trở thao tác]`
   - **FB-02:** `[Mô tả vấn đề tiếp theo]`
   - **FB-03:** `[Mô tả vấn đề tiếp theo]`

---

## 3. Bằng chứng đi kèm

1. **Feedback Form:** Xem bảng tổng hợp tại [01-feedback-form-mau.md](01-feedback-form-mau.md) và file kết quả gốc `[đính kèm file CSV / ảnh chụp Google Forms]`.
2. **Ghi chú phỏng vấn chi tiết:** Xem từng phiếu `P01`–`P05` tại [02-ghi-chu-phong-van-mau.md](02-ghi-chu-phong-van-mau.md).
3. **Log sử dụng thật từ hệ thống:** Trích xuất bằng lệnh:
   ```sh
   python3 trithuc/scripts/export-pilot-log.py --db trithuc/.data/pilot.sqlite --format md
   ```

### Bảng Log sử dụng *(dán output thật từ `export-pilot-log.py` vào đây)*

> Dưới đây là **định dạng mẫu (`[MẪU MINH HỌA]`)** để hình dung cấu trúc bảng đầu ra của script:

| Mã phiên | ID rút gọn | Vai trò | Bắt đầu | Kết thúc | Lượt hỏi đáp | Trễ TB (ms) | Trắc nghiệm (tạo/xong) | Câu sai (lưu/đã sửa) | Lộ trình ôn (tạo/ngày xong) | Tài liệu lưu | Gửi duyệt |
|---|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| `[MẪU]` | `a1b2c3d4` | `student` | `YYYY-MM-DD HH:MM UTC` | `YYYY-MM-DD HH:MM UTC` | `3` | `18` | `1/1` | `2/1` | `1/1` | `1` | `0` |

*(Xóa dòng `[MẪU]` và dán bảng thật cho `P01`–`P05` từ `usage-log-that.md`.)*

---

## 4. Danh sách cải tiến đã thực hiện dựa trên Feedback

> **Cách điền đạt điểm cao:** Mỗi dòng cải tiến phải nối rõ **4 mắt xích**:
> 1. Ai phản hồi (`P01, P03...`) và vướng ở đâu.
> 2. Mức ưu tiên (`P0` lỗi chặn luồng · `P1` vướng UX thường gặp · `P2` tối ưu trải nghiệm).
> 3. **Thay đổi cụ thể đã làm trong mã nguồn** (nêu rõ tệp sửa trong `trithuc/public/`, `trithuc/server/`, `trithuc/lib/`).
> 4. **Bằng chứng kiểm chứng** (mã commit git, kết quả chạy `node --test tests/*.test.mjs`, hoặc ảnh chụp trước/sau).

| Mã | Phản hồi từ người dùng | Ưu tiên | Cải tiến đã thực hiện | Tệp thay đổi & Kiểm chứng | Trạng thái |
|---|---|---|---|---|---|
| **[MẪU-1]** *(xóa khi nộp)* | *Ví dụ (P01, P04): Không tự biết phải bôi đen thuật ngữ trong bài ôn mới hiện nút "Giải thích khái niệm".* | *P1* | *Thêm thanh gợi ý ngắn gọn phía trên nội dung bài đọc/bài ôn ("Mẹo: Bôi đen thuật ngữ bất kỳ để xem giải thích từ tài liệu gốc").* | *`trithuc/public/revision-materials.js`, `screens.js` · Commit `...` · Pass `node --test`* | *Ví dụ mẫu* |
| **[MẪU-2]** *(xóa khi nộp)* | *Ví dụ (P02, P05): Bất ngờ khi chọn đáp án câu cuối bài trắc nghiệm tự hoàn tất ngay mà chưa báo trước.* | *P1* | *Hiển thị nhãn nhắc "Câu cuối — chọn đáp án sẽ hoàn tất bài ngay" trên thanh tiến trình câu cuối.* | *`trithuc/public/screens.js`, `screens.css` · Commit `...` · Pass `node --test`* | *Ví dụ mẫu* |
| `IMP-01` | `[Điền phản hồi thật + mã P0x]` | `[P0/P1/P2]` | `[Mô tả cải tiến thật đã làm]` | `[File + Commit + Test]` | `[Đã hoàn thành]` |
| `IMP-02` | `[Điền phản hồi thật + mã P0x]` | `[P0/P1/P2]` | `[Mô tả cải tiến thật đã làm]` | `[File + Commit + Test]` | `[Đã hoàn thành]` |
| `IMP-03` | `[Điền phản hồi thật + mã P0x]` | `[P0/P1/P2]` | `[Mô tả cải tiến thật đã làm]` | `[File + Commit + Test]` | `[Đã hoàn thành]` |
| `IMP-04` | `[Điền phản hồi thật + mã P0x]` | `[P0/P1/P2]` | `[Mô tả cải tiến thật đã làm]` | `[File + Commit + Test]` | `[Đã hoàn thành]` |

---

## 5. Bài học rút ra & Hướng phát triển tiếp theo

- `[Tóm tắt 2–3 bài học lớn nhất từ phản hồi thật của ≥ 5 người dùng]`
- `[Liệt kê các hạng mục chưa kịp làm trong sprint này nhưng đưa vào backlog giai đoạn sau, ví dụ: tích hợp kho tài liệu thật của trường, bật mô hình AI thực thay cho chế độ bản mẫu, đo độ trễ trên kho lớn...]`
