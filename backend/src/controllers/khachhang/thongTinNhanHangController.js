const ThongTinNhanHangService = require('../../services/khachhang/thongTinNhanHangService');
const { thongBaoLoi } = require('../../utils/loiValidation');

const ThongTinNhanHangController = {
  getAll: async (req, res) => {
    try { res.json(await ThongTinNhanHangService.getAll(req.params.kh_ma)); } catch (error) { res.status(500).json({ message: thongBaoLoi(error, 'Không tải được sổ địa chỉ.') }); }
  },
  create: async (req, res) => {
    try { res.status(201).json(await ThongTinNhanHangService.create(req.body)); } catch (error) { res.status(400).json({ message: thongBaoLoi(error, 'Không thêm được địa chỉ.') }); }
  },
  update: async (req, res) => {
    try { res.json(await ThongTinNhanHangService.update(req.params.ttnh_ma, req.body)); } catch (error) { res.status(400).json({ message: thongBaoLoi(error, 'Không cập nhật được địa chỉ.') }); }
  },
  delete: async (req, res) => {
    try {
      const result = await ThongTinNhanHangService.delete(req.params.ttnh_ma);
      res.json({
        message: result?.da_luu_tru
          ? 'Địa chỉ đã dùng cho đơn hàng nên được lưu trữ (đã ẩn khỏi sổ địa chỉ).'
          : 'Xóa thành công',
        da_luu_tru: Boolean(result?.da_luu_tru),
      });
    } catch (error) { res.status(400).json({ message: thongBaoLoi(error, 'Không xóa được địa chỉ.') }); }
  },
  setDefault: async (req, res) => {
    try { res.json(await ThongTinNhanHangService.setDefault(req.body.kh_ma, req.params.ttnh_ma)); } catch (error) { res.status(400).json({ message: thongBaoLoi(error, 'Không đặt được địa chỉ mặc định.') }); }
  }
};
module.exports = ThongTinNhanHangController;
