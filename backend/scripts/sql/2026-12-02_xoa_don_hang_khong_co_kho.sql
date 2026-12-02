-- ============================================================
-- XOÁ ĐƠN HÀNG BỊ KẸT VÌ KHÔNG CÓ KHO CỦA ĐVVC
-- ============================================================
--
-- Bối cảnh: đơn đã ở TTDH01/TTDH02 nhưng ĐVVC mà shop chọn KHÔNG có kho
-- tại xã lấy hàng (hoặc xã giao hàng). Hệ thống vẫn ghi dvvc_ma của shop,
-- nhưng mọi truy vấn "kho phụ trách" lại join thuần theo xã nên đơn bị
-- đẩy sang kho của ĐVVC khác. Bảng giá cũng không có dòng cước tương ứng.
-- Kết quả: đơn nằm im ở TTDH02, không ai lấy, không huỷ được qua API.
--
-- Script này xoá sạch dữ liệu của những đơn đó (hoàn tồn kho, trả voucher).
--
-- ⚠️  ĐÂY CHỈ LÀ DỌN DỮ LIỆU, KHÔNG NGĂN LỖI QUAY LẠI.
--     Việc chặn tái diễn nằm ở kiểm tra vùng phủ trong code.
--
-- Cách chạy: Supabase SQL Editor, hoặc
--   psql "$DATABASE_URL" -f backend/scripts/sql/2026-12-02_xoa_don_hang_khong_co_kho.sql
--
-- Trước khi chạy: sửa danh sách mã DTS ở bước 1.
-- Toàn bộ nằm trong 1 transaction; lỗi giữa đường sẽ tự ROLLBACK.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. KHAI BÁO ĐƠN CẦN XOÁ  ← SỬA Ở ĐÂY
-- ------------------------------------------------------------
CREATE TEMP TABLE _don_xoa (dts_ma varchar(10) PRIMARY KEY) ON COMMIT DROP;
INSERT INTO _don_xoa (dts_ma) VALUES
  ('DTS0000006');

-- Giữ lại dm_ma + ttnh_ma (bản đóng băng địa chỉ) trước khi xoá đơn shop,
-- vì sau khi xoá donhangtheoshop sẽ không còn đường truy ngược.
CREATE TEMP TABLE _don_xoa_dm ON COMMIT DROP AS
SELECT DISTINCT dts.dm_ma, dm.ttnh_ma
FROM donhangtheoshop dts
JOIN donhangkhachmua dm ON dm.dm_ma = dts.dm_ma
WHERE dts.dts_ma IN (SELECT dts_ma FROM _don_xoa);

-- ------------------------------------------------------------
-- 2. CHỐT CHẶN AN TOÀN: chỉ xoá đơn CHƯA được lấy hàng
--    (TTDH03 trở lên = hàng đã rời shop, xoá sẽ sai sổ)
-- ------------------------------------------------------------
DO $$
DECLARE
  ds_sai text;
BEGIN
  SELECT string_agg(x.dts_ma || ' -> ' || COALESCE(x.tt, 'không có trạng thái'), ', ')
  INTO ds_sai
  FROM (
    SELECT d.dts_ma,
           (SELECT t.ttdh_ma
              FROM chitiettrangthaidonhang t
             WHERE t.dts_ma = d.dts_ma
             ORDER BY t.ctttdh_thoidiem DESC
             LIMIT 1) AS tt
      FROM _don_xoa d
  ) x
  WHERE x.tt IS NULL OR x.tt NOT IN ('TTDH01', 'TTDH02');

  IF ds_sai IS NOT NULL THEN
    RAISE EXCEPTION
      'DỪNG: đơn không ở TTDH01/TTDH02 (hoặc không tồn tại): %', ds_sai;
  END IF;
END $$;

-- ------------------------------------------------------------
-- 3. HOÀN TỒN KHO + GIẢM LƯỢT MUA
--    (đơn chưa lấy hàng nên hàng vẫn còn ở shop)
-- ------------------------------------------------------------
UPDATE chitietsanpham c
SET ctsp_soluongton = c.ctsp_soluongton + v.sl,
    ctsp_luotmua    = GREATEST(c.ctsp_luotmua - v.sl, 0)
