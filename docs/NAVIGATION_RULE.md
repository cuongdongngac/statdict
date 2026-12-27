# RULE — Ghim thanh điều hướng + cụm tra từ (VitePress)

Rule giao diện dùng chung cho các web từ điển song ngữ.

## 1. Nguyên tắc tầng (z-index)

- Nav của VitePress (`.VPNav`) luôn ở tầng cao nhất, `position: fixed`, không bị thanh tìm kiếm đè.
- Thanh tìm kiếm (`.dict-topbar`: ô nhập từ + dải chữ cái A–Z) ghim ngay dưới Nav bằng `position: sticky; top: var(--vp-nav-height)`, nền đặc.
- Sidebar kết quả (`.dict-sidebar`) tách riêng bên dưới, ghim bằng `position: sticky` với `top` = chiều cao Nav + chiều cao thanh tìm kiếm (đo bằng JS, biến `--dict-topbar-h`); danh sách kết quả cuộn độc lập bên trong. Khung đọc bên phải cuộn theo trang. Không dùng `position: fixed` (tránh lệch trên mobile khi thanh địa chỉ co giãn).

## 2. Bố cục

- Nội dung full-bleed hết màn hình (bỏ mọi `max-width` của `.container`/`.content`/`.content-container`), desktop lẫn mobile; ẩn `outline` trang tra từ.
- Thanh tìm kiếm full-width ghim trên cùng; bên dưới chia 2 cột: sidebar kết quả trái (~320px, chỉ danh sách + dòng đếm) và khung đọc phải.
- Nút gạt `VI | <SRC>` (vd `VI | EN`, `VI | RU`) chỉ có **một chỗ duy nhất** trên thanh Nav (slot `nav-bar-content-after`), không đặt thêm cạnh ô tìm kiếm. Nút này chỉ định hướng hiển thị và chiều tìm kiếm chính. Khi gạt phải giữ nguyên mục đang đọc và vị trí cuộn trang.
- Không bật ô tìm kiếm mặc định của VitePress (`themeConfig.search`) vì chỉ tìm được trang tĩnh, dễ gây nhầm với ô tra từ điển `DictSearch`.
- Dải chữ cái một hàng cuộn ngang trên desktop (giữ chiều cao thanh tìm kiếm ổn định); mobile cho xuống hàng. Với cặp ngôn ngữ khác hệ chữ (ví dụ Nga–Việt: Cyrillic + Latin), `letterBandMode: "auto"` tự động hiển thị **2 dải chữ cái tách biệt** gắn nhãn `VI` và `RU` để duyệt độc lập cả hai bảng chữ cái (lưu trạng thái URL `?l=&ls=`).
- Mobile (`<=900px`) là app shell: `.dict` cao đúng `100dvh` trừ Nav, trang tổng không cuộn; hero gọn (ẩn tagline), thanh tìm kiếm + sidebar kết quả (tối đa 38%) + khung đọc chia nhau chiều cao, mỗi khung cuộn riêng (`overscroll-behavior: contain`); trang hướng dẫn vẫn cuộn thường. Tắt pager (`prev/next: false`) để shell vừa khít.
- Chống tràn màn hình hẹp: từ dài trong kết quả và bài đọc được ngắt (`overflow-wrap`), công thức KaTeX khối và bảng Markdown cuộn ngang trong khung.

## 3. Hành vi

- Gõ là lọc ngay; Enter nhảy tới mục đầu tiên (hoặc mục đang chọn); Esc xóa ô nhập; mũi tên lên/xuống di chuyển giữa các kết quả.
- URL `?q=`, `?l=` và `?id=` phản ánh trạng thái tra cứu, chia sẻ được; tải lại trang giữ nguyên kết quả.
- Nhấp đúp vào khối bài đọc (hoặc bấm nút `+EN/+VI`) mở ngôn ngữ thứ hai ngay dưới mục từ đang đọc.
