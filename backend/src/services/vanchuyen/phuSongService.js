// backend/src/services/vanchuyen/phuSongService.js
//
// VÙNG PHỦ CỦA ĐƠN VỊ VẬN CHUYỂN
// ------------------------------------------------------------------
// Định nghĩa (chốt): ĐVVC phủ xã X  <=>  tồn tại kho của ĐVVC đó có địa chỉ
// tại xã X. Không nới lên cấp tỉnh / khu vực, vì làm vậy thì đơn có thể đi
// 150km mà phí vẫn tính như nội thành. Muốn phủ rộng thì thêm kho.
//
// Nguồn dữ liệu: kho.dvvc_ma -> kho.dc_ma -> diachi.xa_ma
//   (kho.dvvc_ma là NOT NULL + có FK + index idx_kho_dvvc)
//
// Hai hàm chính:
//   kiemTraPhuSong()  - dùng ở hot path (tính phí, đặt hàng). 1 query, 2 EXISTS.
//   chanDoanKhongPhu()- CHỈ gọi khi đã thất bại, để soạn thông điệp gợi ý.
const pool = require('../../config/db');

// Lỗi nghiệp vụ: controller đọc .status / .code / .chiTiet để trả đúng HTTP.
const loiNghiepVu = (message, { status = 422, code, chiTiet } = {}) => {
  const error = new Error(message);
  error.status = status;
  error.code = code || 'LOI_NGHIEP_VU';
  if (chiTiet) error.chiTiet = chiTiet;
  return error;
};

// Cho phép truyền client của transaction để đọc trong cùng transaction.
const chay = (client, sql, params) => (client || pool).query(sql, params);