FROM (
  SELECT ctsp_ma, SUM(ctdh_soluong) AS sl
  FROM chitietdonhang
  WHERE dts_ma IN (SELECT dts_ma FROM _don_xoa)
  GROUP BY ctsp_ma
) v
WHERE c.ctsp_ma = v.ctsp_ma;

-- ------------------------------------------------------------
-- 4. TRẢ LẠI LƯỢT DÙNG VOUCHER (nếu đơn có áp voucher)
-- ------------------------------------------------------------
UPDATE magiamgia_shop m
SET mgg_shop_soluongconlai = mgg_shop_soluongconlai + 1
FROM donhangtheoshop d
WHERE d.dts_ma IN (SELECT dts_ma FROM _don_xoa)
  AND d.mgg_shop_ma = m.mgg_shop_ma;

UPDATE magiamgia_vanchuyen m
SET mgg_vc_soluongconlai = mgg_vc_soluongconlai + 1
FROM donhangtheoshop d
WHERE d.dts_ma IN (SELECT dts_ma FROM _don_xoa)
  AND d.mgg_vc_ma = m.mgg_vc_ma;

-- ------------------------------------------------------------
-- 5. XOÁ CÁC BẢNG CON DÙNG KHOÁ NGOẠI "NO ACTION"
--    (các bảng CASCADE sẽ tự xoá ở bước 7)
-- ------------------------------------------------------------
DELETE FROM chitiet_chi_dvvc  WHERE dts_ma IN (SELECT dts_ma FROM _don_xoa);
DELETE FROM chitiet_tat_toan  WHERE dts_ma IN (SELECT dts_ma FROM _don_xoa);
DELETE FROM giu_tien_su_co    WHERE dts_ma IN (SELECT dts_ma FROM _don_xoa);
DELETE FROM vitridonhang      WHERE dts_ma IN (SELECT dts_ma FROM _don_xoa);
DELETE FROM danhgiasanpham    WHERE dts_ma IN (SELECT dts_ma FROM _don_xoa);

-- Phiếu sự cố gắn với đơn: xoá lá trước, phiếu sau.
DELETE FROM minhchungsuco
 WHERE ycxlsc_ma IN (SELECT ycxlsc_ma FROM yeucauxulysuco
                      WHERE dts_ma IN (SELECT dts_ma FROM _don_xoa));

DELETE FROM chitiettrangthaisuco
 WHERE ycxlsc_ma IN (SELECT ycxlsc_ma FROM yeucauxulysuco
                      WHERE dts_ma IN (SELECT dts_ma FROM _don_xoa));

DELETE FROM chiutrachnhiemsuco
 WHERE ycxlsc_ma IN (SELECT ycxlsc_ma FROM yeucauxulysuco
                      WHERE dts_ma IN (SELECT dts_ma FROM _don_xoa));

DELETE FROM qr_hoan_tien
 WHERE ht_ma IN (SELECT ht_ma FROM hoantien
                  WHERE ycxlsc_ma IN (SELECT ycxlsc_ma FROM yeucauxulysuco
                                       WHERE dts_ma IN (SELECT dts_ma FROM _don_xoa)));

DELETE FROM hoantien
 WHERE ycxlsc_ma IN (SELECT ycxlsc_ma FROM yeucauxulysuco
                      WHERE dts_ma IN (SELECT dts_ma FROM _don_xoa));

DELETE FROM yeucauxulysuco
 WHERE dts_ma IN (SELECT dts_ma FROM _don_xoa);

-- ------------------------------------------------------------
-- 6. XOÁ THÔNG BÁO CỦA ĐƠN
--    (tb_doituong_ma là varchar thường, không có FK)
-- ------------------------------------------------------------
DELETE FROM thongbao
 WHERE tb_doituong_loai = 'DON_HANG'
   AND tb_doituong_ma IN (SELECT dts_ma FROM _don_xoa);

