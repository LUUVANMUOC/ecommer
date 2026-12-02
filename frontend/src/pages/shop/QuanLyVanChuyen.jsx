import { useState, useEffect, useContext, useCallback } from "react";
import { AuthContext } from "../../contexts/AuthContext";
import vanChuyenShopService from "../../services/gianhang/vanChuyenShopService";
import ToastNotification from "../../components/common/Crud/ToastNotification";
import Avatar from "../../components/common/Avatar";

const QuanLyVanChuyen = () => {
  const { user } = useContext(AuthContext);
  // Lấy mã gian hàng từ AuthContext (tùy thuộc vào key bạn lưu lúc login)
  const gh_ma = user?.gh_ma || user?.GH_Ma || user?.id;

  const [allDVVC, setAllDVVC] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [toast, setToast] = useState({
    show: false,
    message: "",
    type: "success",
  });
  const showToast = (message, type = "success") => {
    setToast({ show: true, message, type });
    setTimeout(
      () => setToast({ show: false, message: "", type: "success" }),
      3000,
    );
  };

  const fetchSettings = useCallback(async () => {
    if (!gh_ma) {
      setLoading(false);
      return;
    }
    try {
      const res = await vanChuyenShopService.getSettings(gh_ma);
      setAllDVVC(res.data.allDVVC);
      setSelectedIds(res.data.selectedIds);
    } catch (err) {
      showToast("Lỗi tải cấu hình vận chuyển", "error");
    } finally {
      setLoading(false);
    }
  }, [gh_ma]);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const handleToggleDVVC = (dvvc) => {
    // Mỗi shop chỉ chọn 1 ĐVVC (ràng buộc UNIQUE(gh_ma) ở DB).
    // Bấm lại đúng ĐVVC đang chọn = bỏ chọn.
    if (dvvc.khaDung === false) {
      showToast(
        dvvc.lyDoKhongDung ||
          "Đơn vị vận chuyển này chưa phục vụ được địa chỉ của shop.",
        "error",
      );
      return;
    }
    setSelectedIds((prev) =>
      prev.includes(dvvc.DVVC_Ma) ? [] : [dvvc.DVVC_Ma],
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await vanChuyenShopService.updateSettings(gh_ma, selectedIds);
      showToast("Lưu cấu hình thành công!");
      // Tải lại để cờ khaDung/selectedIds khớp dữ liệu vừa ghi
      await fetchSettings();
    } catch (err) {
      showToast(err.response?.data?.message || "Lỗi khi lưu!", "error");
    } finally {
      setSaving(false);
    }
  };

  // ĐVVC đang chọn mà không còn phục vụ được xã của shop (ví dụ ĐVVC xoá kho,
  // hoặc shop đổi địa chỉ sang xã khác). Phải cảnh báo rõ vì đơn sẽ không có
  // kho nào đến lấy nếu để nguyên.
  const dvvcDangChonKhongDung = allDVVC.find(
    (d) => selectedIds.includes(d.DVVC_Ma) && d.khaDung === false,
  );

  if (loading)
    return (
      <div className="p-10 text-center font-medium text-gray-500">
        Đang tải...
      </div>
    );

  return (
    <div className="p-6 bg-[#F8FAFC] min-h-screen">
      <div className="max-w-5xl mx-auto">
        <div className="flex justify-between items-center mb-6">
          <div>
            <h2 className="text-2xl font-bold text-[#0F172A]">
              Đơn Vị Vận Chuyển
            </h2>
            <p className="text-sm text-[#64748B] mt-1">
              Chọn 1 đối tác vận chuyển cho gian hàng. Chỉ những đơn vị đã có
              kho tại khu vực của shop mới lấy được hàng.
            </p>
          </div>
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-6 py-2.5 bg-[#2563EB] text-white rounded-xl font-bold shadow-sm hover:bg-[#1D4ED8] transition-colors flex items-center gap-2"
          >
            {saving ? (
              <>
                <span className="material-symbols-outlined animate-spin text-[20px]">
                  progress_activity
                </span>{" "}
                Đang lưu...
              </>
            ) : (
              <>
                <span className="material-symbols-outlined text-[20px]">
                  save
                </span>{" "}
                Lưu Thay Đổi
              </>
            )}
          </button>
        </div>

        {dvvcDangChonKhongDung && (
          <div className="mb-5 rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 flex items-start gap-3">
            <span className="material-symbols-outlined text-amber-600">
              warning
            </span>
            <div className="text-sm text-amber-800">
              <p className="font-bold">
                Đơn vị vận chuyển đang chọn không còn lấy được hàng của shop
              </p>
              <p className="mt-1">
                {dvvcDangChonKhongDung.DVVC_Ten}:{" "}
                {dvvcDangChonKhongDung.lyDoKhongDung ||
                  "chưa có kho tại xã lấy hàng của shop."}{" "}
                Đơn mới sẽ không có kho nào đến lấy cho tới khi bạn chọn đơn
                vị khác.
              </p>
            </div>
          </div>
        )}

        <div
          role="radiogroup"
          aria-label="Chọn đơn vị vận chuyển"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5"
        >
          {allDVVC.map((dvvc) => {
            const isSelected = selectedIds.includes(dvvc.DVVC_Ma);
            const khongDungDuoc = dvvc.khaDung === false;
            return (
              <div
                key={dvvc.DVVC_Ma}
                role="radio"
                aria-checked={isSelected}
                aria-disabled={khongDungDuoc}
                tabIndex={0}
                onClick={() => handleToggleDVVC(dvvc)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleToggleDVVC(dvvc);
                  }
                }}
                title={khongDungDuoc ? dvvc.lyDoKhongDung || "" : undefined}
                className={`relative bg-white rounded-2xl p-5 border-2 transition-all duration-200 flex flex-col items-center text-center outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${
                  khongDungDuoc
                    ? "border-dashed border-[#E2E8F0] opacity-60 cursor-not-allowed"
                    : isSelected
                      ? "border-[#2563EB] shadow-md bg-blue-50/30 cursor-pointer"
                      : "border-[#E2E8F0] hover:border-[#2563EB]/50 shadow-sm cursor-pointer"
                }`}
              >
                {/* Dấu check góc trên bên phải: chỉ chọn được 1 nên dùng radio */}
                <div
                  className={`absolute top-3 right-3 w-6 h-6 rounded-full flex items-center justify-center transition-colors ${
                    isSelected
                      ? "bg-[#2563EB] text-white"
                      : "border-2 border-[#E2E8F0] text-transparent"
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">
                    check
                  </span>
                </div>

                {/* Logo ĐVVC */}
                <div className="w-20 h-20 rounded-full border border-[#E2E8F0] overflow-hidden bg-white mb-4 p-1">
                  <Avatar
                    src={dvvc.DVVC_HinhAnh}
                    role="dvvc"
                    name={dvvc.DVVC_Ten}
                    className="w-full h-full object-cover rounded-full"
                  />
                </div>

                <h3 className="font-bold text-[#0F172A] text-lg mb-2">
                  {dvvc.DVVC_Ten}
                </h3>
                <p className="text-sm text-[#64748B] line-clamp-2">
                  {dvvc.DVVC_MoTa ||
                    "Đối tác vận chuyển uy tín, giao hàng nhanh chóng."}
                </p>

                {khongDungDuoc && (
                  <p className="mt-3 text-xs font-semibold text-amber-600 flex items-center gap-1">
                    <span className="material-symbols-outlined text-[16px]">
                      warning
                    </span>
                    {dvvc.lyDoKhongDung || "Chưa phục vụ khu vực của shop"}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {allDVVC.length === 0 && (
          <div className="text-center py-10 text-[#64748B] bg-white rounded-2xl border border-dashed border-[#E2E8F0]">
            Hiện tại hệ thống chưa có Đơn vị vận chuyển nào.
          </div>
        )}
      </div>
      <ToastNotification toast={toast} />
    </div>
  );
};

export default QuanLyVanChuyen;
