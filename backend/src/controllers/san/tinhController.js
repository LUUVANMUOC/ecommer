const TinhService = require('../../services/san/tinhService');
const { thongBaoLoi } = require('../../utils/loiValidation');

const TinhController = {
    getAll: async (req, res) => {
        try {
            const data = await TinhService.getAll();
            res.status(200).json(data);
        } catch (error) {
            res.status(500).json({ message: thongBaoLoi(error, 'Không tải được danh sách tỉnh/thành.') });
        }
    },

    create: async (req, res) => {
        try {
            // Bảng TrangThaiDon không có ảnh, nên chỉ cần lấy req.body
            const data = await TinhService.create(req.body);
            res.status(201).json({ message: 'Thêm thành công!', data });
        } catch (error) {
            res.status(400).json({ message: thongBaoLoi(error, 'Không thêm được tỉnh/thành.') });
        }
    },

    update: async (req, res) => {
        try {
            const data = await TinhService.update(req.params.id, req.body);
            res.status(200).json({ message: 'Cập nhật thành công!', data });
        } catch (error) {
            res.status(400).json({ message: thongBaoLoi(error, 'Không cập nhật được tỉnh/thành.') });
        }
    },

    delete: async (req, res) => {
        try {
            await TinhService.delete(req.params.id);
            res.status(200).json({ message: 'Xóa thành công!' });
        } catch (error) {
            res.status(400).json({ message: thongBaoLoi(error, 'Không xóa được tỉnh/thành.') });
        }
    }
};

module.exports = TinhController;
