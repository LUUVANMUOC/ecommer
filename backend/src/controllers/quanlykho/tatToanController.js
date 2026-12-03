const TatToanService = require('../../services/quanlykho/tatToanService');
const SepayPayoutService = require('../../services/quanlykho/sepayPayoutService');
const { thongBaoLoi } = require('../../utils/loiValidation');

const TatToanController = {
  getDuLieuTatToan: async (req, res) => {
    try {
      const data = await TatToanService.getDuLieuTatToan(req.params.kho_ma);
      res.status(200).json(data);
    } catch (error) { 
      res.status(500).json({ message: thongBaoLoi(error, 'Không tải được dữ liệu tất toán.') }); 
    }
  },
  
  xacNhanTatToan: async (req, res) => {
    try {
      const result = await TatToanService.xacNhanTatToan(req.body.kho_ma, req.body);
      res.status(200).json(result);
    } catch (error) { 
      res.status(400).json({ message: thongBaoLoi(error, 'Không xác nhận được tất toán.') }); 
    }
  },
  
  // Chỉ giữ lại 1 hàm taoPhieuVaQr duy nhất
  taoPhieuVaQr: async (req, res) => {
    try {
      const result = await TatToanService.taoPhieuVaQr(req.body.kho_ma, req.body);
      res.status(200).json(result);
    } catch (error) {
      res.status(400).json({ message: thongBaoLoi(error, 'Không tạo được phiếu tất toán.') });
    }
  },

  getDuLieuCuocTon: async (req, res) => {
    try {
      const data = await TatToanService.getDuLieuCuocTon(req.params.kho_ma);
      res.status(200).json(data);
    } catch (error) {
      res.status(500).json({ message: thongBaoLoi(error, 'Không tải được dữ liệu cước tồn.') });
    }
  },

  taoPhieuCuocTon: async (req, res) => {
    try {
      const result = await TatToanService.taoPhieuCuocTon(req.body.kho_ma, req.body);
      res.status(200).json(result);
    } catch (error) {
      res.status(400).json({ message: thongBaoLoi(error, 'Không tạo được phiếu cước tồn.') });
    }
  },
  getLichSuTatToan: async (req, res) => {
    try {
      const data = await TatToanService.getLichSuTatToan(req.params.kho_ma, req.query);
      res.status(200).json(data);
    } catch (error) {
      res.status(500).json({ message: thongBaoLoi(error, 'Không tải được lịch sử tất toán.') });
    }
  },

  getChiTietPhieuTatToan: async (req, res) => {
    try {
      const data = await TatToanService.getChiTietPhieuTatToan(req.params.ptt_ma);
      if (!data) {
        return res.status(404).json({ message: 'Không tìm thấy đợt tất toán' });
      }
      res.status(200).json(data);
    } catch (error) {
      res.status(500).json({ message: thongBaoLoi(error, 'Không tải được chi tiết phiếu tất toán.') });
    }
  },

  chiTienHangLoat: async (req, res) => {
  try {
    const ketQua = await SepayPayoutService.payoutChoShop();
    const thanhCong = ketQua.filter(k => k.success).length;
    res.status(200).json({ message: 'Hoàn tất', thanhCong, chiTiet: ketQua });
  } catch (error) {
    res.status(500).json({ message: thongBaoLoi(error, 'Không chi được tiền hàng loạt.') });
  }
}
};

module.exports = TatToanController;
