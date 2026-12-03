// backend/src/controllers/sanThuongMaiController.js
const SanThuongMaiService = require('../../services/san/sanThuongMaiService');
const { thongBaoLoi } = require('../../utils/loiValidation');

const SanThuongMaiController = {
    getProfile: async (req, res) => {
        try {
            const data = await SanThuongMaiService.getProfile(req.params.id);
            if (!data) return res.status(404).json({ message: 'Không tìm thấy sàn!' });
            res.json(data);
        } catch (error) { res.status(500).json({ message: thongBaoLoi(error, 'Không tải được thông tin sàn.') }); }
    },

    updateProfile: async (req, res) => {
        try {
            const result = await SanThuongMaiService.updateProfile(req.params.id, req.body);
            res.json({ message: 'Cập nhật thành công!', data: result });
        } catch (error) { res.status(400).json({ message: thongBaoLoi(error, 'Không cập nhật được thông tin sàn.') }); }
    },

    changePassword: async (req, res) => {
        try {
            const { STMDT_Ma, oldPassword, newPassword } = req.body;
            if (!STMDT_Ma || !oldPassword || !newPassword) {
                return res.status(400).json({ message: 'Vui lòng nhập đầy đủ thông tin.' });
            }
            await SanThuongMaiService.changePassword(STMDT_Ma, oldPassword, newPassword);
            res.status(200).json({ message: 'Đổi mật khẩu thành công!' });
        } catch (error) {
            res.status(400).json({ message: thongBaoLoi(error, 'Không đổi được mật khẩu.') });
        }
    },

    saveBankAccount: async (req, res) => {
        try {
            const result = await SanThuongMaiService.saveBankAccount(req.params.id, req.body);
            res.json({ message: 'Lưu tài khoản ngân hàng thành công!', data: result });
        } catch (error) { res.status(400).json({ message: thongBaoLoi(error, 'Không lưu được tài khoản ngân hàng.') }); }
    },

    deleteBankAccount: async (req, res) => {
        try {
            await SanThuongMaiService.deleteBankAccount(req.params.id);
            res.json({ message: 'Đã xóa tài khoản ngân hàng!' });
        } catch (error) { res.status(400).json({ message: thongBaoLoi(error, 'Không xóa được tài khoản ngân hàng.') }); }
    }
};

module.exports = SanThuongMaiController;
