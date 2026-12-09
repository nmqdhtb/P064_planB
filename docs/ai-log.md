# AI Log cho P064_planB

Bộ ghi log được cài theo `P-064/.agents/rules/ai-log-hook.md`, dùng các script có sẵn từ dự án P-064. Không sao chép thông tin xác thực hay dữ liệu log của dự án đó.

## Kích hoạt trên Codex

Cấu hình ở `.codex/hooks.json` đăng ký `UserPromptSubmit` và `Stop`. Lệnh luôn chuyển về thư mục Git gốc, kể cả khi chat mở trong `trithuc/`. Python từ 3.11 trở lên là đủ cho phần ghi log.

Mở **Settings → Hooks** hoặc **Review hooks** trong Codex để xem và tin cậy hai hook `log-prompt`, `log-stop`, sau đó mở lại workspace/chat. Đây là bước duyệt của Codex trước khi hook dự án tự chạy; việc kiểm tra script riêng chưa xác nhận được sự kiện tự động từ ứng dụng.

Khi được gọi, hook ghi prompt, thông tin model, phiên làm việc và Git vào `.ai-log/session.jsonl`. Hook kết thúc có thể bổ sung sự kiện từ transcript của chính phiên đó. Không tự tạo log bằng cách tóm tắt công việc; không chỉnh sửa hoặc xóa log đang có.

## Git pre-push

Đã cài `.git/hooks/pre-push` bằng lệnh:

```sh
bash scripts/setup_hooks.sh
```

Trong một lần push sau này, hook quét bù các transcript thuộc repository rồi chạy `scripts/submit_log.py`. Nếu không có `AI_LOG_SERVER`, phần gửi sẽ bỏ qua và giữ log trên máy. Không cần thực hiện push để kiểm tra cài đặt.

Để bật gửi, điền cấu hình riêng của dự án vào `.env` tại thư mục gốc hoặc biến môi trường:

```dotenv
AI_LOG_SERVER=
AI_LOG_API_KEY=
```

Hướng dẫn chương trình P-064 sử dụng `https://ai-logs.note.transformerlabs.ai/api/ingest`. Cần dùng API key do dashboard cấp và xác nhận dashboard nhận repository `P064_planB`; không dùng lại khóa của dự án khác hoặc đổi Git origin để khớp tên. `python-dotenv` là phụ thuộc tùy chọn để đọc `.env`; nếu không có, xuất hai biến môi trường trước khi push.

Log, archive, tệp khóa, cache model và `.env` được loại khỏi Git; chỉ `.ai-log/.gitkeep` được theo dõi.

## Kiểm tra đã thực hiện

- Hai lệnh hook chạy được khi bắt đầu từ `trithuc/`, trả về JSON `{}` hợp lệ.
- Mười sự kiện giả lập, gồm prompt tiếng Việt và sự kiện kết thúc, ghi đủ khi bốn tiến trình chạy đồng thời.
- Dùng `AI_LOG_DIR` trong thư mục tạm; không thu thập lịch sử thật, không tạo log giả trong hàng đợi thật, không gửi dữ liệu ra máy chủ.
- Cú pháp Python, shell và quyền thực thi Git pre-push hợp lệ.

Xem thêm tài liệu Codex: https://learn.chatgpt.com/docs/hooks.
