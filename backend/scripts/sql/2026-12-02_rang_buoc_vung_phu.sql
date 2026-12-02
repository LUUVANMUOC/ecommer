-- ============================================================
-- RÀNG BUỘC CHỐNG TÁI DIỄN LỖI "ĐƠN KHÔNG CÓ KHO"
-- ============================================================
--
-- Chạy 1 lần trên Supabase (SQL Editor) hoặc bằng psql:
--   psql "$DATABASE_URL" -f backend/scripts/sql/2026-12-02_rang_buoc_vung_phu.sql
--
-- Gồm 2 ràng buộc, đều đã kiểm chứng trên dữ liệu hiện tại (0 dòng vi phạm):
--
--   B1. Mỗi shop chỉ chọn ĐUÔI 1 đơn vị vận chuyển.
--       Trước đây bảng gianhang_donvivanchuyen là quan hệ nhiều-nhiều và
--       code lấy `LIMIT 1` không ORDER BY -> chọn ĐVVC ngẫu nhiên.
--
--   B2. Mỗi xã chỉ có 1 kho trên mỗi ĐVVC.
--       Đây là điều kiện để "vùng phủ" có nghĩa: phủ xã X <=> có kho tại X.
--       Không đổi schema (không thêm cột kho.xa_ma), chỉ dùng trigger đọc
--       diachi.xa_ma để kiểm tra. Nhờ vậy không có dữ liệu nhân bản
--       (xa_ma nằm ở 2 nơi) nên không thể lệch.
--
-- ⚠️  Trigger chặn cả 2 đường có thể làm trùng: thêm kho mới, và sửa xã của
--     địa chỉ kho. Nếu chỉ chặn lúc thêm kho thì đổi địa chỉ vẫn tạo trùng.
--
-- An toàn: toàn bộ trong 1 transaction, lỗi sẽ tự ROLLBACK.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- B1. Mỗi shop chỉ 1 ĐVVC
-- ------------------------------------------------------------

-- Chốt chặn: không áp ràng buộc khi dữ liệu hiện có đã vi phạm.
DO $$
DECLARE ds text;
BEGIN
  SELECT string_agg(gh_ma || ' (' || n || ' ĐVVC)', ', ')
  INTO ds
  FROM (
    SELECT gh_ma, COUNT(*) AS n
    FROM gianhang_donvivanchuyen
    GROUP BY gh_ma
    HAVING COUNT(*) > 1
  ) x;

  IF ds IS NOT NULL THEN
    RAISE EXCEPTION
      'DỪNG: các shop sau đang chọn nhiều hơn 1 ĐVVC, phải dọn trước: %', ds;
  END IF;
END $$;

ALTER TABLE gianhang_donvivanchuyen
  DROP CONSTRAINT IF EXISTS ghdvvc_gh_unique;

ALTER TABLE gianhang_donvivanchuyen
  ADD CONSTRAINT ghdvvc_gh_unique UNIQUE (gh_ma);

COMMENT ON CONSTRAINT ghdvvc_gh_unique ON gianhang_donvivanchuyen IS
  'Mỗi shop chỉ chọn 1 ĐVVC. Sửa ĐVVC thì xoá dòng cũ rồi thêm dòng mới.';

-- ------------------------------------------------------------
-- B2. Mỗi xã chỉ 1 kho trên mỗi ĐVVC
-- ------------------------------------------------------------

-- Hàm lõi: có kho nào KHÁC của cùng ĐVVC đang đặt tại một địa chỉ thuộc xã
-- p_xa_ma hay không.
--
-- LƯU Ý QUAN TRỌNG: hàm này KHÔNG được join vào `kho` để lấy xã của địa chỉ
-- đang xét. Khi trigger chạy BEFORE INSERT, dòng kho mới chưa nằm trong bảng,
-- nên nếu join qua kho thì luôn không tìm thấy gì -> không chặn được.
-- Phải đi thẳng từ diachi (theo xã đã biết).
CREATE OR REPLACE FUNCTION kiem_tra_kho_trung_xa_theo_xa(
  p_dvvc_ma varchar,
  p_xa_ma   varchar,
  p_kho_ma  varchar DEFAULT NULL
) RETURNS TABLE (kho_ma varchar, kho_ten varchar, xa_ma varchar)
LANGUAGE sql STABLE AS $$
  SELECT k2.kho_ma, k2.kho_ten, d2.xa_ma
  FROM diachi d2
  JOIN kho k2 ON k2.dc_ma = d2.dc_ma      -- kho đặt tại địa chỉ đó
  WHERE d2.xa_ma = p_xa_ma
    AND k2.dvvc_ma = p_dvvc_ma
    AND (p_kho_ma IS NULL OR k2.kho_ma <> p_kho_ma)
  LIMIT 1;
$$;

