const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path'); 
require('dotenv').config();
const cron = require('node-cron');
const pool = require('./src/config/db');
const axios = require('axios'); 

// ⚠️ Phải nạp TRƯỚC các route bên dưới: route gọi multer.diskStorage() ngay khi require
require('./src/config/uploadShim');
const storageAnh = require('./src/config/supabaseStorage');

// ================= 1. IMPORT ROUTES =================
const thanhToanVanChuyenRoutes = require('./src/routes/san/thanhToanVanChuyenRoutes');
const phiVanChuyenRoutes = require('./src/routes/san/phiVanChuyenRoutes');
const danhGiaShopRoutes = require('./src/routes/gianhang/danhGiaShopRoutes');
// Auth & Sàn
const sanAuthRoutes = require('./src/routes/san/authRoutes');
const gianHangAuthRoutes = require('./src/routes/gianhang/gianHangAuthRoutes'); 
const dvvcAuthRoutes = require('./src/routes/dvvc/authRoutes');
const sanThuongMaiRoutes = require('./src/routes/san/sanThuongMaiRoutes');
const adminDonHangRoutes = require('./src/routes/san/adminDonHangRoutes');
const dvvcDongTienThongKeRoutes = require('./src/routes/dvvc/dongTienThongKeRoutes');
const realtimeSocket = require('./src/realtime/socket');
const thongBaoRoutes = require('./src/routes/thongbao/thongBaoRoutes');
const thongBaoShopRoutes = require('./src/routes/gianhang/thongBaoShopRoutes');
const thongBaoSanRoutes = require('./src/routes/san/thongBaoSanRoutes');
// Danh mục & Hệ thống
const tinhRoutes = require('./src/routes/san/tinhRoutes');
const xaRoutes = require('./src/routes/san/xaRoutes');
const nganHangRoutes = require('./src/routes/san/nganHangRoutes');
const thuongHieuRoutes = require('./src/routes/san/thuongHieuRoutes');
const thuocTinhSanPhamRoutes = require('./src/routes/san/thuocTinhSanPhamRoutes');
const phiChiecKhauRoutes = require('./src/routes/san/phiChiecKhauRoutes');
const nganhHangRoutes = require('./src/routes/san/nganhHangRoutes');
const gianHangKienNghiRoutes = require('./src/routes/san/gianHangKienNghiRoutes');
const loaiShipperRoutes = require('./src/routes/san/loaiShipperRoutes');
const dongTienRoutes = require('./src/routes/san/dongTienRoutes');
// Mã giảm giá
const maGiamGiaSanRoutes = require('./src/routes/san/maGiamGiaSanRoutes');
const maGiamGiaVanChuyenRoutes = require('./src/routes/san/maGiamGiaVanChuyenRoutes');
const maGiamGiaShopRoutes = require('./src/routes/gianhang/maGiamGiaShopRoutes');

// Quản lý kho
const phieuKhoRoutes = require('./src/routes/quanlykho/phieuKhoRoutes');
const quanLyKhoAuthRoutes = require('./src/routes/quanlykho/authRoutes');
const quanLyKhoShipperRoutes = require('./src/routes/quanlykho/shipperRoutes');
const quanLyKhoPhanCongRoutes = require('./src/routes/quanlykho/phanCongRoutes');
const quanLyKhoTrungChuyenRoutes = require('./src/routes/quanlykho/trungChuyenRoutes');
const quanLyKhoPhanCongGiaoHangRoutes = require('./src/routes/quanlykho/phanCongGiaoHangRoutes');
const quanLyKhoLichSuRoutes = require('./src/routes/quanlykho/lichSuRoutes');
const qlkThuTienShipperRoutes = require('./src/routes/quanlykho/thuTienShipperRoutes');
const qlkTatToanRoutes = require('./src/routes/quanlykho/tatToanRoutes');

// Quản lý Gian hàng & Sản phẩm
const adminGianHangRoutes = require('./src/routes/gianhang/adminGianHangRoutes');
const thongTinNhanTienRoutes = require('./src/routes/gianhang/thongTinNhanTienRoutes');
const danhMucSanPhamRoutes = require('./src/routes/gianhang/danhMucSanPhamRoutes');
const sanPhamRoutes = require('./src/routes/gianhang/sanPhamRoutes');
const chiTietSanPhamRoutes = require('./src/routes/gianhang/chiTietSanPhamRoutes');
const trangThaiChiTietSanPhamRoutes = require('./src/routes/san/trangThaiChiTietSanPhamRoutes');
const publicSanPhamRoutes = require('./src/routes/san/publicSanPhamRoutes');
const vanChuyenShopRoutes = require('./src/routes/gianhang/vanChuyenShopRoutes');
const donHangShopRoutes = require('./src/routes/gianhang/donHangShopRoutes');
const phiChiecKhauShopRoutes = require('./src/routes/gianhang/phiChiecKhauShopRoutes');