-- ------------------------------------------------------------
-- 7. XOÁ ĐƠN SHOP
--    CASCADE tự dọn: chitietdonhang, chitiettrangthaidonhang, phieu_kho,
--    thongtinlayhang, thongtingiaohang, thongtinthanhtoan,
--    thongtintrungchuyen, danhgiashipper
-- ------------------------------------------------------------
DELETE FROM donhangtheoshop
 WHERE dts_ma IN (SELECT dts_ma FROM _don_xoa);

-- ------------------------------------------------------------
-- 8. XOÁ ĐƠN TỔNG NẾU KHÔNG CÒN ĐƠN SHOP NÀO TRỎ TỚI
-- ------------------------------------------------------------
DELETE FROM donhangkhachmua dm
 WHERE dm.dm_ma IN (SELECT dm_ma FROM _don_xoa_dm)
   AND NOT EXISTS (
     SELECT 1 FROM donhangtheoshop s WHERE s.dm_ma = dm.dm_ma
   );

-- ------------------------------------------------------------
-- 9. XOÁ ĐỊA CHỈ ĐÓNG BĂNG CỦA ĐƠN ĐÃ MẤT
--    Chỉ xoá bản clone tạo riêng cho đơn (ttnh_luu_tru = true) và
--    không còn ai dùng, để không đụng địa chỉ trong sổ của khách.
--
--    Thứ tự bắt buộc: xoá thongtinnhanhang TRƯỚC, rồi mới xoá diachi.
--    Nếu xoá diachi trước, điều kiện "không còn ai dùng" luôn sai vì
--    chính dòng thongtinnhanhang sắp xoá vẫn còn trỏ tới.
-- ------------------------------------------------------------
-- 9a. Chốt danh sách địa chỉ đóng băng cần xoá (trước khi xoá ttnh).
CREATE TEMP TABLE _diachi_xoa ON COMMIT DROP AS
SELECT t.dc_ma
  FROM thongtinnhanhang t
 WHERE t.ttnh_ma IN (SELECT ttnh_ma FROM _don_xoa_dm)
   AND t.ttnh_luu_tru = true
   AND NOT EXISTS (SELECT 1 FROM donhangkhachmua dm WHERE dm.ttnh_ma = t.ttnh_ma);

-- 9b. Xoá bản ghi địa chỉ nhận hàng đóng băng.
DELETE FROM thongtinnhanhang t
 WHERE t.ttnh_ma IN (SELECT ttnh_ma FROM _don_xoa_dm)
   AND t.ttnh_luu_tru = true
   AND NOT EXISTS (SELECT 1 FROM donhangkhachmua dm WHERE dm.ttnh_ma = t.ttnh_ma);

-- 9c. Xoá diachi nếu không còn ai trỏ tới.
DELETE FROM diachi dc
 WHERE dc.dc_ma IN (SELECT dc_ma FROM _diachi_xoa)
   AND NOT EXISTS (SELECT 1 FROM thongtinnhanhang x WHERE x.dc_ma = dc.dc_ma)
   AND NOT EXISTS (SELECT 1 FROM donhangtheoshop x WHERE x.dc_layhangma = dc.dc_ma)
   AND NOT EXISTS (SELECT 1 FROM gianhang x WHERE x.dc_ma = dc.dc_ma)
   AND NOT EXISTS (SELECT 1 FROM kho x WHERE x.dc_ma = dc.dc_ma);

COMMIT;

-- ------------------------------------------------------------
-- 10. KIỂM TRA LẠI (tất cả phải trả về 0 dòng)
-- ------------------------------------------------------------
SELECT 'don con lai' AS muc, dts_ma AS ma FROM donhangtheoshop
 WHERE dts_ma IN ('DTS0000006')
UNION ALL
SELECT 'trang thai con lai', dts_ma FROM chitiettrangthaidonhang
 WHERE dts_ma IN ('DTS0000006')
UNION ALL
SELECT 'chi tiet con lai', dts_ma FROM chitietdonhang
 WHERE dts_ma IN ('DTS0000006');
