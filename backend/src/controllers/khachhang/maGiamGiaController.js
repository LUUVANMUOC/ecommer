const MaGiamGiaService = require('../../services/khachhang/maGiamGiaService');
const { thongBaoLoi } = require('../../utils/loiValidation');

const MaGiamGiaController = {
  getActiveVouchers: async (req, res) => {
    try {
      const data = await MaGiamGiaService.getActiveVouchers();
      res.status(200).json(data);
    } catch (error) {
      res.status(500).json({ message: thongBaoLoi(error, 'Không tải được mã giảm giá.') });
    }
  }
};
module.exports = MaGiamGiaController;
