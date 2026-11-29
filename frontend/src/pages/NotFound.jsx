// src/pages/NotFound.jsx
import { Link } from "react-router-dom";

/**
 * Trang 404 dùng chung.
 * - `homeTo` / `homeLabel`: nơi quay về + nhãn. Mặc định về trang chủ bán hàng,
 *   vì NotFound còn được dùng cho khu vực khách hàng (/khach-hang/*) chứ không
 *   chỉ riêng admin như trước.
 */
const NotFound = ({
  homeTo = "/",
  homeLabel = "Về trang chủ",
  title = "Trang không tồn tại!",
  description = "Đường dẫn bạn truy cập không hợp lệ hoặc đã bị gỡ bỏ.",
}) => {
  return (
    <div style={{ textAlign: "center", marginTop: "100px" }}>
      <h1 style={{ fontSize: "72px", margin: 0, color: "#d9534f" }}>404</h1>
      <h2>{title}</h2>
      <p>{description}</p>
      <Link
        to={homeTo}
        style={{ color: "blue", textDecoration: "underline" }}
      >
        {homeLabel}
      </Link>
    </div>
  );
};

// QUAN TRỌNG: Phải có dòng này
export default NotFound;