-- Bản tiện dụng: nhận dc_ma rồi tự tra xã của địa chỉ đó.
-- Dùng cho trigger trên `kho` (lúc đó diachi đã có sẵn giá trị đúng).
CREATE OR REPLACE FUNCTION kiem_tra_kho_trung_xa(
  p_dvvc_ma varchar,
  p_dc_ma   varchar,
  p_kho_ma  varchar DEFAULT NULL
) RETURNS TABLE (kho_ma varchar, kho_ten varchar, xa_ma varchar)
LANGUAGE sql STABLE AS $$
  SELECT t.*
  FROM diachi d1
  JOIN LATERAL kiem_tra_kho_trung_xa_theo_xa(p_dvvc_ma, d1.xa_ma, p_kho_ma) t ON TRUE
  WHERE d1.dc_ma = p_dc_ma;
$$;

-- Trigger 1: khi THÊM kho hoặc ĐỔI địa chỉ / ĐVVC của kho.
CREATE OR REPLACE FUNCTION trg_kho_kiem_tra_xa() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE trung record;
BEGIN
  SELECT * INTO trung
  FROM kiem_tra_kho_trung_xa(NEW.dvvc_ma, NEW.dc_ma, NEW.kho_ma);

  IF FOUND THEN
    RAISE EXCEPTION
      'ĐVVC % đã có kho "%" (%) tại cùng xã. Mỗi xã chỉ được 1 kho trên mỗi ĐVVC.',
      NEW.dvvc_ma, trung.kho_ten, trung.kho_ma
      USING ERRCODE = 'unique_violation';
  END IF;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS kho_kiem_tra_xa ON kho;
CREATE TRIGGER kho_kiem_tra_xa
  BEFORE INSERT OR UPDATE OF dc_ma, dvvc_ma ON kho
  FOR EACH ROW EXECUTE FUNCTION trg_kho_kiem_tra_xa();

-- Trigger 2: khi ĐỔI XÃ của địa chỉ đang được dùng làm kho.
-- (Nếu thiếu trigger này thì sửa địa chỉ kho vẫn tạo được 2 kho cùng xã.)
--
-- ⚠️  Trong BEFORE UPDATE, bảng `diachi` vẫn còn giá trị CŨ. Vì vậy KHÔNG
--     được tra lại xã từ diachi mà phải dùng thẳng NEW.xa_ma.
CREATE OR REPLACE FUNCTION trg_diachi_kho_kiem_tra_xa() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  k record;
  trung record;
BEGIN
  -- Địa chỉ không phải của kho nào -> không cần kiểm tra
  FOR k IN SELECT kho_ma, kho_ten, dvvc_ma FROM kho WHERE dc_ma = NEW.dc_ma LOOP
    SELECT * INTO trung
    FROM kiem_tra_kho_trung_xa_theo_xa(k.dvvc_ma, NEW.xa_ma, k.kho_ma);

    IF FOUND THEN
      RAISE EXCEPTION
        'Không đổi được xã: ĐVVC % đã có kho "%" (%) tại xã %.',
        k.dvvc_ma, trung.kho_ten, trung.kho_ma, trung.xa_ma
        USING ERRCODE = 'unique_violation';
    END IF;
  END LOOP;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS diachi_kho_kiem_tra_xa ON diachi;
CREATE TRIGGER diachi_kho_kiem_tra_xa
  BEFORE UPDATE OF xa_ma ON diachi
  FOR EACH ROW
  WHEN (OLD.xa_ma IS DISTINCT FROM NEW.xa_ma)
  EXECUTE FUNCTION trg_diachi_kho_kiem_tra_xa();

-- ------------------------------------------------------------
-- Index hỗ trợ truy vấn vùng phủ
--   diachi(xa_ma) : tìm địa chỉ theo xã (đo: 0.61ms -> 0.19ms)
--   kho(dc_ma)    : nối kho -> địa chỉ
-- ------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_diachi_xa  ON diachi (xa_ma);
CREATE INDEX IF NOT EXISTS idx_kho_dc     ON kho (dc_ma);

COMMIT;

-- ------------------------------------------------------------
-- KIỂM TRA SAU KHI CHẠY
-- ------------------------------------------------------------
-- 1) Ràng buộc đã có chưa?
SELECT conname, pg_get_constraintdef(oid) AS dinh_nghia
FROM pg_constraint
WHERE conrelid = 'gianhang_donvivanchuyen'::regclass AND contype = 'u';

-- 2) Trigger đã có chưa?
SELECT event_object_table AS bang, trigger_name, action_timing, event_manipulation
FROM information_schema.triggers
WHERE trigger_name IN ('kho_kiem_tra_xa', 'diachi_kho_kiem_tra_xa')
ORDER BY 1;

-- 3) Không còn xã nào có 2 kho cùng 1 ĐVVC (phải trả về 0 dòng)
SELECT k.dvvc_ma, d.xa_ma, COUNT(*) AS so_kho
FROM kho k JOIN diachi d ON k.dc_ma = d.dc_ma
GROUP BY k.dvvc_ma, d.xa_ma
HAVING COUNT(*) > 1;
