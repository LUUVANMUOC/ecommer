const QLKPhanCongService = require('../../services/quanlykho/phanCongService');
const { thongBaoLoi } = require('../../utils/loiValidation');

const QLKPhanCongController = {
  getPendingOrders: async (req, res) => {
    try {
      const data = await QLKPhanCongService.getPendingOrders(req.params.kho_ma);
      res.json(data);
    } catch (error) { res.status(500).json({ message: thongBaoLoi(error, 'Không tải được đơn chờ phân công.') }); }
  },

  getShippersByKho: async (req, res) => {
    try {
      const data = await QLKPhanCongService.getShippersByKho(req.params.kho_ma);
      res.json(data);
    } catch (error) { res.status(500).json({ message: thongBaoLoi(error, 'Không tải được danh sách shipper của kho.') }); }
  },

  assignShipper: async (req, res) => {
    try {
      const { dts_ma, shipper_ma } = req.body;
      const result = await QLKPhanCongService.assignShipper(dts_ma, shipper_ma);
      res.status(201).json({ message: "Phân công thành công!", data: result });
    } catch (error) { res.status(400).json({ message: thongBaoLoi(error, 'Không phân công được shipper.') }); }
  },

  assignShipperBatch: async (req, res) => {
    try {
      const { shipper_ma, danh_sach_dts } = req.body;
      const result = await QLKPhanCongService.assignShipperBatch(shipper_ma, danh_sach_dts);
      res.status(201).json(result);
    } catch (error) { res.status(400).json({ message: thongBaoLoi(error, 'Không phân công được danh sách đơn.') }); }
  }
};

module.exports = QLKPhanCongController;
