// backend/scripts/xoaDonKhongCoKho.js
//
// Xoá đơn hàng bị kẹt vì ĐVVC mà shop chọn KHÔNG có kho tại xã lấy/giao hàng.
// Đơn như vậy nằm im ở TTDH02, không kho nào lấy, và không huỷ được qua API.
//
// Cách dùng (chạy trong thư mục backend):
//   node scripts/xoaDonKhongCoKho.js                       # xem trước, KHÔNG xoá
//   node scripts/xoaDonKhongCoKho.js --xoa                 # xoá thật
//   node scripts/xoaDonKhongCoKho.js --tu-dong             # tự tìm mọi đơn bị kẹt
//   node scripts/xoaDonKhongCoKho.js --xoa --tu-dong       # dọn hết đơn bị kẹt
//
// Tuỳ chọn:
//   --don=DTS0000006,DTS0000007   chỉ định đơn cụ thể (mặc định DTS0000006)
//
// Nguyên tắc:
//   - Mặc định CHỈ XEM TRƯỚC. Phải có --xoa mới ghi.
//   - Chỉ xoá đơn ở TTDH01/TTDH02 (hàng chưa rời shop). Đơn đã lấy hàng sẽ
//     bị chặn và báo rõ mã + trạng thái.
//   - Hoàn tồn kho, giảm lượt mua, trả lượt voucher trước khi xoá.
//   - Toàn bộ trong 1 transaction; lỗi giữa đường tự ROLLBACK.
'use strict';

const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const XOA = process.argv.includes('--xoa');
const TU_DONG = process.argv.includes('--tu-dong');

const thamSoDon = process.argv.find((a) => a.startsWith('--don='));
const DS_DON_CHI_DINH = thamSoDon
  ? thamSoDon.replace('--don=', '').split(',').map((s) => s.trim()).filter(Boolean)
  : ['DTS0000006'];

const FILE_SQL = path.resolve(
  __dirname,
  'sql/2026-12-02_xoa_don_hang_khong_co_kho.sql'
);

const laLocal = (host) => !host || /^(localhost|127\.0\.0\.1|::1)$/i.test(String(host));

const cauHinhDb = () => {
  const host = process.env.DB_HOST || 'localhost';
  const ssl = laLocal(host) ? false : { rejectUnauthorized: false };
  if (process.env.DATABASE_URL) {
    return { connectionString: process.env.DATABASE_URL, ssl };
  }
  return {
    user: process.env.DB_USER,
    host,
    database: process.env.DB_NAME,
    password: process.env.DB_PASS,
    port: Number(process.env.DB_PORT || 5432),
    ssl,
  };
};

// Tìm mọi đơn CHƯA lấy hàng (TTDH01/TTDH02) mà ĐVVC của đơn không phủ được
// một trong hai đầu: xã LẤY hàng (kho shop) hoặc xã GIAO hàng (địa chỉ khách).
//
// Chỉ xét đơn chưa lấy hàng vì đó là những đơn còn xoá được (hàng vẫn ở shop).
// Bắt cả 2 đầu: nếu chỉ bắt đầu lấy hàng thì bỏ sót đơn có kho lấy nhưng không
// có kho giao - đúng trường hợp "ĐVVC không có kho tại địa chỉ người mua".
const timDonBiKet = async (client) => {
  const res = await client.query(`
    SELECT dts.dts_ma,
           dts.dvvc_ma,
           dc_lay.xa_ma   AS xa_lay_ma,
           x_lay.xa_ten   AS xa_lay_ten,
           t_lay.tinh_ten AS tinh_lay_ten,
           dc_giao.xa_ma  AS xa_giao_ma,
           x_giao.xa_ten  AS xa_giao_ten,
           t_giao.tinh_ten AS tinh_giao_ten,
           (SELECT ttdh_ma FROM chitiettrangthaidonhang c
             WHERE c.dts_ma = dts.dts_ma
             ORDER BY c.ctttdh_thoidiem DESC LIMIT 1) AS tt,
           EXISTS (
             SELECT 1 FROM kho k
             JOIN diachi kd ON k.dc_ma = kd.dc_ma
             WHERE k.dvvc_ma = dts.dvvc_ma AND kd.xa_ma = dc_lay.xa_ma
           ) AS phu_lay,
           EXISTS (
             SELECT 1 FROM kho k
             JOIN diachi kd ON k.dc_ma = kd.dc_ma
             WHERE k.dvvc_ma = dts.dvvc_ma AND kd.xa_ma = dc_giao.xa_ma
           ) AS phu_giao
    FROM donhangtheoshop dts
    -- LEFT JOIN để đơn thiếu/đã xoá địa chỉ vẫn được báo là hỏng, thay vì
    -- bị INNER JOIN âm thầm loại khỏi danh sách (bỏ sót đơn kẹt).
    LEFT JOIN donhangkhachmua dm ON dm.dm_ma = dts.dm_ma
    LEFT JOIN thongtinnhanhang ttnh ON ttnh.ttnh_ma = dm.ttnh_ma
    LEFT JOIN diachi dc_giao ON dc_giao.dc_ma = ttnh.dc_ma
    LEFT JOIN xaphuong x_giao ON x_giao.xa_ma = dc_giao.xa_ma
    LEFT JOIN tinhtp t_giao ON t_giao.tinh_ma = x_giao.tinh_ma
    LEFT JOIN diachi dc_lay ON dc_lay.dc_ma = dts.dc_layhangma
    LEFT JOIN xaphuong x_lay ON x_lay.xa_ma = dc_lay.xa_ma
    LEFT JOIN tinhtp t_lay ON t_lay.tinh_ma = x_lay.tinh_ma
    WHERE (SELECT ttdh_ma FROM chitiettrangthaidonhang c
            WHERE c.dts_ma = dts.dts_ma
            ORDER BY c.ctttdh_thoidiem DESC LIMIT 1) IN ('TTDH01', 'TTDH02')
      AND (
        NOT EXISTS (
          SELECT 1 FROM kho k
          JOIN diachi kd ON k.dc_ma = kd.dc_ma
          WHERE k.dvvc_ma = dts.dvvc_ma AND kd.xa_ma = dc_lay.xa_ma
        )
        OR NOT EXISTS (
          SELECT 1 FROM kho k
          JOIN diachi kd ON k.dc_ma = kd.dc_ma
          WHERE k.dvvc_ma = dts.dvvc_ma AND kd.xa_ma = dc_giao.xa_ma
        )
      )
    ORDER BY dts.dts_ma
  `);
  return res.rows;
};

