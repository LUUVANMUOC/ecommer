const NganhHangModel = require('../../models/san/nganhHangModel');
const { thongBaoLoi } = require('../../utils/loiValidation');

/**
 * ✅ SỬA LỖI: trước đây controller trả thẳng error.message ra UI nên người dùng
 * nhìn thấy chuỗi Postgres thô kiểu:
 *   null value in column "nh_mota" of relation "nganhhang" violates not-null constraint
 * Hàm này chuyển các lỗi DB phổ biến thành thông báo tiếng Việt dễ hiểu.
 */
const toFriendlyMessage = (error) => {
    const code = error && error.code;
    const detail = String((error && (error.detail || error.message)) || '');

    if (code === '23502') {
        // NOT NULL violation
        return 'Thiếu thông tin bắt buộc. Vui lòng kiểm tra lại tên và mô tả ngành hàng.';
    }
    if (code === '23503') {
        // FK violation
        if (/nh_cha/.test(detail)) {
            return 'Ngành hàng cha không tồn tại hoặc đã bị xóa.';
        }
        if (/phisanchieckhau/.test(detail)) {
            return 'Ngành hàng này đang được dùng trong phí chiết khấu, không thể xóa.';
        }
        if (/sanpham/.test(detail)) {
            return 'Ngành hàng này đang có sản phẩm, không thể xóa.';
        }
        return 'Dữ liệu đang được sử dụng ở nơi khác nên không thể xóa.';
    }
    if (code === '23505' || /duplicate key/.test(detail)) {
        return 'Ngành hàng này đã tồn tại.';
    }
    if (code === '23514') {
        return 'Giá trị nhập vào chưa hợp lệ.';
    }
    if (code === '22P02') {
        return 'Dữ liệu nhập vào không đúng định dạng.';
    }

    // Còn lại (kể cả lỗi nghiệp vụ không có error.code) giao cho thongBaoLoi:
    // hàm này giữ câu tiếng Việt của service và chặn mọi câu tiếng Anh/SQL thô.
    return thongBaoLoi(error, 'Có lỗi xảy ra khi xử lý ngành hàng.');
};

const NganhHangController = {
    getAll: async (req, res) => {
        try {
            const data = await NganhHangModel.getAll();
            res.status(200).json(data);
        } catch (error) {
            res.status(500).json({ message: toFriendlyMessage(error) });
        }
    },

    create: async (req, res) => {
        try {
            const data = { ...req.body };
            if (req.file) {
                data.nh_hinhanh = `/uploads/categories/${req.file.filename}`;
            }
            if (!data.nh_ten || !String(data.nh_ten).trim()) {
                return res.status(400).json({ message: 'Vui lòng nhập tên ngành hàng.' });
            }
            const result = await NganhHangModel.create(data);
            res.status(201).json(result);
        } catch (error) {
            console.error('LỖI THÊM NGÀNH HÀNG:', error.message);
            res.status(400).json({ message: toFriendlyMessage(error) });
        }
    },

    update: async (req, res) => {
        try {
            const data = { ...req.body };
            if (req.file) {
                data.nh_hinhanh = `/uploads/categories/${req.file.filename}`;
            }
            if (!data.nh_ten || !String(data.nh_ten).trim()) {
                return res.status(400).json({ message: 'Vui lòng nhập tên ngành hàng.' });
            }
            const result = await NganhHangModel.update(req.params.id, data);
            res.status(200).json(result);
        } catch (error) {
            console.error('LỖI CẬP NHẬT NGÀNH HÀNG:', error.message);
            res.status(400).json({ message: toFriendlyMessage(error) });
        }
    },

    delete: async (req, res) => {
        try {
            const result = await NganhHangModel.delete(req.params.id);
            if (!result) {
                return res.status(404).json({ message: 'Không tìm thấy ngành hàng để xóa.' });
            }
            res.status(200).json({
                message: `Đã xóa thành công ${result.deleted_count} ngành hàng (bao gồm ngành con).`,
                data: result
            });
        } catch (error) {
            console.error('LỖI XÓA NGÀNH HÀNG:', error.message);
            res.status(400).json({ message: toFriendlyMessage(error) });
        }
    }
};

module.exports = NganhHangController;
