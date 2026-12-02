const pool = require('../../config/db');
const PhuSongService = require('../../services/vanchuyen/phuSongService');

const VanChuyenShopModel = {
    // Lấy tất cả ĐVVC hiện có trên hệ thống
    getAllDVVC: async () => {
        const query = `
            SELECT dvvc_ma AS "DVVC_Ma", dvvc_ten AS "DVVC_Ten", 
                   dvvc_hinhanh AS "DVVC_HinhAnh", dvvc_mota AS "DVVC_MoTa"
            FROM donvivanchuyen
            ORDER BY dvvc_ten ASC
        `;
        const res = await pool.query(query);
        return res.rows;
    },

    // Lấy xã của shop (địa chỉ lấy hàng) - dùng để kiểm tra vùng phủ.
    getXaCuaShop: async (gh_ma) => {
        const res = await pool.query(
            `SELECT d.xa_ma
             FROM gianhang g JOIN diachi d ON g.dc_ma = d.dc_ma
             WHERE g.gh_ma = $1`,
            [gh_ma],
        );
        return res.rows[0]?.xa_ma || null;
    },

    // Lấy danh sách mã ĐVVC mà Shop đã chọn
    getSelectedDVVC: async (gh_ma) => {
        const query = `SELECT dvvc_ma FROM gianhang_donvivanchuyen WHERE gh_ma = $1`;
        const res = await pool.query(query, [gh_ma]);
        return res.rows.map(row => row.dvvc_ma);
    },

    // Cập nhật ĐVVC cho Shop.
    //
    // Shop chỉ được chọn ĐÚNG 1 ĐVVC (ràng buộc UNIQUE(gh_ma) ở DB), và ĐVVC
    // đó phải có kho tại xã của shop - nếu không thì đơn của shop sẽ không có
    // kho nào đến lấy. Kiểm tra ở đây để báo ngay lúc cấu hình, thay vì để
    // khách chọn xong mới phát hiện lỗi lúc thanh toán.
    updateSelectedDVVC: async (gh_ma, dvvc_list) => {
        const danhSach = Array.isArray(dvvc_list) ? dvvc_list.filter(Boolean) : [];

        if (danhSach.length > 1) {
            throw new Error(
                'Mỗi shop chỉ được chọn 1 đơn vị vận chuyển. Bỏ chọn bớt rồi lưu lại.',
            );
        }

        if (danhSach.length === 1) {
            const xa_ma_shop = await VanChuyenShopModel.getXaCuaShop(gh_ma);
            if (!xa_ma_shop) {
                throw new Error(
                    'Shop chưa có địa chỉ lấy hàng nên không thể chọn đơn vị vận chuyển.',
                );
            }

            // Dùng lại đúng hàm kiểm tra của luồng tính phí để một nguồn sự thật.
            const phu = await PhuSongService.kiemTraPhuSong(
                danhSach[0], xa_ma_shop, xa_ma_shop,
            );
            if (!phu.layHang) {
                const chanDoan = await PhuSongService.chanDoanKhongPhu(
                    danhSach[0], xa_ma_shop,
                );
                const tenXa = chanDoan.xa
                    ? `${chanDoan.xa.xa_ten}${chanDoan.xa.tinh_ten ? ', ' + chanDoan.xa.tinh_ten : ''}`
                    : xa_ma_shop;
                const error = new Error(
                    `Đơn vị vận chuyển ${danhSach[0]} chưa có kho tại ${tenXa} nên không lấy được hàng của shop. ` +
                    (chanDoan.goiY[0] || ''),
                );
                error.status = 422;
                error.code = 'KHONG_PHU_XA';
                error.chiTiet = {
                    dvvc_ma: danhSach[0],
                    xa_ma: xa_ma_shop,
                    xa_ten: chanDoan.xa?.xa_ten || null,
                    tinh_ten: chanDoan.xa?.tinh_ten || null,
                    cap_phu: chanDoan.cap,
                    goiY: chanDoan.goiY,
                };
                throw error;
            }
        }

        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            
            // 1. Xóa toàn bộ ĐVVC cũ của shop này
            await client.query('DELETE FROM gianhang_donvivanchuyen WHERE gh_ma = $1', [gh_ma]);
            
            // 2. Thêm ĐVVC mới (tối đa 1)
            if (danhSach.length > 0) {
                await client.query(
                    'INSERT INTO gianhang_donvivanchuyen (gh_ma, dvvc_ma) VALUES ($1, $2)',
                    [gh_ma, danhSach[0]],
                );
            }
            
            await client.query('COMMIT');
            return { message: 'Cập nhật đơn vị vận chuyển thành công!' };
        } catch (error) {
            await client.query('ROLLBACK');
            throw error;
        } finally {
            client.release();
        }
    }
};

module.exports = VanChuyenShopModel;
