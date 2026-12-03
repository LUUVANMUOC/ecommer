const ThuTienShipperService = require('../../services/quanlykho/thuTienShipperService');
const { thongBaoLoi } = require('../../utils/loiValidation');

const ThuTienShipperController = {
  getDonChuaNop: async (req, res) => {
    try {
      const data = await ThuTienShipperService.getDonChuaNop(req.params.kho_ma);
      res.status(200).json(data);
    } catch (error) { res.status(500).json({ message: thongBaoLoi(error, 'Không tải được danh sách đơn chưa nộp tiền.') }); }
  },
  xacNhanThuTien: async (req, res) => {
    try {
      const { ds_dts_ma } = req.body;
      await ThuTienShipperService.xacNhanThuTien(ds_dts_ma);
      res.status(200).json({ message: "Xác nhận thu tiền thành công!" });
    } catch (error) { res.status(400).json({ message: thongBaoLoi(error, 'Không xác nhận thu tiền được.') }); }
  }
};

module.exports = ThuTienShipperController;