// Đơn vị vận chuyển (DVVC)
const bangGiaVanChuyenRoutes = require('./src/routes/dvvc/bangGiaVanChuyenRoutes');
const khoRoutes = require('./src/routes/dvvc/khoRoutes');
const dvvcProfileRoutes = require('./src/routes/dvvc/dvvcProfileRoutes');
const phanCongRoutes = require('./src/routes/dvvc/phanCongRoutes');
const shipperRoutes = require('./src/routes/dvvc/shipperRoutes');
const dvvcTheoDoiRoutes = require('./src/routes/dvvc/theoDoiRoutes');

// Shipper
const shipperAuthRoutes = require('./src/routes/shipper/authRoutes');
const shipperDonHangRoutes = require('./src/routes/shipper/donHangRoutes');
const shipperTrungChuyenRoutes = require('./src/routes/shipper/trungChuyenRoutes');
const shipperGiaoHangRoutes = require('./src/routes/shipper/giaoHangRoutes');
const shipperTienDangGiuRoutes = require('./src/routes/shipper/tienDangGiuRoutes');

// Khách hàng
const thongTinNhanHangRoutes = require('./src/routes/khachhang/thongTinNhanHangRoutes');
const khachHangRoutes = require('./src/routes/khachhang/khachHangRoutes');
const khachHangAuthRoutes = require('./src/routes/khachhang/authRoutes');
const theoDoiShopRoutes = require('./src/routes/khachhang/theoDoiShopRoutes');
const gioHangRoutes = require('./src/routes/khachhang/gioHangRoutes');
const maGiamGiaRoutes = require('./src/routes/khachhang/maGiamGiaRoutes');
const maGiamGiaVanChuyenRoutesKH = require('./src/routes/khachhang/maGiamGiaVanChuyenRoutes');
const maGiamGiaShopRoutesKH = require('./src/routes/khachhang/maGiamGiaShopRoutes');
const datHangRoutes = require('./src/routes/khachhang/datHangRoutes');
const donHangRoutes = require('./src/routes/khachhang/donHangRoutes');
const thongKeNganhHangRoutes = require('./src/routes/san/thongKeNganhHangRoutes');

const thongKeShopRoutes = require('./src/routes/gianhang/thongKeShopRoutes');
// Giao diện header/footer
const publicGiaoDienRoutes = require('./src/routes/san/publicGiaoDienRoutes');
const adminGiaoDienRoutes = require('./src/routes/san/adminGiaoDienRoutes');

// Khác
const trangThaiDonHangRoutes = require('./src/routes/san/trangThaiDonHangRoutes');
const phiVanChuyenController = require('./src/controllers/khachhang/phiVanChuyenController');

// Bổ sung Import cho Cron & Xử lý
const quanLyDongTienRoutes = require('./src/routes/san/quanLyDongTienRoutes');
const suCoRoutes = require('./src/routes/suco/suCoRoutes');
const adminSuCoRoutes = require('./src/routes/suco/adminSuCoRoutes');
const SuCoSlaService = require('./src/services/suco/suCoSlaService');

// ================= 2. KHỞI TẠO APP =================
const app = express(); 

// ================= 3. CẤU HÌNH WEBHOOK (BẮT BUỘC ĐẶT TRƯỚC express.json) =================
app.post(
  '/api/webhook/sepay/:gh_ma',
  express.raw({ type: 'application/json' }),
  require('./src/controllers/quanlykho/webhookSepayController').handleShopWebhook
);
app.post(
  '/api/webhook/sepay/dvvc/:dvvc_ma',
  express.raw({ type: 'application/json' }),
  require('./src/controllers/quanlykho/webhookSepayController').handleDvvcWebhook
);
app.post(
  '/api/webhook/sepay',
  express.raw({ type: 'application/json' }),
  require('./src/controllers/quanlykho/webhookSepayController').handle
);

// ================= 4. MIDDLEWARE TOÀN CỤC =================
// Ảnh: ưu tiên đĩa local, thiếu thì chuyển sang Supabase Storage (xem src/middlewares/phucVuAnh.js)
app.use('/uploads', require('./src/middlewares/phucVuAnh'));

