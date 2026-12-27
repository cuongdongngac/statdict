# RULE — PWA tự cập nhật ngầm (không cần gỡ cài lại)

Quy chuẩn cập nhật Service Worker cho ứng dụng từ điển PWA.

## 1. Mục tiêu

Khi deploy dữ liệu từ điển hoặc bản sửa giao diện mới, máy đã cài app (Add to Home Screen) tự nhận bản mới trong nền mà không cần gỡ app cài lại, đồng thời không làm giật trang khi người dùng đang đọc.

## 2. Cơ chế 3 phần (đã tích hợp sẵn trong template)

1. **Đóng dấu `CACHE_NAME` tự động sau mỗi lần build (`site/scripts/stamp-sw.mjs`)**:
   - File nguồn `site/public/sw.js` giữ mốc `const CACHE_NAME = '<slug>-v1';` (được `npm run sync` đồng bộ theo `dict.config.json`).
   - Script `postbuild` viết đè mốc này trong `site/.vitepress/dist/sw.js` thành `<slug>-<git-hash>-<timestamp-base36>` (không làm bẩn cây git).
   - Mỗi lần deploy khác byte → trình duyệt luôn phát hiện worker mới.
2. **Worker tự kích hoạt (`site/public/sw.js`)**:
   - `install` gọi `self.skipWaiting()` sau khi precache xong.
   - `activate` xóa mọi cache cũ khác `CACHE_NAME` và gọi `self.clients.claim()`.
   - Lắng nghe message `{ type: 'SKIP_WAITING' }`.
3. **Phía web rình cập nhật ngầm (`site/.vitepress/theme/components/PwaInstall.vue`)**:
   - Gọi `SKIP_WAITING` khi phát hiện worker mới ở trạng thái `waiting` / `installed`.
   - Kiểm tra định kỳ mỗi giờ và khi tab quay lại trạng thái hiển thị (`visibilitychange`).
   - Khi `controllerchange`, chỉ `location.reload()` nếu `document.hidden === true` (không làm giật màn hình đang đọc).

## 3. Bắt buộc kiểm tra trước khi deploy

- `site/vercel.json` phải có header `Cache-Control: no-cache` cho `/sw.js`.
- Mọi URL trong mảng `PRECACHE` của `site/public/sw.js` phải tồn tại thật trong `site/.vitepress/dist/` (chỉ cần 1 URL 404 là `install` thất bại và cập nhật bị kẹt).
- Chạy `npm run build` hai lần liên tiếp: `CACHE_NAME` trong `dist/sw.js` phải khác nhau.
