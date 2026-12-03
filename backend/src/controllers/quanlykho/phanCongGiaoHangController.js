const PhanCongGiaoHangService = require('../../services/quanlykho/phanCongGiaoHangService');
const { thongBaoLoi } = require('../../utils/loiValidation');

const PhanCongGiaoHangController = {
  getDonChoPhanCong: async (req, res) => {
    try {
      const data = await PhanCongGiaoHangService.getDonChoPhanCong(req.params.kho_ma);
      res.status(200).json(data);
    } catch (error) { res.status(500).json({ message: thongBaoLoi(error, 'Không tải được đơn chờ phân công giao hàng.') }); }
  },

  getShippersLSP03: async (req, res) => {
    try {
      const data = await PhanCongGiaoHangService.getShippersLSP03(req.params.kho_ma);
      res.status(200).json(data);
    } catch (error) { res.status(500).json({ message: thongBaoLoi(error, 'Không tải được danh sách shipper giao hàng.') }); }
  },

  phanCongGiaoHang: async (req, res) => {
    try {
      const { dts_ma, shipper_ma } = req.body;
      const result = await PhanCongGiaoHangService.phanCongGiaoHang(dts_ma, shipper_ma);
      res.status(201).json(result);
    } catch (error) { res.status(400).json({ message: thongBaoLoi(error, 'Không phân công giao hàng được.') }); }
  },

  phanCongGiaoHangBatch: async (req, res) => {
    try {
      const { shipper_ma, danh_sach_dts } = req.body;
      const result = await PhanCongGiaoHangService.phanCongGiaoHangBatch(shipper_ma, danh_sach_dts);
      res.status(201).json(result);
    } catch (error) { res.status(400).json({ message: thongBaoLoi(error, 'Không phân công giao hàng hàng loạt được.') }); }
  }
};

module.exports = PhanCongGiaoHangController;