// 🟢 CẤU HÌNH CORS CHUẨN CHO PRODUCTION & LOCAL
const whiteList = [
  'http://localhost:5173',
  'http://localhost:3000',
  'https://ecommer-muoc.vercel.app',          // Link Vercel chính thức của bạn
  'https://ecommer-xi-coral.vercel.app',      // Domain Production hiện tại (gắn với nhánh tam)
  'https://ecommer-git-tam-muoc.vercel.app'   // Link nhánh tam của bạn
];

// Cho phép khai thêm domain qua biến môi trường CORS_EXTRA_ORIGINS (cách nhau bởi dấu phẩy)
// để không phải sửa code mỗi lần thêm domain (ví dụ Expo web khi phát triển app mobile).
const extraOrigins = (process.env.CORS_EXTRA_ORIGINS || '')
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, '')) // bỏ "/" cuối nếu khai nhầm
  .filter(Boolean);

// MỘT nguồn sự thật cho mọi nơi cần kiểm tra origin (HTTP API + Socket.IO).
// Nhờ vậy chỉ cần khai CORS_EXTRA_ORIGINS là cả API lẫn thông báo realtime
// cùng được phép, không còn tình trạng "API chạy nhưng socket bị chặn".
const allowedOrigins = [...whiteList, ...extraOrigins];

// Trả về origin CHUẨN nếu được phép, ngược lại null.
// Dùng origin chuẩn (đã bỏ "/" cuối) khi trả header để trình duyệt luôn khớp.
const resolveAllowedOrigin = (origin) => {
  // Cho phép request không có origin (Postman, server-to-server, app native)
  if (!origin) return true;
  const sach = String(origin).trim().replace(/\/+$/, '');
  return allowedOrigins.indexOf(sach) !== -1 ? sach : null;
};

