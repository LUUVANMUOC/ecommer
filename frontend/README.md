# Frontend (React + Vite)

## Cấu hình địa chỉ backend

Toàn bộ địa chỉ backend nằm ở **một chỗ duy nhất**: `src/config/env.js`.
Không file nào khác được đọc `import.meta.env` trực tiếp.

### Biến môi trường

Chỉ cần **một** biến: `VITE_BACKEND_URL` — địa chỉ **gốc** của backend, **không** kèm `/api`.

```bash
# frontend/.env  (không commit file này)
VITE_BACKEND_URL=http://localhost:8080
```

Xem mẫu tại `.env.example`.

`src/config/env.js` sẽ tự suy ra:

| Export | Giá trị | Dùng cho |
|---|---|---|
| `BACKEND_ORIGIN` | `https://...` | `<img src>`, socket, URL webhook |
| `API_URL` | `https://.../api` | axios (`axiosClient`) |

Nếu thiếu biến, app **báo lỗi ngay** thay vì âm thầm gọi `localhost`.

### Khi deploy (Vercel)

Khai `VITE_BACKEND_URL` tại **Settings → Environment Variables**, và chọn **cả ba** môi trường:

- Production
- Preview
- Development

> ⚠️ Nếu chỉ chọn Production, mọi bản **Preview** sẽ không có biến và hỏng API.

Biến `VITE_API_URL` cũ chỉ còn là đường lùi tương thích trong `env.js`; sẽ bỏ hẳn sau khi
mọi môi trường đã chuyển sang `VITE_BACKEND_URL`.

---

## Nhánh deploy

Vercel (**Production**) hiện theo dõi nhánh **`tam`**, không phải `main`.

| Nhánh | Trạng thái |
|---|---|
| `tam` | Nhánh đang deploy lên production |
| `main` | Tụt lại phía sau, **không** phải bản đang chạy |

Hệ quả: `git push origin tam` là deploy thẳng lên production, không qua bước duyệt.
Khi cần đối chiếu API với app mobile, hãy đọc code ở nhánh `tam`.
