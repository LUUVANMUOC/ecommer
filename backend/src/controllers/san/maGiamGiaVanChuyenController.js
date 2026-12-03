// backend/src/controllers/san/maGiamGiaVanChuyenController.js
const MaGiamGiaVanChuyenService = require('../../services/san/maGiamGiaVanChuyenService');
const { thongBaoLoi } = require('../../utils/loiValidation');
const fs = require('fs');
const path = require('path');

const UPLOAD_DIR = path.join(__dirname, '../../../public/uploads/vouchers');

const MaGiamGiaVanChuyenController = {
  getAll: async (req, res) => {
    try {
      const data = await MaGiamGiaVanChuyenService.getAll();
      res.status(200).json(data);
    } catch (error) {
      res.status(500).json({ message: thongBaoLoi(error, 'Không tải được danh sách mã giảm giá vận chuyển.') });
    }
  },

  getById: async (req, res) => {
    try {
      const data = await MaGiamGiaVanChuyenService.getById(req.params.id);
      if (!data) return res.status(404).json({ message: "Không tìm thấy" });
      res.status(200).json(data);
    } catch (error) {
      res.status(500).json({ message: thongBaoLoi(error, 'Không tải được mã giảm giá vận chuyển.') });
    }
  },

  create: async (req, res) => {
    try {
      const data = { ...req.body };
      if (req.file) {
        data.MGG_VC_HinhAnh = `/uploads/vouchers/${req.file.filename}`;
      }
      const newData = await MaGiamGiaVanChuyenService.create(data);
      res.status(201).json(newData);
    } catch (error) {
      console.error("LỖI CREATE MÃ GIẢM GIÁ VC:", error);
      res.status(400).json({ message: thongBaoLoi(error, 'Không tạo được mã giảm giá vận chuyển.') });
    }
  },

  update: async (req, res) => {
    try {
      const id = req.params.id;
      const data = { ...req.body };

      const existing = await MaGiamGiaVanChuyenService.getById(id);
      if (!existing) return res.status(404).json({ message: "Không tìm thấy mã" });

      if (req.file) {
        data.MGG_VC_HinhAnh = `/uploads/vouchers/${req.file.filename}`;
        
        if (existing.MGG_VC_HinhAnh) {
          try {
            const oldFileName = path.basename(existing.MGG_VC_HinhAnh);
            const oldFilePath = path.join(UPLOAD_DIR, oldFileName);
            if (fs.existsSync(oldFilePath)) {
              fs.unlinkSync(oldFilePath);
            }
          } catch (fsError) {
            console.error("Lỗi khi xóa file ảnh cũ:", fsError);
          }
        }
      }

      const updatedData = await MaGiamGiaVanChuyenService.update(id, data);
      res.status(200).json(updatedData);
    } catch (error) {
      res.status(400).json({ message: thongBaoLoi(error, 'Không cập nhật được mã giảm giá vận chuyển.') });
    }
  },

  delete: async (req, res) => {
    try {
      const id = req.params.id;
      const existing = await MaGiamGiaVanChuyenService.getById(id);

      await MaGiamGiaVanChuyenService.delete(id);

      if (existing && existing.MGG_VC_HinhAnh) {
        try {
          const fileName = path.basename(existing.MGG_VC_HinhAnh);
          const filePath = path.join(UPLOAD_DIR, fileName);
          if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
          }
        } catch (fsError) {
          console.error("Lỗi khi xóa file ảnh:", fsError);
        }
      }
      res.status(200).json({ message: "Xóa thành công" });
    } catch (error) {
      res.status(400).json({ message: thongBaoLoi(error, 'Không xóa được mã giảm giá vận chuyển.') });
    }
  }
};

module.exports = MaGiamGiaVanChuyenController;