const PhuSongService = {
  // Kiểm tra ĐVVC có kho tại xã lấy hàng VÀ xã giao hàng hay không.
  // Trả về { layHang, giaoHang } - không ném lỗi.
  kiemTraPhuSong: async (dvvc_ma, xa_ma_lay, xa_ma_giao, client = null) => {
    const res = await chay(
      client,
      `SELECT
         EXISTS (
           SELECT 1 FROM kho k
           JOIN diachi d ON d.dc_ma = k.dc_ma
           WHERE k.dvvc_ma = $1 AND d.xa_ma = $2
         ) AS lay_hang,
         EXISTS (
           SELECT 1 FROM kho k
           JOIN diachi d ON d.dc_ma = k.dc_ma
           WHERE k.dvvc_ma = $1 AND d.xa_ma = $3
         ) AS giao_hang`,
      [dvvc_ma, xa_ma_lay, xa_ma_giao],
    );
    const r = res.rows[0] || {};
    return { layHang: Boolean(r.lay_hang), giaoHang: Boolean(r.giao_hang) };
  },

  // Thông tin 1 xã: tên xã, tỉnh, khu vực - để soạn thông điệp.
  layThongTinXa: async (xa_ma, client = null) => {
    const res = await chay(
      client,
      `SELECT x.xa_ma, x.xa_ten, x.tinh_ma, t.tinh_ten, x.kvvc_ma,
              kv.kvvc_ten
       FROM xaphuong x
       LEFT JOIN tinhtp t ON x.tinh_ma = t.tinh_ma
       LEFT JOIN khuvucvanchuyen kv ON x.kvvc_ma = kv.kvvc_ma
       WHERE x.xa_ma = $1`,
      [xa_ma],
    );
    return res.rows[0] || null;
  },

  layTenDVVC: async (dvvc_ma, client = null) => {
    const res = await chay(
      client,
      `SELECT dvvc_ma, dvvc_ten FROM donvivanchuyen WHERE dvvc_ma = $1`,
      [dvvc_ma],
    );
    return res.rows[0] || null;
  },

  // Chẩn đoán: ĐVVC có kho ở cấp nào so với xã đang hỏi?
  // Dùng để gợi ý "có kho ở Hà Nội nhưng không ở xã này".
  chanDoanKhongPhu: async (dvvc_ma, xa_ma, client = null) => {
    const xa = await PhuSongService.layThongTinXa(xa_ma, client);
    if (!xa) return { cap: null, goiY: [] };

    const res = await chay(
      client,
      `SELECT
         EXISTS (
           SELECT 1 FROM kho k
           JOIN diachi d ON d.dc_ma = k.dc_ma
           WHERE k.dvvc_ma = $1 AND d.xa_ma = $2
         ) AS cung_xa,
         EXISTS (
           SELECT 1 FROM kho k
           JOIN diachi d ON d.dc_ma = k.dc_ma
           JOIN xaphuong x ON d.xa_ma = x.xa_ma
           WHERE k.dvvc_ma = $1 AND x.tinh_ma = $3
         ) AS cung_tinh,
         EXISTS (
           SELECT 1 FROM kho k
           JOIN diachi d ON d.dc_ma = k.dc_ma
           JOIN xaphuong x ON d.xa_ma = x.xa_ma
           WHERE k.dvvc_ma = $1 AND x.kvvc_ma = $4
         ) AS cung_kv,
         (SELECT COUNT(*)::int FROM kho k WHERE k.dvvc_ma = $1) AS tong_kho`,
      [dvvc_ma, xa_ma, xa.tinh_ma, xa.kvvc_ma],
    );
    const r = res.rows[0] || {};

    let cap = null;
    if (r.cung_xa) cap = 'xa';
    else if (r.cung_tinh) cap = 'tinh';
    else if (r.cung_kv) cap = 'kv';

    const goiY = [];
    if (cap === 'tinh') {
      goiY.push(
        `ĐVVC có kho ở ${xa.tinh_ten} nhưng không có kho tại xã ${xa.xa_ten}.`,
      );
    } else if (cap === 'kv') {
      goiY.push(
        `ĐVVC có kho trong khu vực ${xa.kvvc_ten || xa.kvvc_ma} nhưng không có kho tại ${xa.tinh_ten}.`,
      );
    } else if (Number(r.tong_kho) === 0) {
      goiY.push('ĐVVC này chưa có kho nào trên hệ thống.');
    } else {
      goiY.push(
        `ĐVVC không có kho tại ${xa.xa_ten}, ${xa.tinh_ten}.`,
      );
    }

    return {
      cap,
      cungXa: Boolean(r.cung_xa),
      cungTinh: Boolean(r.cung_tinh),
      cungKhuVuc: Boolean(r.cung_kv),
      tongKho: Number(r.tong_kho) || 0,
      xa,
      goiY,
    };
  },

  // Kiểm tra và NÉM lỗi nghiệp vụ nếu không phủ. Trả về thông tin xã để
  // nơi gọi dùng lại (tránh query lần 2).
  batBuocPhuSong: async ({
    dvvc_ma,
    xa_ma_lay,
    xa_ma_giao,
    client = null,
    vaiTro = 'lay',
  }) => {
    const phu = await PhuSongService.kiemTraPhuSong(
      dvvc_ma,
      xa_ma_lay,
      xa_ma_giao,
      client,
    );
    if (phu.layHang && phu.giaoHang) return phu;

    const dvvc = await PhuSongService.layTenDVVC(dvvc_ma, client);
    const tenDVVC = dvvc?.dvvc_ten || dvvc_ma;

    // Xã nào hỏng thì báo xã đó
    const laLayHang = !phu.layHang;
    const xaHong = await PhuSongService.layThongTinXa(
      laLayHang ? xa_ma_lay : xa_ma_giao,
      client,
    );
    const chanDoan = await PhuSongService.chanDoanKhongPhu(
      dvvc_ma,
      laLayHang ? xa_ma_lay : xa_ma_giao,
      client,
    );

    const tenXa = xaHong
      ? `${xaHong.xa_ten}${xaHong.tinh_ten ? ', ' + xaHong.tinh_ten : ''}`
      : (laLayHang ? xa_ma_lay : xa_ma_giao);

    const message = laLayHang
      ? `Đơn vị vận chuyển "${tenDVVC}" chưa có kho tại ${tenXa} nên không thể lấy hàng từ shop.`
      : `Đơn vị vận chuyển "${tenDVVC}" chưa có kho tại ${tenXa} nên không giao được tới địa chỉ này.`;

    throw loiNghiepVu(message, {
      status: 422,
      code: 'KHONG_PHU_XA',
      chiTiet: {
        dvvc_ma,
        dvvc_ten: tenDVVC,
        xa_ma: laLayHang ? xa_ma_lay : xa_ma_giao,
        xa_ten: xaHong?.xa_ten || null,
        tinh_ten: xaHong?.tinh_ten || null,
        vai_tro: laLayHang ? 'lay_hang' : 'giao_hang',
        cap_phu: chanDoan.cap,
        goiY: chanDoan.goiY,
      },
    });
  },

  // Cho màn hình cài đặt shop: ĐVVC nào dùng được cho xã của shop.
  danhSachDVVCKemVungPhu: async (dvvc_list, xa_ma_shop) => {
    if (!Array.isArray(dvvc_list) || dvvc_list.length === 0) return [];
    const res = await pool.query(
      `SELECT d.dvvc_ma,
              EXISTS (
                SELECT 1 FROM kho k
                JOIN diachi dc ON dc.dc_ma = k.dc_ma
                WHERE k.dvvc_ma = d.dvvc_ma AND dc.xa_ma = $2
              ) AS kha_dung
       FROM donvivanchuyen d
       WHERE d.dvvc_ma = ANY($1::varchar[])`,
      [dvvc_list, xa_ma_shop],
    );
    const theoMa = new Map(res.rows.map((r) => [r.dvvc_ma, Boolean(r.kha_dung)]));
    return dvvc_list.map((ma) => ({ dvvc_ma: ma, khaDung: theoMa.get(ma) === true }));
  },
};

PhuSongService.loiNghiepVu = loiNghiepVu;

module.exports = PhuSongService;
