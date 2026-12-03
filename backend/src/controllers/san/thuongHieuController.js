const ThuongHieuService = require('../../services/san/thuongHieuService');
const { thongBaoLoi } = require('../../utils/loiValidation');

const ThuongHieuController = {
    getAll: async (req, res) => {
        try {
            const data = await ThuongHieuService.getAll();
            res.status(200).json(data);
        } catch (error) {
            res.status(500).json({ message: thongBaoLoi(error, 'Không tải được danh sách thương hiệu.') });
        }
    },

    // 🟢 THÊM HÀM NÀY
    getByShop: async (req, res) => {
        try {
            const data = await ThuongHieuService.getByShop(req.params.gh_ma);
            res.status(200).json(data);
        } catch (error) {
            res.status(500).json({ message: thongBaoLoi(error, 'Không tải được thương hiệu của gian hàng.') });
        }
    },

    create: async (req, res) => {
        try {
            const data = { ...req.body };
            if (req.file) {
                data.th_hinhanh = `/uploads/brands/${req.file.filename}`;
            }
            const result = await ThuongHieuService.create(data);
            res.status(201).json({ message: 'Thêm thành công!', data: result });
        } catch (error) {
            res.status(400).json({ message: thongBaoLoi(error, 'Không thêm được thương hiệu.') });
        }
    },

    update: async (req, res) => {
        try {
            const data = { ...req.body };
            if (req.file) {
                data.th_hinhanh = `/uploads/brands/${req.file.filename}`;
            }
            const result = await ThuongHieuService.update(req.params.id, data);
            res.status(200).json({ message: 'Cập nhật thành công!', data: result });
        } catch (error) {
            res.status(400).json({ message: thongBaoLoi(error, 'Không cập nhật được thương hiệu.') });
        }
    },

    delete: async (req, res) => {
        try {
            await ThuongHieuService.delete(req.params.id);
            res.status(200).json({ message: 'Xóa thành công!' });
        } catch (error) {
            res.status(400).json({ message: thongBaoLoi(error, 'Không xóa được thương hiệu.') });
        }
    }
};

module.exports = ThuongHieuController;