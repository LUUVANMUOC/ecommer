const pool = require('../../config/db');

const DongTienModel = {
  // 1. Lấy dữ liệu dòng tiền cho Admin
  getDongTienAdmin: async () => {
    const query = `
      SELECT 
        ptt.ptt_ma, 
        ptt.ptt_ngay_tat_toan, 
        ptt.ptt_trang_thai_thanh_toan,
        ptt.ptt_tong_tien_san AS tong_phi_san,
        ptt.ptt_tong_tien_shop AS tong_tien_shop,
        k.kho_ten AS ten_kho,
        (SELECT COUNT(*) FROM chitiet_tat_toan WHERE ptt_ma = ptt.ptt_ma) AS so_don_hang
      FROM phieu_tat_toan ptt
      JOIN kho k ON ptt.kho_ma = k.kho_ma
      ORDER BY ptt.ptt_ngay_tat_toan DESC
    `;
    const result = await pool.query(query);
    return result.rows;
  },

  // 2. Lấy dữ liệu dòng tiền cho một Shop cụ thể
  //
  // QUY ƯỚC SỐ TIỀN (đồng bộ với trang "Thống kê doanh thu"):
  //  - Giá bán của sản phẩm ĐÃ bao gồm phí sàn. Vì vậy:
  //      tien_hang_goc  = dts_tongtienhang + dts_tongtienphisan  → tiền khách trả
  //      phi_san        = dts_tongtienphisan                     → phần sàn giữ lại
  //      giam_gia_shop  = dts_tonggiamgiashop                    → shop tự giảm
  //      tien_shop_nhan = dts_tongtienhang - dts_tonggiamgiashop → shop thực nhận
  //    Nhờ đó luôn có: tien_hang_goc - phi_san - giam_gia_shop = tien_shop_nhan
  //    (trước đây tien_hang_goc lấy thẳng dts_tongtienhang nên phép trừ bị lệch
  //     đúng bằng phí sàn, khiến trang hiển thị "21.000 - 10.500 = 21.000".)
  //
  //  - Gộp theo dts_ma: một đơn có thể nằm trong nhiều phiếu tất toán (trả nhiều
  //    đợt). Dùng CTE gộp theo từng đợt rồi SUM/COUNT theo đơn để không bị nhân
  //    dòng khi một phiếu có nhiều QR.
  getDongTienShop: async (gh_ma) => {
    const query = `
      WITH dot AS (
        SELECT
          dts.dts_ma,
          ctt.ptt_ma,
          COALESCE(ctt.ctt_tien_shop, 0) AS tien_shop,
          COALESCE(ctt.ctt_tien_san, 0) AS tien_san,
          ptt.ptt_ngay_tat_toan AS ngay_tat_toan,
          ptt.ptt_trang_thai_thanh_toan AS ptt_trang_thai_thanh_toan,
          EXISTS (
            SELECT 1
            FROM qr_thanh_toan q
            WHERE q.ptt_ma = ctt.ptt_ma
              AND q.qr_loai = 'SHOP'
              AND q.gh_ma = dts.gh_ma
              AND q.qr_trang_thai = 'DA_THANH_TOAN'
          ) AS da_thanh_toan
        FROM donhangtheoshop dts
        JOIN chitiet_tat_toan ctt ON ctt.dts_ma = dts.dts_ma
        JOIN phieu_tat_toan ptt ON ptt.ptt_ma = ctt.ptt_ma
        WHERE dts.gh_ma = $1
          -- Chỉ lấy các đợt có phát sinh tiền trả cho SHOP. Phiếu cước tồn
          -- (CUOC_TON) hay phiếu chỉ thu của Sàn có ctt_tien_shop = 0 nên bị loại,
          -- tránh việc đơn hiện sai kỳ với "Thực nhận = 0".
          AND COALESCE(ctt.ctt_tien_shop, 0) > 0
      )
      SELECT
        dts.dts_ma,
        dts.dts_ngaylap,
        (COALESCE(dts.dts_tongtienhang, 0) + COALESCE(dts.dts_tongtienphisan, 0)) AS tien_hang_goc,
        COALESCE(dts.dts_tongtienphisan, 0) AS phi_san,
        COALESCE(dts.dts_tonggiamgiashop, 0) AS giam_gia_shop,
        (COALESCE(dts.dts_tongtienhang, 0) - COALESCE(dts.dts_tonggiamgiashop, 0)) AS tien_shop_nhan,
        g.ptt_ma,
        g.ngay_tat_toan,
        g.ptt_trang_thai_thanh_toan,
        g.so_dot,
        g.so_dot_da_thu,
        g.da_nhan_shop,
        g.da_nhan_san,
        g.tong_phai_thu_shop,
        g.tong_phai_thu_san,
        -- Tương thích ngược với frontend bản cũ.
        g.da_nhan_shop AS da_thu_shop,
        g.da_nhan_san AS da_thu_san,
        CASE
          WHEN g.so_dot_da_thu >= g.so_dot THEN 'DA_THANH_TOAN'
          ELSE 'CHUA_THANH_TOAN'
        END AS trang_thai_qr
      FROM donhangtheoshop dts
      JOIN (
        SELECT
          dts_ma,
          MAX(ptt_ma) AS ptt_ma,
          MAX(ngay_tat_toan) AS ngay_tat_toan,
          MAX(ptt_trang_thai_thanh_toan) AS ptt_trang_thai_thanh_toan,
          COUNT(DISTINCT ptt_ma)::int AS so_dot,
          -- Số đợt đã thanh toán. Đơn chỉ được coi là "đã vào tài khoản" khi
          -- so_dot_da_thu >= so_dot.
          COUNT(DISTINCT CASE WHEN da_thanh_toan THEN ptt_ma END)::int AS so_dot_da_thu,
          -- Tiền đã thực sự về tài khoản shop = tổng phần tiền shop của các đợt
          -- ĐÃ thanh toán. Đơn trả nhiều đợt phản ánh đúng phần đã nhận.
          COALESCE(SUM(CASE WHEN da_thanh_toan THEN tien_shop ELSE 0 END), 0) AS da_nhan_shop,
          COALESCE(SUM(CASE WHEN da_thanh_toan THEN tien_san ELSE 0 END), 0) AS da_nhan_san,
          COALESCE(SUM(tien_shop), 0) AS tong_phai_thu_shop,
          COALESCE(SUM(tien_san), 0) AS tong_phai_thu_san
        FROM dot
        GROUP BY dts_ma
      ) g ON g.dts_ma = dts.dts_ma
      WHERE dts.gh_ma = $1
      ORDER BY COALESCE(g.ngay_tat_toan, dts.dts_ngaylap) DESC
    `;
    const result = await pool.query(query, [gh_ma]);
    return result.rows;
  }
};

module.exports = DongTienModel;