const pool = require('../../config/db');
const {
  TIMELINE_SQL,
  layNguCanh,
  ganLoTrinh,
  loTrinhDayDu,
} = require('../common/loTrinhVanChuyen');

// Chốt chặn: đơn chỉ được sang TTDH02 khi ĐVVC của đơn CÒN kho tại xã lấy hàng.
//
// Nếu bỏ qua bước này, trường hợp ĐVVC xoá kho (hoặc shop đổi địa chỉ sang xã
// khác) sau khi khách đặt sẽ tạo ra đơn kẹt: shop xác nhận xong, không kho nào
// nhận được thông báo lấy hàng, đơn nằm im ở TTDH02 và khách cũng không huỷ
// được nữa (huỷ chỉ cho phép ở TTDH01).
//
// Trả về { dts_ma, dvvc_ma, xa_ma, xa_ten, tinh_ten } của các đơn KHÔNG hợp lệ.
const timDonMatKho = async (client, danh_sach) => {
  if (!danh_sach.length) return [];
  const res = await client.query(
    `SELECT dts.dts_ma, dts.dvvc_ma, dc.xa_ma,
            x.xa_ten, t.tinh_ten
     FROM donhangtheoshop dts
     LEFT JOIN diachi dc ON dts.dc_layhangma = dc.dc_ma
     LEFT JOIN xaphuong x ON dc.xa_ma = x.xa_ma
     LEFT JOIN tinhtp t ON x.tinh_ma = t.tinh_ma
     WHERE dts.dts_ma = ANY($1::varchar[])
       AND NOT EXISTS (
         SELECT 1
         FROM kho k
         JOIN diachi kd ON k.dc_ma = kd.dc_ma
         WHERE k.dvvc_ma = dts.dvvc_ma
           AND kd.xa_ma = dc.xa_ma
       )
     ORDER BY dts.dts_ma`,
    [danh_sach],
  );
  return res.rows;
};

const moTaDonMatKho = (r) =>
  `${r.dts_ma} (ĐVVC ${r.dvvc_ma} không có kho tại ` +
  `${r.xa_ten || r.xa_ma || 'xã lấy hàng'}` +
  `${r.tinh_ten ? ', ' + r.tinh_ten : ''})`;

