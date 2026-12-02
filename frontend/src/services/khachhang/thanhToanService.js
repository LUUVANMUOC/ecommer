// src/services/khachhang/thanhToanService.js
import axiosClient from "../../config/axiosClient";

const thanhToanService = {
  // Trả về { ordersData, loiTheoShop }.
  //
  // Trước đây hàm này ném lỗi ở shop đầu tiên không tính được phí, khiến
  // toàn bộ trang thanh toán trắng (mất cả những shop vẫn hợp lệ). Giờ mỗi
  // shop được xử lý độc lập: shop lỗi vào `loiTheoShop` kèm lý do từ server
  // (ví dụ ĐVVC chưa có kho tại xã giao hàng), các shop khác vẫn đặt được.
  calculateShippingForShops: async (checkoutItems, selectedAddress) => {
    if (!selectedAddress || checkoutItems.length === 0) {
      return { ordersData: [], loiTheoShop: [] };
    }

    const itemsByShop = checkoutItems.reduce((acc, item) => {
      if (!acc[item.gh_ma]) acc[item.gh_ma] = [];
      acc[item.gh_ma].push(item);
      return acc;
    }, {});

    const ordersData = [];
    const loiTheoShop = [];

    for (const gh_ma of Object.keys(itemsByShop)) {
      const shopItems = itemsByShop[gh_ma];

      const itemsPayload = shopItems.map((item) => ({
        ctsp_ma: item.ctsp_ma,
        soluong: item.ctgh_soluong,
      }));

      const subTotal = shopItems.reduce(
        (sum, item) => sum + Number(item.ctsp_gianban) * item.ctgh_soluong,
        0,
      );

      try {
        const res = await axiosClient.post("/khach-hang/tinh-phi-ship", {
          gh_ma: gh_ma,
          xa_ma_nhan: selectedAddress.xa_ma,
          items: itemsPayload,
        });

        ordersData.push({
          gh_ma,
          gh_ten: shopItems[0].gh_ten,
          items: shopItems,
          subTotal,
          ...res.data, // ✅ (shippingFee, dvvc_ma, klkh_ma, dc_layhangma)
        });
      } catch (err) {
        const data = err.response?.data || {};
        loiTheoShop.push({
          gh_ma,
          gh_ten: shopItems[0].gh_ten,
          items: shopItems,
          subTotal,
          message:
            data.message || "Không tính được phí vận chuyển cho shop này.",
          code: data.code || "LOI_TINH_PHI",
          chiTiet: data.chiTiet || null,
        });
      }
    }

    return { ordersData, loiTheoShop };
  },
};

export default thanhToanService;
