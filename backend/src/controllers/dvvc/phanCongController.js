const PhanCongService = require('../../services/dvvc/phanCongService');
const { thongBaoLoi } = require('../../utils/loiValidation');

const PhanCongController = {
  getPendingOrders: async (req, res) => {
    try {
      const data = await PhanCongService.getPendingOrders(req.params.dvvc_ma);
      res.json(data);
    } catch (error) { res.status(500).json({ message: thongBaoLoi(error, 'Không tải được đơn chờ phân công.') }); }
  },

  getShippersByKho: async (req, res) => {
    try {
      const data = await PhanCongService.getShippersByKho(req.params.kho_ma);
      res.json(data);
    } catch (error) { res.status(500).json({ message: thongBaoLoi(error, 'Không tải được danh sách shipper của kho.') }); }
  },

  assignShipper: async (req, res) => {
    try {
      const { dts_ma, shipper_ma } = req.body;
      const result = await PhanCongService.assignShipper(dts_ma, shipper_ma);
      res.status(201).json({ message: "Phân công thành công!", data: result });
    } catch (error) { res.status(400).json({ message: thongBaoLoi(error, 'Không phân công được shipper.') }); }
  }
};

module.exports = PhanCongController;
