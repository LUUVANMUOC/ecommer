const MaGiamGiaVanChuyenService = require('../../services/khachhang/maGiamGiaVanChuyenService');
const { thongBaoLoi } = require('../../utils/loiValidation');

const MaGiamGiaVanChuyenController = {
  getActiveVouchers: async (req, res) => {
    try {
      const data = await MaGiamGiaVanChuyenService.getActiveVouchers();
      res.status(200).json(data);
    } catch (error) {
      res.status(500).json({ message: thongBaoLoi(error, 'Không tải được mã giảm giá vận chuyển.') });
    }
  }
};
module.exports = MaGiamGiaVanChuyenController;
