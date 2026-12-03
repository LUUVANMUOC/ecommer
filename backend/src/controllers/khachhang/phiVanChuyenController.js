const PhiVanChuyenService = require('../../services/khachhang/phiVanChuyenService');
const { thongBaoLoi } = require('../../utils/loiValidation');

const PhiVanChuyenController = {
    calculateFee: async (req, res) => {
        try {
            const { gh_ma, xa_ma_nhan, items } = req.body;
            
            if (!gh_ma || !xa_ma_nhan || !items || items.length === 0) {
                return res.status(400).json({ message: "Thiếu thông tin tính phí", code: 'THIEU_THONG_TIN' });
            }

            const result = await PhiVanChuyenService.calculateShippingFee(gh_ma, xa_ma_nhan, items);
            
            // ✅ Trả về nguyên object (đã có sẵn shippingFee, dvvc_ma, klkh_ma...)
            res.status(200).json(result); 
        } catch (error) {
            console.error("Lỗi tính phí ship Backend:", error.message);

            // Lỗi nghiệp vụ (không phủ xã / thiếu cước) -> 422 kèm code để
            // frontend hiển thị đúng lý do, KHÔNG phải 500.
            if (error.status && error.code) {
                return res.status(error.status).json({
                    message: error.message,
                    code: error.code,
                    chiTiet: error.chiTiet || null,
                    gh_ma: req.body?.gh_ma || null,
                });
            }

            res.status(500).json({ message: thongBaoLoi(error, 'Không tính được phí vận chuyển.') });
        }
    }
};

module.exports = PhiVanChuyenController;
