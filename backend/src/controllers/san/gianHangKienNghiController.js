const GianHangKienNghiService = require('../../services/san/gianHangKienNghiService');
const { thongBaoLoi } = require('../../utils/loiValidation');

const GianHangKienNghiController = {
  getByShop: async (req, res) => {
    try {
      const data = await GianHangKienNghiService.getByShop(req.params.gh_ma);
      res.json(data);
    } catch (error) { res.status(500).json({ message: thongBaoLoi(error, 'Không tải được kiến nghị của gian hàng.') }); }
  },
  getAllForSan: async (req, res) => {
    try {
      const data = await GianHangKienNghiService.getAllForSan();
      res.json(data);
    } catch (error) { res.status(500).json({ message: thongBaoLoi(error, 'Không tải được danh sách kiến nghị.') }); }
  },
  create: async (req, res) => {
    try {
      const data = await GianHangKienNghiService.create(req.body);
      res.status(201).json(data);
    } catch (error) { res.status(400).json({ message: thongBaoLoi(error, 'Không gửi được kiến nghị.') }); }
  },
  reply: async (req, res) => {
    try {
      const data = await GianHangKienNghiService.reply(req.params.id, req.body.phanhoi);
      res.json(data);
    } catch (error) { res.status(400).json({ message: thongBaoLoi(error, 'Không phản hồi được kiến nghị.') }); }
  }
};

module.exports = GianHangKienNghiController;
