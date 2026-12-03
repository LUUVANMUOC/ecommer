const DatHangService = require('../../services/khachhang/datHangService');
const ThongBaoDonHang = require('../../services/thongbao/thongBaoDonHang');
const { thongBaoLoi } = require('../../utils/loiValidation');

const DatHangController = {
  createOrder: async (req, res) => {
    try {
      const payload = req.body;
      if (!payload.kh_ma || !payload.ttnh_ma || !payload.orders || payload.orders.length === 0) {
        return res.status(400).json({ message: "Thiếu thông tin đặt hàng." });
      }

      const result = await DatHangService.createOrder(payload);

      // Đơn đã COMMIT xong mới báo shop, lỗi thông báo không làm hỏng đơn
      try {
        await ThongBaoDonHang.guiShopMoi({
          dm_ma: result.dm_ma,
          shops: result.shops || [],
        });
      } catch (thongBaoError) {
        console.error('❌ Lỗi gửi thông báo đơn mới cho shop:', thongBaoError.message);
      }

      res.status(201).json(result);
    } catch (error) {
      // Lỗi nghiệp vụ (không phủ xã / dữ liệu đã đổi / hết hàng) phải trả
      // đúng mã để frontend hiển thị lý do cho khách, không phải 500.
      if (error.status && error.code) {
        return res.status(error.status).json({
          message: error.message,
          code: error.code,
          chiTiet: error.chiTiet || null,
        });
      }
      res.status(500).json({ message: thongBaoLoi(error, 'Không đặt được đơn hàng. Vui lòng thử lại.') });
    }
  }
};

module.exports = DatHangController;