// Xem chi tiết các đơn sắp xoá: trạng thái, số dòng hàng, đã lấy hàng chưa.
const chiTietDon = async (client, dsDon) => {
  if (!dsDon.length) return [];
  const res = await client.query(
    `
    SELECT dts.dts_ma,
           dts.dvvc_ma,
           dts.gh_ma,
           (SELECT ttdh_ma FROM chitiettrangthaidonhang c
             WHERE c.dts_ma = dts.dts_ma
             ORDER BY c.ctttdh_thoidiem DESC LIMIT 1) AS tt,
           (SELECT COUNT(*)::int FROM chitietdonhang c WHERE c.dts_ma = dts.dts_ma) AS so_mon,
           (SELECT COUNT(*)::int FROM thongtinlayhang l WHERE l.dts_ma = dts.dts_ma) AS so_lay_hang
    FROM donhangtheoshop dts
    WHERE dts.dts_ma = ANY($1::varchar[])
    ORDER BY dts.dts_ma
  `,
    [dsDon]
  );
  return res.rows;
};

// Đọc file SQL, thay danh sách đơn, bỏ BEGIN/COMMIT/khối kiểm tra cuối
// (transaction do script này quản lý).
const docSql = (dsDon) => {
  let sql = fs.readFileSync(FILE_SQL, 'utf8');
  sql = sql.replace(/^\s*BEGIN;\s*$/m, '').replace(/^\s*COMMIT;\s*$/m, '');

  const danhSach = dsDon.map((ma) => `  ('${ma}')`).join(',\n');
  sql = sql.replace(
    /INSERT INTO _don_xoa \(dts_ma\) VALUES[\s\S]*?;/,
    `INSERT INTO _don_xoa (dts_ma) VALUES\n${danhSach};`
  );

  sql = sql.split('-- 10. KIỂM TRA LẠI')[0];
  return sql;
};

