// src/components/common/KhoiSanPhamDon.jsx
// Danh sách sản phẩm của một đơn hàng, dùng chung cho các màn shipper.
//
// - `hienGia`: hiện đơn giá / thành tiền (dùng cho shipper lấy hàng & giao hàng)
// - `gioiHan`: số dòng tối đa, phần còn lại gộp thành "... và N sản phẩm khác"
// - `hienAnh`: hiện ảnh sản phẩm (cần dữ liệu `Image`)
import { toAssetUrl } from "../../utils/accountUtils";

const formatTien = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  return `${n.toLocaleString("vi-VN")} đ`;
};

const KhoiSanPhamDon = ({
  items = [],
  hienGia = false,
  hienAnh = false,
  gioiHan = 0,
  className = "",
}) => {
  const ds = Array.isArray(items) ? items : [];
  const soLoai = ds.length;
  const tongMon = ds.reduce((s, i) => s + Number(i.SoLuong || 0), 0);

  if (soLoai === 0) {
    return (
      <p className={`text-xs italic text-[#94A3B8] ${className}`}>
        Đơn không có sản phẩm.
      </p>
    );
  }

  const hienThi = gioiHan > 0 ? ds.slice(0, gioiHan) : ds;
  const conLai = soLoai - hienThi.length;

  return (
    <div className={className}>
      <p className="mb-1.5 text-xs font-semibold text-[#64748B]">
        Sản phẩm ({soLoai} loại • {tongMon} món):
      </p>

      <div className="space-y-1.5">
        {hienThi.map((item, idx) => (
          <div
            key={`${item.Ctsp_Ma || item.TenSanPham || "sp"}-${idx}`}
            className="flex items-start gap-2"
          >
            {hienAnh &&
              (item.Image ? (
                <img
                  src={toAssetUrl(item.Image)}
                  alt={item.TenSanPham || "Sản phẩm"}
                  className="h-10 w-10 shrink-0 rounded-lg border border-[#E2E8F0] object-cover"
                  loading="lazy"
                />
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F1F5F9] text-[#94A3B8]">
                  <span className="material-symbols-outlined text-[18px]">
                    image
                  </span>
                </div>
              ))}

            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold leading-5 text-[#0F172A]">
                {item.TenSanPham || "—"}
              </p>
              {item.TenPhanLoai && (
                <p className="text-[11px] leading-4 text-[#64748B]">
                  {item.TenPhanLoai}
                </p>
              )}
              <p className="text-[11px] text-[#64748B]">
                {hienGia && item.DonGia != null ? (
                  <>
                    {item.SoLuong} × {formatTien(item.DonGia)}
                  </>
                ) : (
                  <>Số lượng: {item.SoLuong}</>
                )}
              </p>
            </div>

            {hienGia && item.ThanhTien != null && (
              <p className="shrink-0 text-xs font-bold text-[#DC2626]">
                {formatTien(item.ThanhTien)}
              </p>
            )}
          </div>
        ))}
      </div>

      {conLai > 0 && (
        <p className="mt-1 text-[11px] italic text-[#94A3B8]">
          ... và {conLai} sản phẩm khác
        </p>
      )}
    </div>
  );
};

export default KhoiSanPhamDon;
