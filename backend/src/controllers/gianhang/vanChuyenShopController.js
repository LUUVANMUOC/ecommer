const VanChuyenShopModel = require('../../models/gianhang/vanChuyenShopModel');
const PhuSongService = require('../../services/vanchuyen/phuSongService');
const { thongBaoLoi } = require('../../utils/loiValidation');

const VanChuyenShopController = {
    // Lấy cài đặt vận chuyển của shop (Gồm tất cả ĐVVC + Trạng thái đã chọn)
    //
    // Trả thêm `khaDung` cho từng ĐVVC: ĐVVC có kho tại xã của shop hay không.
    // Frontend dùng cờ này để disable những ĐVVC không lấy được hàng, kèm lý
    // do - thay vì để shop chọn rồi mới lỗi lúc khách thanh toán.
    getSettings: async (req, res) => {
        try {
            const gh_ma = req.params.gh_ma;
            const [allDVVC, selectedIds, xa_ma_shop] = await Promise.all([
                VanChuyenShopModel.getAllDVVC(),
                VanChuyenShopModel.getSelectedDVVC(gh_ma),
                VanChuyenShopModel.getXaCuaShop(gh_ma),
            ]);

            let dvvcKemPhu = allDVVC.map((d) => ({
                ...d,
                khaDung: false,
                lyDoKhongDung: 'Shop chưa có địa chỉ lấy hàng nên chưa chọn được ĐVVC.',
            }));

            if (xa_ma_shop) {
                const phu = await PhuSongService.danhSachDVVCKemVungPhu(
                    allDVVC.map((d) => d.DVVC_Ma),
                    xa_ma_shop,
                );
                const theoMa = new Map(phu.map((p) => [p.dvvc_ma, p.khaDung]));
                dvvcKemPhu = allDVVC.map((d) => {
                    const khaDung = theoMa.get(d.DVVC_Ma) === true;
                    return {
                        ...d,
                        khaDung,
                        lyDoKhongDung: khaDung
                            ? null
                            : 'Chưa có kho tại xã lấy hàng của shop.',
                    };
                });
            }

            res.status(200).json({
                allDVVC: dvvcKemPhu,
                selectedIds,
                xa_ma_shop,
            });
        } catch (error) {
            res.status(500).json({ message: thongBaoLoi(error, 'Không tải được cài đặt vận chuyển.') });
        }
    },

    // Cập nhật cài đặt
    updateSettings: async (req, res) => {
        try {
            const gh_ma = req.params.gh_ma;
            const { dvvc_list } = req.body; // Mảng các mã ĐVVC

            if (!Array.isArray(dvvc_list)) {
                return res.status(400).json({
                    message: 'Dữ liệu không hợp lệ',
                    code: 'DU_LIEU_KHONG_HOP_LE',
                });
            }

            if (dvvc_list.length > 1) {
                return res.status(400).json({
                    message: 'Mỗi shop chỉ được chọn 1 đơn vị vận chuyển.',
                    code: 'QUA_NHIEU_DVVC',
                });
            }

            const result = await VanChuyenShopModel.updateSelectedDVVC(gh_ma, dvvc_list);
            res.status(200).json(result);
        } catch (error) {
            // Không phủ xã -> 422 kèm chi tiết để UI hiện đúng lý do
            if (error.status && error.code) {
                return res.status(error.status).json({
                    message: error.message,
                    code: error.code,
                    chiTiet: error.chiTiet || null,
                });
            }
            res.status(400).json({ message: thongBaoLoi(error, 'Không cập nhật được cài đặt vận chuyển.') });
        }
    }
};

module.exports = VanChuyenShopController;