const corsOptions = {
  origin: function (origin, callback) {
    const hopLe = resolveAllowedOrigin(origin);
    if (hopLe) {
      callback(null, hopLe);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  optionsSuccessStatus: 200
};

app.use(cors(corsOptions)); 
app.use(express.json()); 

// ===== XÁC THỰC JWT CHO TOÀN BỘ API =====
// Mọi API trừ danh sách công khai trong middleware đều phải có token hợp lệ.
// Tắt khẩn cấp bằng biến môi trường AUTH_ENFORCE=false (không cần sửa code).
app.use('/api', require('./src/middlewares/xacThucJWT'));
// ===== DEBUG TẠM: chỉ bật ở môi trường phát triển, production trả 404 =====
const choPhepDebugDb = String(process.env.NODE_ENV || 'development').toLowerCase() !== 'production';
app.get('/api/_debug/db', async (req, res) => {
  if (!choPhepDebugDb) {
    return res.status(404).json({ message: 'Không tìm thấy.' });
  }
  const batDau = Date.now();
  try {
    const r = await pool.query('SELECT NOW() AS now, current_database() AS db, version() AS v');
    res.json({
      ok: true,
      ms: Date.now() - batDau,
      db: r.rows[0].db,
      now: r.rows[0].now,
      version: r.rows[0].v,
      host: process.env.DATABASE_URL
        ? String(process.env.DATABASE_URL).replace(/^.*@/, '').replace(/\/.*$/, '')
        : `${process.env.DB_HOST || '(trống)'}:${process.env.DB_PORT || '5432'}`,
      node: process.version,
    });
  } catch (e) {
    res.status(500).json({
      ok: false,
      ms: Date.now() - batDau,
      host: process.env.DATABASE_URL
        ? String(process.env.DATABASE_URL).replace(/^.*@/, '').replace(/\/.*$/, '')
        : `${process.env.DB_HOST || '(trống)'}:${process.env.DB_PORT || '5432'}`,
      node: process.version,
      code: e.code,
      message: e.message,
      errors: Array.isArray(e.errors)
        ? e.errors.map((x) => ({
            code: x.code,
            message: x.message,
            syscall: x.syscall,
            address: x.address,
            port: x.port,
          }))
        : undefined,
      stack: e.stack,
    });
  }
});
// ===== KIỂM TRA KHO ẢNH: ghi thử 1 file nhỏ vào bucket rồi xoá ngay =====
app.get('/api/health/storage', async (req, res) => {
  const batDau = Date.now();
  try {
    const truoc = storageAnh.thongTin();
    const thu = await storageAnh.thuGhi();
    const sau = storageAnh.thongTin();
    res.status(thu.ok ? 200 : 500).json({
      ok: thu.ok,
      ms: Date.now() - batDau,
      thongTin: sau,
      loiKhoiTaoTruoc: truoc.loiKhoiTao,
      thuGhi: thu,
    });
  } catch (e) {
    res.status(500).json({ ok: false, ms: Date.now() - batDau, message: e.message, stack: e.stack });
  }
});
// ================= 5. KHAI BÁO ROUTES =================

// 1. Auth & Người dùng
app.use('/api/auth', sanAuthRoutes); 
app.use('/api/nguoi-ban/auth', gianHangAuthRoutes); 
app.use('/api/dvvc/auth', dvvcAuthRoutes); 
app.use('/api/quan-ly-kho/auth', quanLyKhoAuthRoutes);
app.use('/api/giao-dien', publicGiaoDienRoutes);
app.use('/api/admin/giao-dien', adminGiaoDienRoutes);
app.use('/api/khach-hang/auth', khachHangAuthRoutes);
app.use('/api/san', sanThuongMaiRoutes);

// 2. Danh mục & Hệ thống
app.use('/api/tinh', tinhRoutes);
app.use('/api/xa', xaRoutes);
app.use('/api/ngan-hang', nganHangRoutes); 
app.use('/api/thuong-hieu', thuongHieuRoutes);
app.use('/api/thuoc-tinh-san-pham', thuocTinhSanPhamRoutes);
app.use('/api/phi-chiec-khau', phiChiecKhauRoutes);
app.use('/api/nganh-hang', nganhHangRoutes);
app.use('/api/kien-nghi', gianHangKienNghiRoutes);
app.use('/api/loai-shipper', loaiShipperRoutes);
app.use('/api/admin/don-hang', adminDonHangRoutes);

// 3. Mã giảm giá
app.use('/api/ma-giam-gia-san', maGiamGiaSanRoutes);
app.use('/api/ma-giam-gia-van-chuyen', maGiamGiaVanChuyenRoutes);
app.use('/api/nguoi-ban/ma-giam-gia-shop', maGiamGiaShopRoutes);

// 4. Quản lý Gian hàng & Sản phẩm
app.use('/api/admin/gian-hang', adminGianHangRoutes);
app.use('/api/thong-tin-nhan-tien', thongTinNhanTienRoutes);
app.use('/api/nguoi-ban/danh-muc-san-pham', danhMucSanPhamRoutes);
app.use('/api/nguoi-ban/san-pham', sanPhamRoutes);
app.use('/api/nguoi-ban/chi-tiet-san-pham', chiTietSanPhamRoutes);
app.use('/api/trang-thai-chi-tiet', trangThaiChiTietSanPhamRoutes);
app.use('/api/nguoi-ban/van-chuyen', vanChuyenShopRoutes);
app.use('/api/nguoi-ban/don-hang', donHangShopRoutes);
app.use('/api/nguoi-ban/phi-chiet-khau', phiChiecKhauShopRoutes);
app.use('/api/nguoi-ban/thong-ke-doanh-thu', thongKeShopRoutes);
app.use('/api/nguoi-ban/danh-gia', danhGiaShopRoutes);
app.use('/api/san-pham', publicSanPhamRoutes);
app.use('/api/admin/thanh-toan-van-chuyen', thanhToanVanChuyenRoutes);

// 🟢 Route Admin quản lý dòng tiền
app.use('/api/admin/dong-tien', quanLyDongTienRoutes);

// 5. Quản lý Kho (QLK)
app.use('/api/quan-ly-kho/shipper', quanLyKhoShipperRoutes);
app.use('/api/quan-ly-kho/phan-cong', quanLyKhoPhanCongRoutes);
app.use('/api/quan-ly-kho/trung-chuyen', quanLyKhoTrungChuyenRoutes);
app.use('/api/quan-ly-kho/phan-cong-giao-hang', quanLyKhoPhanCongGiaoHangRoutes);
app.use('/api/quan-ly-kho/lich-su', quanLyKhoLichSuRoutes);
app.use('/api/quan-ly-kho/thu-tien-shipper', qlkThuTienShipperRoutes); 
app.use('/api/quan-ly-kho/tat-toan', qlkTatToanRoutes);   
app.use('/api/quan-ly-kho/phieu-kho', phieuKhoRoutes);

// 6. Đơn vị vận chuyển (DVVC)
app.use('/api/dvvc/bang-gia', bangGiaVanChuyenRoutes); 
app.use('/api/dvvc/kho', khoRoutes);
app.use('/api/dvvc/thong-tin', dvvcProfileRoutes);
app.use('/api/dvvc/phan-cong', phanCongRoutes);
app.use('/api/dvvc/theo-doi', dvvcTheoDoiRoutes);
app.use('/api/dvvc/shipper', shipperRoutes);
// 10. Thông báo
app.use('/api/thong-bao', thongBaoRoutes);
app.use('/api/nguoi-ban/thong-bao', thongBaoShopRoutes);
app.use('/api/admin/thong-bao', thongBaoSanRoutes);
// 🧾 Xử lý sự cố
app.use('/api/su-co', suCoRoutes);
app.use('/api/admin/su-co', adminSuCoRoutes);
// 7. Shipper
app.use('/api/dvvc/shipper/auth', shipperAuthRoutes);
app.use('/api/dvvc/shipper/don-hang', shipperDonHangRoutes);
app.use('/api/dvvc/shipper/trung-chuyen', shipperTrungChuyenRoutes);
app.use('/api/dvvc/shipper/giao-hang', shipperGiaoHangRoutes);
// 🟢 Tiền đang giữ của shipper giao hàng (LSP03)
app.use('/api/dvvc/tien-dang-giu', shipperTienDangGiuRoutes);

// 8. Khách hàng
app.use('/api/khach-hang/dia-chi-nhan-hang', thongTinNhanHangRoutes);
app.use('/api/khach-hang/thong-tin', khachHangRoutes);
app.use('/api/khach-hang/theo-doi-shop', theoDoiShopRoutes);
app.use('/api/khach-hang/gio-hang', gioHangRoutes);
app.use('/api/khach-hang/ma-giam-gia', maGiamGiaRoutes);
app.use('/api/khach-hang/ma-giam-gia-van-chuyen', maGiamGiaVanChuyenRoutesKH);
app.use('/api/khach-hang/ma-giam-gia-shop', maGiamGiaShopRoutesKH);
app.use('/api/khach-hang/dat-hang', datHangRoutes);
app.use('/api/khach-hang/don-hang', donHangRoutes);
app.post('/api/khach-hang/tinh-phi-ship', phiVanChuyenController.calculateFee);
app.use('/api/dong-tien', dongTienRoutes);
app.use('/api/phi-van-chuyen', phiVanChuyenRoutes);
app.use('/api/admin/thong-ke-nganh-hang', thongKeNganhHangRoutes);
app.use('/api/dvvc/thong-ke-dong-tien', dvvcDongTienThongKeRoutes);

// 9. Trạng thái đơn hàng
app.use('/api/trang-thai-don-hang', trangThaiDonHangRoutes);

// ==========================================
// 6. CRONJOB
// ==========================================

// 6.1. Cron tự động cập nhật trạng thái Voucher (1 phút/lần)
cron.schedule('* * * * *', async () => {
    try {
        const querySan = `
            UPDATE MaGiamGiaSan
            SET MGG_San_TrangThai = CASE 
                WHEN (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') < MGG_San_ThoiDiemBatDau THEN FALSE
                WHEN MGG_San_ThoiDiemKetThuc IS NOT NULL AND (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') > MGG_San_ThoiDiemKetThuc THEN FALSE
                WHEN MGG_San_SoLuongConLai <= 0 THEN FALSE
                ELSE TRUE
            END
            WHERE MGG_San_TrangThai IS DISTINCT FROM (
                CASE 
                    WHEN (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') < MGG_San_ThoiDiemBatDau THEN FALSE
                    WHEN MGG_San_ThoiDiemKetThuc IS NOT NULL AND (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') > MGG_San_ThoiDiemKetThuc THEN FALSE
                    WHEN MGG_San_SoLuongConLai <= 0 THEN FALSE
                    ELSE TRUE
                END
            );
        `;
        const resultSan = await pool.query(querySan);
        if (resultSan.rowCount > 0) console.log(`⏰ [CRONJOB] Đã cập nhật trạng thái cho ${resultSan.rowCount} mã giảm giá SÀN.`);

        const queryVC = `
            UPDATE magiamgia_vanchuyen
            SET mgg_vc_trangthai = CASE 
                WHEN (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') < mgg_vc_thoidiembatdau THEN FALSE
                WHEN mgg_vc_thoidiemketthuc IS NOT NULL AND (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') > mgg_vc_thoidiemketthuc THEN FALSE
                WHEN mgg_vc_soluongconlai <= 0 THEN FALSE
                ELSE TRUE
            END
            WHERE mgg_vc_trangthai IS DISTINCT FROM (
                CASE 
                    WHEN (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') < mgg_vc_thoidiembatdau THEN FALSE
                    WHEN mgg_vc_thoidiemketthuc IS NOT NULL AND (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') > mgg_vc_thoidiemketthuc THEN FALSE
                    WHEN mgg_vc_soluongconlai <= 0 THEN FALSE
                    ELSE TRUE
                END
            );
        `;
        const resultVC = await pool.query(queryVC);
        if (resultVC.rowCount > 0) console.log(`⏰ [CRONJOB] Đã cập nhật trạng thái cho ${resultVC.rowCount} mã giảm giá VẬN CHUYỂN.`);

        const queryShop = `
            UPDATE magiamgia_shop
            SET mgg_shop_trangthai = CASE 
                WHEN (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') < mgg_shop_thoidiembatdau THEN FALSE
                WHEN mgg_shop_thoidiemketthuc IS NOT NULL AND (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') > mgg_shop_thoidiemketthuc THEN FALSE
                WHEN mgg_shop_soluongconlai <= 0 THEN FALSE
                ELSE TRUE
            END
            WHERE mgg_shop_trangthai IS DISTINCT FROM (
                CASE 
                    WHEN (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') < mgg_shop_thoidiembatdau THEN FALSE
                    WHEN mgg_shop_thoidiemketthuc IS NOT NULL AND (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh') > mgg_shop_thoidiemketthuc THEN FALSE
                    WHEN mgg_shop_soluongconlai <= 0 THEN FALSE
                    ELSE TRUE
                END
            );
        `;
        const resultShop = await pool.query(queryShop);
        if (resultShop.rowCount > 0) console.log(`⏰ [CRONJOB] Đã cập nhật trạng thái cho ${resultShop.rowCount} mã giảm giá SHOP.`);

    } catch (error) {
        console.error("❌ [CRONJOB] Lỗi cập nhật trạng thái mã giảm giá:", error.message);
    }
});

// ================= 7. START SERVER =================
const PORT = process.env.PORT || 8080;

const httpServer = http.createServer(app);

// 🟢 CẤU HÌNH CORS CHO SOCKET.IO
// Dùng chung allowedOrigins với HTTP API: thêm domain qua CORS_EXTRA_ORIGINS là
// thông báo realtime cũng được phép ngay, không cần sửa code.
const io = new Server(httpServer, {
  cors: {
    origin: (origin, callback) => {
      const hopLe = resolveAllowedOrigin(origin);
      if (hopLe) {
        // Trả origin chuẩn của request để header Access-Control-Allow-Origin
        // luôn khớp (credentials: true không cho phép dùng "*").
        callback(null, hopLe);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    methods: ["GET", "POST"],
    credentials: true
  },
});

realtimeSocket.init(io);
SuCoSlaService.start();

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Server Backend đang chạy ở cổng ${PORT}`);
  console.log(`🔗 API URL: http://localhost:${PORT}/api/auth`);
  console.log(`⏰ Cronjobs đã được bật (Voucher, Dọn dẹp phiếu).`);
  console.log(`🔔 Thông báo real-time đã bật (Socket.IO).`);

  // ===== TỰ KIỂM TRA KHO ẢNH NGAY KHI KHỞI ĐỘNG =====
  // Ghi thử 1 file vài chục byte vào bucket rồi xoá -> log nói rõ có lưu ảnh bền được hay không.
  if (String(process.env.STORAGE_SELF_TEST ?? 'true').toLowerCase() !== 'false') {
    setTimeout(async () => {
      try {
        const info = storageAnh.thongTin();
        console.log(
          `🗄️  [STORAGE] driver=${info.driver} bat=${info.bat} bucket=${info.bucket} ` +
            `coUrl=${info.coUrl} coKhoa=${info.coKhoa} failFast=${info.failFast}` +
            (info.loiKhoiTao ? ` loiKhoiTao=${info.loiKhoiTao}` : '')
        );
        const thu = await storageAnh.thuGhi();
        if (thu.ok) {
          console.log(`✅ [STORAGE] Ghi thử Supabase THÀNH CÔNG -> ảnh sẽ không mất khi deploy.`);
        } else {
          console.error(`❌ [STORAGE] Ghi thử Supabase THẤT BẠI: ${thu.loi}`);
        }
      } catch (e) {
        console.error('❌ [STORAGE] Lỗi tự kiểm tra kho ảnh:', e.message);
      }
    }, 3000);
  }
});