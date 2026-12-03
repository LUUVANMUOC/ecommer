const ThuocTinhSanPhamService = require('../../services/san/thuocTinhSanPhamService');
const { thongBaoLoi } = require('../../utils/loiValidation');

const ThuocTinhSanPhamController = {
    getAll: async (req, res) => {
        try {
            const data = await ThuocTinhSanPhamService.getAll();
            res.status(200).json(data);
        } catch (error) {
            res.status(500).json({ message: thongBaoLoi(error, 'Không tải được danh sách thuộc tính sản phẩm.') });
        }
    },

    create: async (req, res) => {
        try {
            const data = { ...req.body };
            if (req.file) {
                data.thsp_icon = `/uploads/attributes/${req.file.filename}`;
            }

            const result = await ThuocTinhSanPhamService.create(data);
            res.status(201).json({ message: 'Thêm thành công!', data: result });
        } catch (error) {
            res.status(400).json({ message: thongBaoLoi(error, 'Không thêm được thuộc tính sản phẩm.') });
        }
    },

    update: async (req, res) => {
        try {
            const data = { ...req.body };
            if (req.file) {
                data.thsp_icon = `/uploads/attributes/${req.file.filename}`;
            }

            const result = await ThuocTinhSanPhamService.update(req.params.id, data);
            res.status(200).json({ message: 'Cập nhật thành công!', data: result });
        } catch (error) {
            res.status(400).json({ message: thongBaoLoi(error, 'Không cập nhật được thuộc tính sản phẩm.') });
        }
    },

    delete: async (req, res) => {
        try {
            await ThuocTinhSanPhamService.delete(req.params.id);
            res.status(200).json({ message: 'Xóa thành công!' });
        } catch (error) {
            res.status(400).json({ message: thongBaoLoi(error, 'Không xóa được thuộc tính sản phẩm.') });
        }
    }
};

module.exports = ThuocTinhSanPhamController;