(async () => {
  console.log('==================================================');
  console.log(' XOÁ ĐƠN HÀNG KHÔNG CÓ KHO CỦA ĐVVC');
  console.log('==================================================');
  console.log(
    XOA
      ? '🚀 CHẾ ĐỘ XOÁ THẬT (--xoa)'
      : '👀 CHẾ ĐỘ XEM TRƯỚC — chưa xoá gì. Thêm --xoa để xoá thật.'
  );

  const client = new Client(cauHinhDb());
  await client.connect();

  try {
    let dsDon = DS_DON_CHI_DINH;

    if (TU_DONG) {
      const biKet = await timDonBiKet(client);
      console.log(
        `\n🔎 Tự dò: tìm thấy ${biKet.length} đơn bị kẹt ` +
          `(ĐVVC không có kho tại xã lấy hàng hoặc xã giao hàng).`
      );
      for (const r of biKet) {
        const dau = [];
        if (!r.phu_lay) {
          dau.push(
            `lấy hàng: ${r.xa_lay_ma}${r.xa_lay_ten ? ' (' + r.xa_lay_ten + ', ' + r.tinh_lay_ten + ')' : ''}`
          );
        }
        if (!r.phu_giao) {
          dau.push(
            `giao hàng: ${r.xa_giao_ma}${r.xa_giao_ten ? ' (' + r.xa_giao_ten + ', ' + r.tinh_giao_ten + ')' : ''}`
          );
        }
        console.log(
          `   ${r.dts_ma}  ${r.tt || '?'}  ĐVVC ${r.dvvc_ma}  thiếu kho tại ${dau.join(' | ')}`
        );
      }
      dsDon = biKet.map((r) => r.dts_ma);
    }

    if (!dsDon.length) {
      console.log('\n✅ Không có đơn nào cần xoá.');
      return;
    }

    const chiTiet = await chiTietDon(client, dsDon);
    console.log(`\n📋 Đơn sẽ xử lý (${chiTiet.length}):`);
    for (const r of chiTiet) {
      console.log(
        `   ${r.dts_ma}  shop ${r.gh_ma}  ĐVVC ${r.dvvc_ma}  ` +
          `trạng thái ${r.tt || '?'}  ${r.so_mon} món  ` +
          `đã phân công lấy: ${r.so_lay_hang > 0 ? 'CÓ' : 'chưa'}`
      );
    }

    const khongTonTai = dsDon.filter(
      (ma) => !chiTiet.some((r) => r.dts_ma === ma)
    );
    if (khongTonTai.length) {
      console.log(`\n⚠️  Không tìm thấy đơn: ${khongTonTai.join(', ')}`);
    }

    // Cảnh báo sớm: đơn đã lấy hàng sẽ bị SQL chặn. Báo trước để không
    // phải chạy --xoa rồi mới thấy lỗi.
    const biChan = chiTiet.filter((r) => r.tt && r.tt !== 'TTDH01' && r.tt !== 'TTDH02');
    if (biChan.length) {
      console.log('\n⛔ Các đơn sau KHÔNG xoá được (hàng đã rời shop):');
      for (const r of biChan) {
        console.log(`   ${r.dts_ma}  trạng thái ${r.tt}`);
      }
      console.log('   Bỏ các mã này khỏi danh sách rồi chạy lại.');
    }

    const thayDoi = await client.query(
      `SELECT
         (SELECT COUNT(*)::int FROM chitietdonhang
           WHERE dts_ma = ANY($1::varchar[])) AS so_dong_hang,
         (SELECT COUNT(*)::int FROM thongtinlayhang
           WHERE dts_ma = ANY($1::varchar[])) AS so_lay_hang`,
      [dsDon]
    );
    const tk = thayDoi.rows[0];
    console.log(
      `\n📊 Sẽ xoá ${tk.so_dong_hang} dòng hàng, ` +
        `${tk.so_lay_hang} bản ghi phân công lấy hàng; hoàn lại tồn kho tương ứng.`
    );

    if (!XOA) {
      console.log('\nℹ️  Chưa ghi gì. Chạy lại với --xoa để xoá thật.');
      return;
    }

    // Không xoá nếu còn đơn bị chặn -> tránh việc transaction chạy
    // được một nửa rồi mới lỗi (dù đã có rollback).
    if (biChan.length) {
      console.log('\n⛔ Dừng: còn đơn không đủ điều kiện xoá. Không ghi gì.');
      process.exitCode = 1;
      return;
    }

    if (!chiTiet.length) {
      console.log('\n✅ Không có đơn nào cần xoá.');
      return;
    }

    console.log('\n🗑️  Đang xoá trong 1 transaction...');
    await client.query('BEGIN');
    try {
      await client.query(docSql(dsDon));
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }

    console.log('✅ Đã xoá xong (đã COMMIT).');

    const conLai = await client.query(
      `SELECT COUNT(*)::int AS n FROM donhangtheoshop WHERE dts_ma = ANY($1::varchar[])`,
      [dsDon]
    );
    console.log(`📊 Kiểm tra lại: còn ${conLai.rows[0].n} đơn trong danh sách (mong đợi 0).`);
  } catch (error) {
    console.error('\n❌ Lỗi, đã ROLLBACK — không thay đổi dữ liệu:', error.message);
    process.exitCode = 1;
  } finally {
    await client.end();
  }
})().catch((error) => {
  console.error('❌ Không kết nối được DB:', error.message);
  process.exitCode = 1;
});
