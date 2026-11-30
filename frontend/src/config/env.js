// frontend/src/config/env.js
//
// NGUỒN CẤU HÌNH DUY NHẤT cho địa chỉ backend.
// Mọi file khác KHÔNG được đọc import.meta.env trực tiếp nữa — hãy import từ đây.
//
// Chỉ cần khai MỘT biến: VITE_BACKEND_URL (địa chỉ gốc, KHÔNG kèm /api).
//   - Khi chạy trên máy:  đặt trong frontend/.env   (xem frontend/.env.example)
//   - Khi chạy trên Vercel: Settings → Environment Variables,
//     chọn CẢ Production + Preview + Development.
//
// VITE_API_URL chỉ còn là đường lùi tương thích cho bản deploy cũ; sẽ bỏ hẳn sau.

const rawOrigin = (
  import.meta.env.VITE_BACKEND_URL ||
  import.meta.env.VITE_API_URL ||
  ""
).trim();

if (!rawOrigin) {
  throw new Error(
    "[env] Thiếu biến VITE_BACKEND_URL. " +
      "Xem frontend/.env.example để biết cách khai báo (local) " +
      "hoặc Vercel → Settings → Environment Variables (deploy).",
  );
}

// Chuẩn hoá: bỏ "/" ở cuối, và cắt "/api" nếu ai đó lỡ khai kèm,
// để không bao giờ sinh ra địa chỉ dạng ".../api/api".
export const BACKEND_ORIGIN = rawOrigin
  .replace(/\/+$/, "")
  .replace(/\/api$/, "");

// Địa chỉ gốc + "/api" — dùng cho axios (axiosClient).
export const API_URL = `${BACKEND_ORIGIN}/api`;
