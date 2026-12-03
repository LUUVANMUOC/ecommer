const TrangThaiDonHangModel = require('../../models/san/trangThaiDonHangModel');
const { thongBaoLoi } = require('../../utils/loiValidation');

const TrangThaiDonHangController = {
  getAll: async (req, res) => {
    try {
      const data = await TrangThaiDonHangModel.getAll();
      res.status(200).json(data);
    } catch (error) {
      res.status(500).json({ message: thongBaoLoi(error, 'Không tải được danh sách trạng thái đơn hàng.') });
    }
  }
};

module.exports = TrangThaiDonHangController;
