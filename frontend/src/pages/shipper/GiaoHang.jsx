import { useState, useEffect, useContext } from "react";
import { AuthContext } from "../../contexts/AuthContext";
import giaoHangService from "../../services/shipper/giaoHangService";
import ToastNotification from "../../components/common/Crud/ToastNotification";
import DateGroupedList from "../../components/common/DateGroupedList";
import KhoiSanPhamDon from "../../components/common/KhoiSanPhamDon";
import { formatVND } from "../../components/shop/SanPhamShared";
import { toAssetUrl } from "../../utils/accountUtils";
import LoTrinhVanChuyen, {
  diemKhachTuDuLieu,
  diemKhoTuDuLieu,
} from "../../components/common/LoTrinhVanChuyen";

const telHref = (sdt) => `tel:${String(sdt || "").replace(/\s+/g, "")}`;

const formatDateTime = (value) => {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("vi-VN");
};

// Dòng thông tin nhãn — giá trị, dùng trong modal xác nhận
const InfoRow = ({ icon, label, children, strong = false }) => (
  <div className="flex items-start gap-2.5 py-1.5">
    <span className="material-symbols-outlined mt-0.5 text-[18px] text-[#94A3B8]">
      {icon}
    </span>
    <div className="min-w-0">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#94A3B8]">
        {label}
      </p>
      <div
        className={`break-words text-sm ${
          strong ? "font-bold text-[#0F172A]" : "text-[#334155]"
        }`}
      >
        {children || "—"}
      </div>
    </div>
  </div>
);

// Khối thông tin khách nhận hàng, dùng chung cho card và modal
const ThongTinKhach = ({ order, compact = false }) => {
  const daThanhToan = !!order.TrangThaiThanhToan;

  return (
    <div className={compact ? "space-y-1" : "space-y-1.5"}>
      <p className="text-sm">
        <b className="text-[#334155]">Khách:</b> {order.TenKhach || "—"}
        {order.SdtKhach && (
          <>
            {" — "}
            <a
              href={telHref(order.SdtKhach)}
              className="font-semibold text-[#2563EB] hover:underline"
            >
              {order.SdtKhach}
            </a>
          </>
        )}
      </p>
      {!compact && (
        <p className="text-sm text-[#64748B]">
          <b>Địa chỉ giao:</b> {order.DiaChiGiao || "—"}
        </p>
      )}
      <p className="text-sm">
        <b className="text-[#334155]">
          {daThanhToan ? "Đã thanh toán" : "Thu hộ (COD)"}:
        </b>{" "}
        <span className="font-bold text-[#DC2626]">
          {formatVND(order.TongTien)}
        </span>
      </p>
      {!daThanhToan && (
        <p className="text-[11px] font-semibold text-amber-600">
          Chưa thanh toán — thu tiền khi giao
        </p>
      )}
      {order.GhiChuKhach && (
        <p className="text-xs italic text-orange-500">
          Ghi chú khách: {order.GhiChuKhach}
        </p>
      )}
    </div>
  );
};


