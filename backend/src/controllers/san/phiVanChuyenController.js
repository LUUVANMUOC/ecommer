// backend/src/controllers/san/phiVanChuyenController.js
const PhiVanChuyenModel = require('../../models/san/phiVanChuyenModel');
const PhiVanChuyenThongKeModel = require('../../models/san/phiVanChuyenThongKeModel');
const { thongBaoLoi } = require('../../utils/loiValidation');

const PhiVanChuyenController = {
  getAdmin: async (req, res) => {
    try {
      const data = await PhiVanChuyenModel.getDanhSachPhiVanChuyen('ADMIN');
      res.status(200).json(data);
    } catch (error) {
      res.status(500).json({ message: thongBaoLoi(error, 'Không tải được bảng giá vận chuyển.') });
    }
  },

  getDVVC: async (req, res) => {
    try {
      const data = await PhiVanChuyenModel.getDanhSachPhiVanChuyen(
        'DVVC',
        req.params.dvvc_ma
      );
      res.status(200).json(data);
    } catch (error) {
      res.status(500).json({ message: thongBaoLoi(error, 'Không tải được bảng giá vận chuyển.') });
    }
  },

  // ================= THỐNG KÊ =================
  getDanhMuc: async (req, res) => {
    try {
      res.status(200).json(await PhiVanChuyenThongKeModel.getDanhMuc());
    } catch (error) {
      res.status(500).json({ message: thongBaoLoi(error, 'Không tải được danh mục thống kê.') });
    }
  },

  getTongQuan: async (req, res) => {
    try {
      const { dvvc_ma, kho_ma, nam, thang } = req.query;
      const data = await PhiVanChuyenThongKeModel.getTongQuan({
        dvvc_ma: dvvc_ma || null,
        kho_ma: kho_ma || null,
        nam: Number(nam) || new Date().getFullYear(),
        thang: thang ? Number(thang) : null,
      });
      res.status(200).json(data);
    } catch (error) {
      console.error('Lỗi tổng quan phí vận chuyển:', error);
      res.status(500).json({ message: thongBaoLoi(error, 'Không tải được tổng quan phí vận chuyển.') });
    }
  },

  getDanhSach: async (req, res) => {
    try {
      const { dvvc_ma, kho_ma, nam, thang, trang_thai, q, page, limit } =
        req.query;
      const data = await PhiVanChuyenThongKeModel.getDanhSach({
        dvvc_ma: dvvc_ma || null,
        kho_ma: kho_ma || null,
        nam: Number(nam) || new Date().getFullYear(),
        thang: thang ? Number(thang) : null,
        trang_thai: trang_thai || null,
        q: q || null,
        page: Number(page) || 1,
        limit: Number(limit) || 10,
      });
      res.status(200).json(data);
    } catch (error) {
      console.error('Lỗi danh sách phí vận chuyển:', error);
      res.status(500).json({ message: thongBaoLoi(error, 'Không tải được danh sách phí vận chuyển.') });
    }
  },
};

module.exports = PhiVanChuyenController;
