# Thư mục nguồn Docling (`source/`)

Đặt dữ liệu kết xuất từ **Docling** vào thư mục này trước khi chạy pipeline:

1. File Markdown chính (ví dụ `source/book.md`) — khai báo đường dẫn trong `dict.config.json` → `source.markdownFile`.
2. Thư mục ảnh kết xuất từ Docling (ví dụ `source/images/` hoặc `source/<book>_artifacts/`) — nếu Docling xuất ảnh dạng file rời.
   - Nếu Docling xuất ảnh dạng base64 nhúng thẳng (`data:image/png;base64,...`), pipeline cũng tự động giải mã và lưu thành file trong `site/public/img/`.
   - **Khuyến nghị khi chạy Docling**: xuất ảnh dạng file rời (`--image-export-mode referenced`) hoặc nhúng (`embedded`) thay vì `placeholder` (`<!-- image -->`), để không mất hình vẽ/biểu đồ trong sách.

File `sample.md` và `images/sample-curve.svg` đi kèm chỉ để kiểm thử nhanh template; khi làm từ điển thật, hãy thay bằng file `.md` của sách mới và cập nhật `dict.config.json`.