const GiaoHang = () => {
  const { user } = useContext(AuthContext);
  const shipper_ma = user?.shipper_ma;

  const [activeTab, setActiveTab] = useState("processing");
  const [orders, setOrders] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  // Modal state
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [modalPhoto, setModalPhoto] = useState(null);
  const [modalNote, setModalNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [toast, setToast] = useState({
    show: false,
    message: "",
    type: "success",
  });
  const showToast = (m, t = "success") => {
    setToast({ show: true, message: m, type: t });
    setTimeout(() => setToast((p) => ({ ...p, show: false })), 3000);
  };

  const fetchData = async () => {
    if (!shipper_ma) return;
    setLoading(true);
    try {
      if (activeTab === "processing") {
        const res = await giaoHangService.getDonCanGiao(shipper_ma);
        setOrders(res.data);
      } else {
        const res = await giaoHangService.getLichSu(shipper_ma);
        setHistory(res.data);
      }
    } catch (err) {
      showToast("Lỗi tải danh sách đơn", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [shipper_ma, activeTab]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!modalPhoto) return showToast("Vui lòng chọn ảnh giao hàng!", "error");

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("hinhanh", modalPhoto);
      if (modalNote) fd.append("ghichu", modalNote);

      await giaoHangService.giaoHang(selectedOrder.DTS_Ma, shipper_ma, fd);
      showToast("Giao hàng thành công!");
      setSelectedOrder(null);
      setModalPhoto(null);
      setModalNote("");
      fetchData();
    } catch (err) {
      showToast(err.response?.data?.message || "Lỗi giao hàng", "error");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-6 bg-[#F8FAFC] min-h-screen">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-[#0F172A]">Quản Lý Giao Hàng</h1>
        <p className="text-sm text-[#64748B] mt-1">
          Đơn hàng giao từ kho đến tay khách hàng (chặng LSP03)
        </p>
      </div>

      {/* TABS */}
      <div className="flex border-b border-gray-200 mb-6 bg-white rounded-xl shadow-sm overflow-hidden">
        <button
          onClick={() => setActiveTab("processing")}
          className={`flex-1 py-3 text-center font-bold text-sm transition-colors ${
            activeTab === "processing"
              ? "bg-blue-50 text-blue-700 border-b-2 border-[#2563eb]"
              : "text-gray-500 hover:bg-gray-50"
          }`}
        >
          Đơn cần giao
        </button>
        <button
          onClick={() => setActiveTab("history")}
          className={`flex-1 py-3 text-center font-bold text-sm transition-colors ${
            activeTab === "history"
              ? "bg-blue-50 text-blue-700 border-b-2 border-[#2563eb]"
              : "text-gray-500 hover:bg-gray-50"
          }`}
        >
          Lịch sử đã giao
        </button>
      </div>

      {loading ? (
        <div className="p-10 text-center font-medium text-gray-500">
          Đang tải...
        </div>
      ) : activeTab === "processing" ? (
        /* --- TAB ĐƠN CẦN GIAO --- */
        orders.length === 0 ? (
          <div className="text-center py-20 bg-white rounded-2xl border border-dashed border-[#E2E8F0]">
            <span className="material-symbols-outlined text-6xl text-gray-300 mb-4">
              delivery_dining
            </span>
            <p className="text-lg font-bold text-gray-700">
              Không có đơn nào cần giao.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {orders.map((o) => (
              <div
                key={o.DTS_Ma}
                className="bg-white rounded-2xl shadow-sm border border-[#E2E8F0] p-5 flex flex-col"
              >
                <div className="flex justify-between items-center mb-3 border-b pb-2">
                  <span className="font-bold text-[#2563eb]">{o.DTS_Ma}</span>
                  <span className="text-xs bg-blue-50 text-blue-600 px-2 py-1 rounded font-bold">
                    Chờ giao
                  </span>
                </div>
                <div className="space-y-2 text-sm flex-1">
                  <LoTrinhVanChuyen
                    nhan="Chặng giao hàng (LSP03)"
                    tu={diemKhoTuDuLieu(o, "Kho_")}
                    den={diemKhachTuDuLieu(o)}
                  />

                  <p className="text-xs text-[#64748B]">
                    <b>Shop:</b> {o.TenShop || "—"}
                  </p>
                  <p className="text-xs text-[#64748B]">
                    <b>Lập ngày:</b> {formatDateTime(o.NgayLap)}
                  </p>

                  <ThongTinKhach order={o} />

                  <KhoiSanPhamDon
                    items={o.items}
                    hienAnh
                    hienGia
                    gioiHan={3}
                    className="mt-3 border-t border-[#F1F5F9] pt-3"
                  />
                </div>
                <div className="mt-4 pt-4 border-t border-[#F1F5F9]">
                  <button
                    onClick={() => setSelectedOrder(o)}
                    className="w-full py-2.5 bg-[#2563eb] text-white rounded-xl font-bold hover:bg-blue-700 flex items-center justify-center gap-2"
                  >
                    <span className="material-symbols-outlined text-[20px]">
                      check_circle
                    </span>{" "}
                    Giao Thành Công
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        /* --- TAB LỊCH SỬ --- */
        <DateGroupedList
          items={history}
          dateField="ThoiGian"
          renderItem={(item) => (
            <div
              key={item.DTS_Ma}
              className="flex items-center justify-between p-4 bg-white border border-gray-100 rounded-lg hover:shadow-md transition-shadow"
            >
              <div className="flex items-center gap-4">
                {item.HinhAnh ? (
                  <img
                    src={toAssetUrl(item.HinhAnh)}
                    alt="Minh chứng"
                    className="w-14 h-14 rounded-lg object-cover border border-gray-200"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600">
                    <span className="material-symbols-outlined">image</span>
                  </div>
                )}
                <div className="min-w-0">
                  <p className="font-bold text-[#0F172A]">Đơn: {item.DTS_Ma}</p>
                  <p className="text-sm text-gray-500">
                    Khách: {item.TenKhach || "—"}
                    {item.SdtKhach ? ` • ${item.SdtKhach}` : ""}
                  </p>
                  <p className="text-xs text-gray-500">
                    Shop: {item.TenShop || "—"} • Lập:{" "}
                    {formatDateTime(item.NgayLap)}
                  </p>
                  <p className="text-xs font-semibold text-blue-700 mt-0.5">
                    {item.Kho_Ten || "—"} → {item.TenKhach || "Khách"}
                  </p>
                  <p className="text-xs text-gray-400 truncate max-w-md">
                    Giao: {item.DiaChiGiao || "—"}
                  </p>
                  {Array.isArray(item.items) && item.items.length > 0 && (
                    <p className="text-xs text-gray-400 truncate max-w-md">
                      SP:{" "}
                      {item.items
                        .map((s) => `${s.TenSanPham} ×${s.SoLuong}`)
                        .join(", ")}
                    </p>
                  )}
                </div>
              </div>
              <div className="text-right shrink-0">
                <span className="text-xs font-bold text-blue-600 bg-blue-50 px-2 py-1 rounded">
                  Đã giao
                </span>
                <p className="text-xs font-semibold text-gray-600 mt-1">
                  {formatVND(item.TongTien)}
                </p>
                <p className="text-xs text-gray-400 mt-1">
                  {new Date(item.ThoiGian).toLocaleTimeString("vi-VN")}
                </p>
              </div>
            </div>
          )}
        />
      )}

      {/* MODAL XÁC NHẬN GIAO HÀNG (Giữ nguyên) */}
      {selectedOrder && (
        <div className="fixed inset-0 bg-black/50 z-[9999] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-2xl overflow-hidden shadow-xl">
            <div className="p-6 border-b border-[#E2E8F0] flex justify-between items-center">
              <h3 className="text-xl font-bold text-[#0F172A]">
                Xác Nhận Giao Hàng
              </h3>
              <button
                onClick={() => setSelectedOrder(null)}
                className="text-gray-400 hover:text-red-500"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              <LoTrinhVanChuyen
                nhan="Chặng giao hàng (LSP03)"
                tu={diemKhoTuDuLieu(selectedOrder, "Kho_")}
                den={diemKhachTuDuLieu(selectedOrder)}
              />

              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                <InfoRow icon="person_pin_circle" label="Người nhận" strong>
                  {selectedOrder.TenKhach}
                </InfoRow>
                <InfoRow icon="call" label="Số điện thoại">
                  {selectedOrder.SdtKhach ? (
                    <a
                      href={telHref(selectedOrder.SdtKhach)}
                      className="font-semibold text-[#2563EB] hover:underline"
                    >
                      {selectedOrder.SdtKhach}
                    </a>
                  ) : (
                    "—"
                  )}
                </InfoRow>
                <InfoRow icon="home_pin" label="Địa chỉ giao" strong>
                  {selectedOrder.DiaChiGiao}
                </InfoRow>
                <InfoRow icon="storefront" label="Shop">
                  {selectedOrder.TenShop}
                </InfoRow>
                <InfoRow icon="event" label="Lập ngày">
                  {formatDateTime(selectedOrder.NgayLap)}
                </InfoRow>
                {selectedOrder.GhiChuKhach && (
                  <InfoRow icon="sticky_note_2" label="Ghi chú của khách">
                    {selectedOrder.GhiChuKhach}
                  </InfoRow>
                )}
              </div>

              <KhoiSanPhamDon
                items={selectedOrder.items}
                hienAnh
                hienGia
                className="rounded-xl border border-[#E2E8F0] bg-white p-3"
              />

              <div className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-white px-3 py-2.5">
                <span className="text-sm text-[#64748B]">Tiền hàng</span>
                <span className="text-sm font-semibold text-[#334155]">
                  {formatVND(selectedOrder.TongTienHang)}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-white px-3 py-2.5">
                <span className="text-sm text-[#64748B]">Phí vận chuyển</span>
                <span className="text-sm font-semibold text-[#334155]">
                  {formatVND(selectedOrder.TienVanChuyen)}
                </span>
              </div>
              <div
                className={`flex items-center justify-between rounded-xl border px-3 py-3 ${
                  selectedOrder.TrangThaiThanhToan
                    ? "border-green-200 bg-green-50"
                    : "border-red-200 bg-red-50"
                }`}
              >
                <span className="text-sm font-bold text-[#0F172A]">
                  {selectedOrder.TrangThaiThanhToan
                    ? "Khách đã thanh toán"
                    : "Thu hộ khi giao (COD)"}
                </span>
                <span className="text-lg font-bold text-[#DC2626]">
                  {formatVND(selectedOrder.TongTien)}
                </span>
              </div>

              <div>
                <label className="block text-sm font-semibold mb-1">
                  Ảnh minh chứng <span className="text-red-500">*</span>
                </label>
                <input
                  type="file"
                  accept="image/*"
                  required
                  onChange={(e) => setModalPhoto(e.target.files[0])}
                  className="w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-blue-50 file:text-[#2563eb] file:font-semibold"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold mb-1">
                  Ghi chú
                </label>
                <textarea
                  rows={3}
                  value={modalNote}
                  onChange={(e) => setModalNote(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-[#E2E8F0] outline-none focus:border-[#2563eb] resize-none"
                  placeholder="VD: Khách đã nhận hàng..."
                />
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t">
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="px-6 py-2.5 rounded-xl font-semibold text-[#64748B] hover:bg-gray-100"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-8 py-2.5 bg-[#2563eb] text-white rounded-xl font-bold hover:bg-blue-700 disabled:bg-gray-400"
                >
                  {submitting ? "Đang xử lý..." : "Xác Nhận"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ToastNotification toast={toast} />
    </div>
  );
};

export default GiaoHang;
