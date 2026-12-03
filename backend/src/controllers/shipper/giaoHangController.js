const GiaoHangService = require('../../services/shipper/giaoHangService');
const { thongBaoLoi } = require('../../utils/loiValidation');

const GiaoHangController = {
  getDonCanGiao: async (req, res) => {
    try {
      const data = await GiaoHangService.getDonCanGiao(req.params.shipper_ma);
      res.status(200).json(data);
    } catch (error) { res.status(500).json({ message: thongBaoLoi(error, 'Không tải được danh sách đơn cần giao.') }); }
  },

  giaoHang: async (req, res) => {
    try {
      const { dts_ma, shipper_ma } = req.params;
      const { ghichu } = req.body;
      
      const result = await GiaoHangService.giaoHang(dts_ma, shipper_ma, req.file, ghichu);
      res.status(200).json(result);
    } catch (error) { res.status(400).json({ message: thongBaoLoi(error, 'Không xác nhận được giao hàng.') }); }
  },
    getLichSu: async (req, res) => {
    try {
      const data = await GiaoHangService.getLichSu(req.params.shipper_ma);
      res.status(200).json(data);
    } catch (error) { res.status(500).json({ message: thongBaoLoi(error, 'Không tải được lịch sử giao hàng.') }); }
  }
};

module.exports = GiaoHangController;