const DonHangShopModel = {
  getOrdersByShop: async (gh_ma) => {
    const query = `
      SELECT dts.dts_ma AS "DTS_Ma", dts.dts_ngaylap AS "NgayLap", dts.dts_thoidiemdukiengiao AS "NgayGiaoDuKien", dts.dts_tongtienkhachhangthanhtoan AS "TongThanhToan", dts.dts_ghichu AS "GhiChu", kh.kh_ten AS "TenKhachHang", ttnh.ttnh_diachisnapshot AS "DiaChiGiao",
        (SELECT ttdh_ma FROM chitiettrangthaidonhang WHERE dts_ma = dts.dts_ma ORDER BY ctttdh_thoidiem DESC LIMIT 1) AS "TrangThaiHienTai",
        COALESCE(sp_items.items, '[]'::json) AS "items"
      FROM donhangtheoshop dts
      JOIN donhangkhachmua dm ON dts.dm_ma = dm.dm_ma
      JOIN khachhang kh ON dm.kh_ma = kh.kh_ma
      JOIN thongtinnhanhang ttnh ON dm.ttnh_ma = ttnh.ttnh_ma
      LEFT JOIN LATERAL (
        SELECT json_agg(json_build_object(
          'Sp_Ma', sp.sp_ma,
          'Ctsp_Ma', ctdh.ctsp_ma,
          'TenSanPham', sp.sp_ten,
          'TenPhanLoai', ctsp.ctsp_ten,
          'SoLuong', ctdh.ctdh_soluong,
          'DonGia', ctdh.ctdh_dongia,
          'ThanhTien', ctdh.ctdh_thanhtien,
          'Image', (SELECT hasp_link FROM hinhanhsanpham WHERE ctsp_ma = ctsp.ctsp_ma ORDER BY hasp_laanhchinh DESC LIMIT 1)
        ) ORDER BY ctdh.ctsp_ma) AS items
        FROM chitietdonhang ctdh
        JOIN chitietsanpham ctsp ON ctdh.ctsp_ma = ctsp.ctsp_ma
        JOIN sanpham sp ON ctsp.sp_ma = sp.sp_ma
        WHERE ctdh.dts_ma = dts.dts_ma
      ) sp_items ON true
      WHERE dts.gh_ma = $1 ORDER BY dts.dts_ngaylap DESC
    `;
    const res = await pool.query(query, [gh_ma]);
    return res.rows;
  },

  getOrderItems: async (dts_ma) => {
    const query = `
      SELECT sp.sp_ma AS "Sp_Ma", ctsp.ctsp_ma AS "Ctsp_Ma", sp.sp_ten AS "TenSanPham", ctsp.ctsp_ten AS "TenPhanLoai", ctdh.ctdh_soluong AS "SoLuong", ctdh.ctdh_dongia AS "DonGia",
        (SELECT hasp_link FROM hinhanhsanpham WHERE ctsp_ma = ctsp.ctsp_ma ORDER BY hasp_laanhchinh DESC LIMIT 1) AS "Image"
      FROM chitietdonhang ctdh JOIN chitietsanpham ctsp ON ctdh.ctsp_ma = ctsp.ctsp_ma JOIN sanpham sp ON ctsp.sp_ma = sp.sp_ma
      WHERE ctdh.dts_ma = $1
    `;
    const res = await pool.query(query, [dts_ma]);
    return res.rows;
  },

  confirmOrder: async (dts_ma) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Khoá dòng đơn để 2 tab không xác nhận cùng lúc (nếu không, cả 2 thấy
      // TTDH01 rồi cùng ghi thêm 1 dòng TTDH02).
      const donRes = await client.query(
        `SELECT dts_ma FROM donhangtheoshop WHERE dts_ma = $1 FOR UPDATE`,
        [dts_ma],
      );
      if (donRes.rowCount === 0) throw new Error('Không tìm thấy đơn hàng.');
      const statusRes = await client.query(`SELECT ttdh_ma FROM chitiettrangthaidonhang WHERE dts_ma = $1 ORDER BY ctttdh_thoidiem DESC LIMIT 1`, [dts_ma]);
      if (statusRes.rows[0]?.ttdh_ma !== 'TTDH01') throw new Error("Chỉ có thể xác nhận đơn hàng đang ở trạng thái 'Chờ Xác Nhận'.");

      // ĐVVC mất kho sau khi khách đặt -> không xác nhận, vì xác nhận xong
      // đơn sẽ kẹt ở TTDH02 mà không kho nào lấy được (xem timDonMatKho).
      const matKho = await timDonMatKho(client, [dts_ma]);
      if (matKho.length > 0) {
        const error = new Error(
          `Không xác nhận được: ${moTaDonMatKho(matKho[0])}. ` +
            'Báo quản trị bổ sung kho cho đơn vị vận chuyển hoặc đổi ĐVVC cho shop trước.',
        );
        error.status = 422;
        error.code = 'KHONG_PHU_XA';
        throw error;
      }

      await client.query(`INSERT INTO chitiettrangthaidonhang (dts_ma, ttdh_ma, ctttdh_thoidiem, ctttdh_ghichu) VALUES ($1, 'TTDH02', NOW(), 'Shop đã xác nhận đơn hàng')`, [dts_ma]);
      await client.query('COMMIT');
      return { message: "Xác nhận đơn hàng thành công!" };
    } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
  },

  // Xác nhận nhiều đơn trong CÙNG 1 transaction: tất cả hoặc không.
  // - Khóa các dòng donhangtheoshop để tránh 2 tab xác nhận cùng lúc.
  // - Kiểm tra toàn bộ đơn thuộc đúng shop và đang ở TTDH01 trước khi ghi.
  confirmOrdersByShop: async (gh_ma, danh_sach) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const checkRes = await client.query(
        `SELECT dts.dts_ma AS "DTS_Ma", dts.gh_ma AS "Gh_Ma",
           (SELECT ctttdh.ttdh_ma FROM chitiettrangthaidonhang ctttdh
             WHERE ctttdh.dts_ma = dts.dts_ma
             ORDER BY ctttdh.ctttdh_thoidiem DESC LIMIT 1) AS "Ttdh_Ma"
         FROM donhangtheoshop dts
         WHERE dts.dts_ma = ANY($1::varchar[])
         FOR UPDATE OF dts`,
        [danh_sach],
      );

      const theoMa = new Map(checkRes.rows.map((r) => [r.DTS_Ma, r]));
      const khongTonTai = [];
      const khongThuocShop = [];
      const saiTrangThai = [];

      for (const dts_ma of danh_sach) {
        const row = theoMa.get(dts_ma);
        if (!row) khongTonTai.push(dts_ma);
        else if (row.Gh_Ma !== gh_ma) khongThuocShop.push(dts_ma);
        else if (row.Ttdh_Ma !== 'TTDH01') saiTrangThai.push(dts_ma);
      }

      if (khongTonTai.length || khongThuocShop.length || saiTrangThai.length) {
        const tomTat = (ds) =>
          ds.length > 5 ? `${ds.slice(0, 5).join(', ')}...` : ds.join(', ');
        const chiTiet = [
          khongTonTai.length ? `không tồn tại: ${tomTat(khongTonTai)}` : null,
          khongThuocShop.length ? `không thuộc shop: ${tomTat(khongThuocShop)}` : null,
          saiTrangThai.length ? `không ở trạng thái Chờ Xác Nhận: ${tomTat(saiTrangThai)}` : null,
        ]
          .filter(Boolean)
          .join('; ');
        throw new Error(`Không thể xác nhận cả lô. ${chiTiet}`);
      }

      // Cùng lý do như confirmOrder: đơn mà ĐVVC đã mất kho thì xác nhận
      // xong sẽ kẹt ở TTDH02. Chặn cả lô để không tạo ra đơn mồ côi.
      const matKho = await timDonMatKho(client, danh_sach);
      if (matKho.length > 0) {
        const error = new Error(
          `Không xác nhận được vì ĐVVC không còn kho lấy hàng: ` +
            `${matKho.map(moTaDonMatKho).join('; ')}. ` +
            'Báo quản trị bổ sung kho hoặc đổi ĐVVC cho shop.',
        );
        error.status = 422;
        error.code = 'KHONG_PHU_XA';
        throw error;
      }

      await client.query(
        `INSERT INTO chitiettrangthaidonhang (dts_ma, ttdh_ma, ctttdh_thoidiem, ctttdh_ghichu)
         SELECT unnest($1::varchar[]), 'TTDH02', NOW(), 'Shop đã xác nhận đơn hàng'`,
        [danh_sach],
      );

      await client.query('COMMIT');
      return { danhSach: danh_sach };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },

  phanHoiDanhGia: async (dts_ma, ctsp_ma, kh_ma, phanhoi) => {
    const query = `UPDATE danhgiasanpham SET dgsp_phanhoi = $1 WHERE dts_ma = $2 AND ctsp_ma = $3 AND kh_ma = $4 RETURNING *`;
    const res = await pool.query(query, [phanhoi, dts_ma, ctsp_ma, kh_ma]);
    if (res.rowCount === 0) throw new Error("Không tìm thấy đánh giá này!");
    return { message: "Phản hồi thành công!" };
  },

  // 🟢 HÀM ĐÃ GỘP CẢ 2 LOẠI LỊCH SỬ
  getOrderDetailByShop: async (dts_ma) => {
    // 1. Lấy thông tin cơ bản + Lịch sử trạng thái (Cũ)
        const infoQuery = `
      SELECT 
        dts.dts_ma AS "DTS_Ma", dts.dts_ngaylap AS "NgayLap", dts.dts_thoidiemdukiengiao AS "NgayGiaoDuKien", dts.dts_ghichu AS "GhiChuShop", 
        dts.dts_tongtienhang AS "TongTienHang", 
        dts.dts_tienvanchuyen AS "TienVanChuyen", 
        dts.dts_tonggiamgiashop AS "GiamGiaShop",
        dts.dts_tonggiamgiavanchuyen AS "GiamGiaVanChuyen",
        dts.dts_tongtiengiamgia AS "TongTienGiamGia", 
        dts.dts_tongtienkhachhangthanhtoan AS "TongThanhToan", 
        dts.dts_tongtienphisan AS "TongTienPhiSan", 
        dts.dts_trangthaithanhtoan AS "TrangThaiThanhToan",
        
        dm.dm_ma AS "DM_Ma", dm.dm_ngaylap AS "NgayLapDonTong",
        kh.kh_ten AS "TenKhachHang", kh.kh_sdt AS "SdtKhachHang", kh.kh_email AS "EmailKhachHang",
        ttnh.ttnh_ten AS "TenNguoiNhan", ttnh.ttnh_sdt AS "SdtNguoiNhan", ttnh.ttnh_diachisnapshot AS "DiaChiGiao", ttnh.ttnh_ghichu AS "GhiChuKhach",
        dvvc.dvvc_ten AS "TenDVVC", kl.klkh_ten AS "TenMocKhoiLuong",
        mgg_s.mgg_shop_ten AS "TenVoucherShop", mgg_s.mgg_shop_phantramgiam AS "PhanTramGiamShop", mgg_s.mgg_shop_sotiengiamtoidamoilan AS "GiamToiDaShop",
        mgg_vc.mgg_vc_ten AS "TenVoucherVC", mgg_vc.mgg_vc_phantramgiam AS "PhanTramGiamVC", mgg_vc.mgg_vc_sotiengiamtoidamoilan AS "GiamToiDaVC",
        (SELECT json_agg(json_build_object(
          'Sp_Ma', sp.sp_ma, 'Ctsp_Ma', ctdh.ctsp_ma, 'TenSanPham', sp.sp_ten, 'TenPhanLoai', ctsp.ctsp_ten, 'SoLuong', ctdh.ctdh_soluong, 'DonGia', ctdh.ctdh_dongia, 'ThanhTien', ctdh.ctdh_thanhtien,
          'Image', (SELECT hasp_link FROM hinhanhsanpham WHERE ctsp_ma = ctsp.ctsp_ma ORDER BY hasp_laanhchinh DESC LIMIT 1),
          'DanhGia', (SELECT row_to_json(dg) FROM danhgiasanpham dg WHERE dg.dts_ma = dts.dts_ma AND dg.ctsp_ma = ctsp.ctsp_ma)
        )) FROM chitietdonhang ctdh JOIN chitietsanpham ctsp ON ctdh.ctsp_ma = ctsp.ctsp_ma JOIN sanpham sp ON ctsp.sp_ma = sp.sp_ma WHERE ctdh.dts_ma = dts.dts_ma) AS items,
        
        (SELECT json_agg(json_build_object(
          'ttdh_ma', ctttdh.ttdh_ma, 'ten_trang_thai', ttdh.ttdh_ten, 'thoi_diem', ctttdh.ctttdh_thoidiem, 'ghi_chu', ctttdh.ctttdh_ghichu
        ) ORDER BY ctttdh.ctttdh_thoidiem DESC) FROM chitiettrangthaidonhang ctttdh JOIN trangthaidonhang ttdh ON ctttdh.ttdh_ma = ttdh.ttdh_ma WHERE ctttdh.dts_ma = dts.dts_ma) AS lich_su_trang_thai

      FROM donhangtheoshop dts
      JOIN donhangkhachmua dm ON dts.dm_ma = dm.dm_ma JOIN khachhang kh ON dm.kh_ma = kh.kh_ma JOIN thongtinnhanhang ttnh ON dm.ttnh_ma = ttnh.ttnh_ma
      JOIN donvivanchuyen dvvc ON dts.dvvc_ma = dvvc.dvvc_ma JOIN khoiluongkienhang kl ON dts.klkh_ma = kl.klkh_ma
      LEFT JOIN magiamgia_shop mgg_s ON dts.mgg_shop_ma = mgg_s.mgg_shop_ma LEFT JOIN magiamgia_vanchuyen mgg_vc ON dts.mgg_vc_ma = mgg_vc.mgg_vc_ma
      WHERE dts.dts_ma = $1
    `;
    const infoRes = await pool.query(infoQuery, [dts_ma]);
    if (infoRes.rows.length === 0) return null;
    const orderDetail = infoRes.rows[0];

    // 2. Lấy Timeline chi tiết (Nhập/Xuất kho, Shipper...)
    const [timelineRes, nguCanh] = await Promise.all([
      pool.query(TIMELINE_SQL, [dts_ma]),
      layNguCanh(dts_ma),
    ]);

    orderDetail.timeline = ganLoTrinh(timelineRes.rows, nguCanh);
    orderDetail.loTrinh = loTrinhDayDu(nguCanh);
    return orderDetail;
  }
};

module.exports = DonHangShopModel;