// backend/src/services/khachhang/phiVanChuyenService.js
const pool = require('../../config/db');
const PhuSongService = require('../vanchuyen/phuSongService');

// Cho phép truyền client của transaction vào để đọc trong cùng transaction
// (datHangService cần tính lại phí ngay trước khi INSERT).
const chay = (db, sql, params) => (db || pool).query(sql, params);

// Tra 1 dòng cước MỚI NHẤT cho bộ khoá (dvvc, khu vực, tuyến, mốc KL).
//
// VÌ SAO PHẢI CÓ ORDER BY: bảng cuocphivanchuyen lưu LỊCH SỬ giá (mỗi lần
// ĐVVC đổi giá là INSERT thêm dòng, không UPDATE). Cùng 1 bộ khoá có thể có
// nhiều dòng. Nếu query không ORDER BY, PostgreSQL trả dòng theo thứ tự vật lý
// -> thường rơi vào dòng CŨ NHẤT, tức giá cũ. Đã có dữ liệu thật bị lệch:
// KV01+TVC01+KL01 có 100.000đ (cũ) và 7.000đ (mới) -> đang thu 100.000đ.
const layCuocMoiNhat = async (db, dvvc_ma, kvvc_ma, tvc_ma, klkh_ma) => {
  const res = await chay(
    db,
    `SELECT cpvc_gia
     FROM cuocphivanchuyen
     WHERE dvvc_ma = $1 AND kvvc_ma = $2 AND tvc_ma = $3 AND klkh_ma = $4
     ORDER BY cpvc_thoidiem DESC
     LIMIT 1`,
    [dvvc_ma, kvvc_ma, tvc_ma, klkh_ma],
  );
  return res.rows[0] ? Number(res.rows[0].cpvc_gia) : null;
};

// Giá 0đ là giá trị hợp lệ (miễn phí ship) nhưng chỉ khi có dòng cước thật.
// Không có dòng cước mà trả 0đ là bug: khách được ship miễn phí ngoài ý muốn.
const batBuocCoCuoc = (gia, moTa) => {
  if (gia === null || gia === undefined || Number.isNaN(gia)) {
    const error = new Error(
      `Đơn vị vận chuyển chưa cấu hình cước vận chuyển cho ${moTa}. ` +
        'Vui lòng chọn đơn vị vận chuyển khác hoặc liên hệ shop.',
    );
    error.status = 422;
    error.code = 'THIEU_CUOC_VAN_CHUYEN';
    throw error;
  }
  return gia;
};

const PhiVanChuyenService = {
  // db: tuỳ chọn - pool (mặc định) hoặc client của transaction.
  calculateShippingFee: async (gh_ma, xa_ma_nhan, items, db = pool) => {
    console.log(`\n📦 =======================================================`);
    console.log(`📦 BẮT ĐẦU TÍNH PHÍ VẬN CHUYỂN CHO SHOP: ${gh_ma}`);
    console.log(`📦 Xã nhận hàng của khách: ${xa_ma_nhan}`);
    console.log(`📦 =======================================================`);

    try {
      // =========================================================
      // BƯỚC 0: TỰ ĐỘNG TÍNH TỔNG KHỐI LƯỢNG (MAX THỰC TẾ & THỂ TÍCH)
      // =========================================================
      console.log(`\n⚖️ [BƯỚC 0: TÍNH TỔNG KHỐI LƯỢNG]`);
      let totalWeight = 0;

      for (const item of items) {
        // Chặn ngay số lượng không hợp lệ: nếu để NaN, totalWeight thành NaN
        // và PostgreSQL coi NaN là lớn hơn mọi số nên sẽ rơi nhầm vào mốc
        // khối lượng cao nhất, tính ra cước sai thay vì báo lỗi.
        const soLuong = Number(item.soluong);
        if (!Number.isInteger(soLuong) || soLuong <= 0) {
          const error = new Error(
            `Số lượng sản phẩm ${item.ctsp_ma || '(trống)'} không hợp lệ: ${item.soluong}`,
          );
          error.status = 400;
          error.code = 'SO_LUONG_KHONG_HOP_LE';
          throw error;
        }

        const prodRes = await chay(
          db,
          `SELECT * FROM chitietsanpham WHERE ctsp_ma = $1`,
          [item.ctsp_ma],
        );

        if (prodRes.rows.length === 0) {
          const error = new Error(`Không tìm thấy sản phẩm ${item.ctsp_ma}`);
          error.status = 404;
          error.code = 'KHONG_TIM_THAY_SAN_PHAM';
          throw error;
        }

        const prod = prodRes.rows[0];
        const actualWeight = prod.ctsp_khoiluong
          ? Number(prod.ctsp_khoiluong)
          : 1;

        // Kích thước (cm) - Tự động fallback về 0 nếu không có cột
        const d = prod.ctsp_chieudai ? Number(prod.ctsp_chieudai) : 0;
        const r = prod.ctsp_chieurong ? Number(prod.ctsp_chieurong) : 0;
        const c = prod.ctsp_chieucao ? Number(prod.ctsp_chieucao) : 0;

        // 🟢 CẬP NHẬT: Tính Dài x Rộng x Cao / 6000
        const volumeWeight = (d * r * c) / 600;

        // Lấy MAX giữa thực tế và thể tích
        const finalItemWeight = Math.max(actualWeight, volumeWeight);

        totalWeight += finalItemWeight * item.soluong;

        console.log(`   - Món: ${prod.ctsp_ten} (SL: ${item.soluong})`);
        console.log(`     + KL Thực tế: ${actualWeight} kg`);
        console.log(`     + Kích thước: ${d} x ${r} x ${c} cm`);
        console.log(
          `     + KL Thể tích: (${d} * ${r} * ${c}) / 600 = ${volumeWeight.toFixed(4)} kg`,
        );
        console.log(`     + KL Áp dụng (Max): ${finalItemWeight.toFixed(2)} kg`);
        console.log(
          `     + Tổng món này: ${finalItemWeight.toFixed(2)} * ${item.soluong} = ${(finalItemWeight * item.soluong).toFixed(2)} kg`,
        );
      }
      console.log(
        `   👉 TỔNG KHỐI LƯỢNG CỦA ĐƠN HÀNG: ${totalWeight.toFixed(2)} kg`,
      );

      // =========================================================
      // BƯỚC 1: Lấy ĐVVC và Xã của Shop
      // =========================================================
      // Shop chỉ chọn được 1 ĐVVC (ràng buộc UNIQUE(gh_ma) ở DB), nên
      // không còn tình trạng LIMIT 1 lấy ngẫu nhiên giữa nhiều ĐVVC.
      const shopInfoRes = await chay(
        db,
        `
          SELECT
              (SELECT dvvc_ma FROM gianhang_donvivanchuyen WHERE gh_ma = $1 LIMIT 1) AS dvvc_ma,
              (SELECT d.xa_ma FROM gianhang g JOIN diachi d ON g.dc_ma = d.dc_ma WHERE g.gh_ma = $1 LIMIT 1) AS xa_ma_shop,
              (SELECT d.dc_ma FROM gianhang g JOIN diachi d ON g.dc_ma = d.dc_ma WHERE g.gh_ma = $1 LIMIT 1) AS dc_layhangma
        `,
        [gh_ma],
      );
      const shopInfo = shopInfoRes.rows[0];

      if (!shopInfo || !shopInfo.dvvc_ma || !shopInfo.xa_ma_shop) {
        // Đây là lỗi cấu hình của shop (chưa chọn ĐVVC / chưa có địa chỉ lấy
        // hàng), không phải lỗi hệ thống -> 422 để khách thấy lý do.
        const error = new Error(
          !shopInfo || !shopInfo.dvvc_ma
            ? `Shop ${gh_ma} chưa chọn đơn vị vận chuyển nên chưa giao được.`
            : `Shop ${gh_ma} chưa có địa chỉ lấy hàng nên chưa giao được.`,
        );
        error.status = 422;
        error.code = 'SHOP_CHUA_CAU_HINH_VAN_CHUYEN';
        throw error;
      }
      const { dvvc_ma, xa_ma_shop, dc_layhangma } = shopInfo;

      console.log(`\n🏪 [BƯỚC 1: THÔNG TIN SHOP]`);
      console.log(`   - Đơn vị vận chuyển (dvvc_ma): ${dvvc_ma}`);
      console.log(`   - Xã của Shop (xa_ma_shop): ${xa_ma_shop}`);
      console.log(`   - Địa chỉ lấy hàng (dc_layhangma): ${dc_layhangma}`);

      // =========================================================
      // BƯỚC 1B: KIỂM TRA VÙNG PHỦ CỦA ĐVVC
      // =========================================================
      // ĐVVC phủ xã X <=> có kho tại xã X. Phải phủ cả 2 đầu:
      //   - xã shop (để lấy hàng)
      //   - xã khách (để giao hàng)
      // Nếu không phủ thì DỪNG ngay, không tra cước, không trả phí.
      // (batBuocPhuSong ném lỗi 422 kèm code KHONG_PHU_XA + gợi ý)
      const phuSong = await PhuSongService.kiemTraPhuSong(
        dvvc_ma,
        xa_ma_shop,
        xa_ma_nhan,
        db,
      );
      console.log(`\n🗺️ [BƯỚC 1B: VÙNG PHỦ CỦA ĐVVC ${dvvc_ma}]`);
      console.log(
        `   - Kho tại xã Shop  (${xa_ma_shop}): ${phuSong.layHang ? 'CÓ' : 'KHÔNG'}`,
      );
      console.log(
        `   - Kho tại xã Khách (${xa_ma_nhan}): ${phuSong.giaoHang ? 'CÓ' : 'KHÔNG'}`,
      );
      if (!phuSong.layHang || !phuSong.giaoHang) {
        await PhuSongService.batBuocPhuSong({
          dvvc_ma,
          xa_ma_lay: xa_ma_shop,
          xa_ma_giao: xa_ma_nhan,
          client: db,
        });
      }

      // =========================================================
      // BƯỚC 2: Lấy Khu vực & Miền của Khách và Shop
      // =========================================================
      const infoRes = await chay(
        db,
        `
          SELECT
              (SELECT kvvc_ma FROM xaphuong WHERE xa_ma = $1) AS kvvc_khach,
              (SELECT t.mien_ma FROM xaphuong x JOIN tinhtp t ON x.tinh_ma = t.tinh_ma WHERE x.xa_ma = $1) AS mien_khach,
              (SELECT kvvc_ma FROM xaphuong WHERE xa_ma = $2) AS kvvc_shop,
              (SELECT t.mien_ma FROM xaphuong x JOIN tinhtp t ON x.tinh_ma = t.tinh_ma WHERE x.xa_ma = $2) AS mien_shop
        `,
        [xa_ma_nhan, xa_ma_shop],
      );
      const info = infoRes.rows[0];

      if (!info || !info.kvvc_khach || !info.kvvc_shop) {
        const error = new Error(
          'Không xác định được khu vực vận chuyển của shop hoặc địa chỉ nhận hàng.',
        );
        error.status = 422;
        error.code = 'THIEU_KHU_VUC_VAN_CHUYEN';
        throw error;
      }

      console.log(`\n🗺️ [BƯỚC 2: XÁC ĐỊNH VỊ TRÍ & KHU VỰC]`);
      console.log(
        `   - KHÁCH: Khu vực [${info.kvvc_khach}] | Miền [${info.mien_khach}]`,
      );
      console.log(
        `   - SHOP:  Khu vực [${info.kvvc_shop}] | Miền [${info.mien_shop}]`,
      );

      // =========================================================
      // BƯỚC 3: Xác định Tuyến
      // =========================================================
      const isNoiMien = info.mien_shop === info.mien_khach;
      const tvc_ten = isNoiMien ? 'Nội miền' : 'Liên miền';

      const tuyenRes = await chay(
        db,
        `SELECT tvc_ma FROM tuyenvanchuyen WHERE tvc_ten ILIKE $1 LIMIT 1`,
        [`%${tvc_ten}%`],
      );
      if (tuyenRes.rows.length === 0) {
        const error = new Error(
          `Chưa cấu hình tuyến vận chuyển "${tvc_ten}".`,
        );
        error.status = 422;
        error.code = 'THIEU_TUYEN_VAN_CHUYEN';
        throw error;
      }
      const tvc_ma = tuyenRes.rows[0].tvc_ma;

      console.log(`\n🚚 [BƯỚC 3: XÁC ĐỊNH TUYẾN ĐƯỜNG]`);
      console.log(
        `   - So sánh Miền: ${info.mien_shop} === ${info.mien_khach} ? => ${isNoiMien ? 'ĐÚNG' : 'SAI'}`,
      );
      console.log(`   - Tuyến áp dụng: ${tvc_ten} (Mã: ${tvc_ma})`);

      // =========================================================
      // BƯỚC 4: Xác định Mốc khối lượng
      // =========================================================
      const klRes = await chay(
        db,
        `
          SELECT klkh_ma, klkh_ten, klkh_trongluongmin, klkh_trongluongmax
          FROM khoiluongkienhang
          WHERE $1 >= klkh_trongluongmin
            AND ($1 <= klkh_trongluongmax OR klkh_trongluongmax IS NULL OR klkh_trongluongmax = 0)
          ORDER BY klkh_trongluongmin DESC LIMIT 1
        `,
        [totalWeight],
      );

      if (klRes.rows.length === 0) {
        const error = new Error(
          `Đơn hàng nặng ${totalWeight.toFixed(2)} kg, vượt quá mốc khối lượng hệ thống hỗ trợ.`,
        );
        error.status = 422;
        error.code = 'VUOT_MOC_KHOI_LUONG';
        throw error;
      }

      const khoiLuongData = klRes.rows[0];
      const klkh_ma = khoiLuongData.klkh_ma;

      console.log(`\n⚖️ [BƯỚC 4: XÁC ĐỊNH MỐC KHỐI LƯỢNG]`);
      console.log(`   - Tổng KL thực tế: ${totalWeight.toFixed(2)} kg`);
      console.log(
        `   - Mốc khớp: [${khoiLuongData.klkh_ten}] (Từ ${khoiLuongData.klkh_trongluongmin} kg đến ${khoiLuongData.klkh_trongluongmax === null ? 'Max' : khoiLuongData.klkh_trongluongmax} kg)`,
      );
      console.log(`   - Mã mốc KL (klkh_ma): ${klkh_ma}`);

      // =========================================================
      // BƯỚC 5: Tra giá và tính toán
      // =========================================================
      let finalFee = 0;
      let logExplanation = '';

      console.log(`\n💰 [BƯỚC 5: TRA GIÁ CƯỚC VẬN CHUYỂN]`);
      console.log(
        `   - Tham số tra cứu: ĐVVC [${dvvc_ma}], Khu vực Khách [${info.kvvc_khach}], Tuyến [${tvc_ma}], Mốc KL [${klkh_ma}]`,
      );

      const moTaCuoc = `khu vực ${info.kvvc_khach}, tuyến ${tvc_ma}, mốc ${klkh_ma}`;

      if (
        khoiLuongData.klkh_trongluongmax === null ||
        Number(khoiLuongData.klkh_trongluongmax) === 0
      ) {
        // Trường hợp mốc Max = Null (Mỗi 0.5kg tiếp theo)
        console.log(
          `   => Rơi vào nhánh: MỐC KHÔNG GIỚI HẠN (Tính theo block 0.5kg)`,
        );

        const giaBlockRaw = await layCuocMoiNhat(
          db,
          dvvc_ma,
          info.kvvc_khach,
          tvc_ma,
          klkh_ma,
        );
        const giaBlock = batBuocCoCuoc(giaBlockRaw, moTaCuoc);
        console.log(
          `      + Giá mỗi block 0.5kg tiếp theo: ${giaBlock.toLocaleString('vi-VN')} đ`,
        );

        const klTruocRes = await chay(
          db,
          `SELECT klkh_ma FROM khoiluongkienhang WHERE klkh_trongluongmax = $1`,
          [khoiLuongData.klkh_trongluongmin],
        );
        let giaCoBan = 0;
        if (klTruocRes.rows.length > 0) {
          const giaTruocRaw = await layCuocMoiNhat(
            db,
            dvvc_ma,
            info.kvvc_khach,
            tvc_ma,
            klTruocRes.rows[0].klkh_ma,
          );
          // Mốc trước bắt buộc phải có cước, nếu không thì không
          // tính được giá cơ bản -> báo lỗi thay vì coi như 0đ.
          giaCoBan = batBuocCoCuoc(
            giaTruocRaw,
            `mốc ${klTruocRes.rows[0].klkh_ma} (giá cơ bản để cộng block)`,
          );
        }
        console.log(
          `      + Giá cước cơ bản (của mốc trước): ${giaCoBan.toLocaleString('vi-VN')} đ`,
        );

        const kgVuot =
          totalWeight - Number(khoiLuongData.klkh_trongluongmin);
        const soBlock = Math.ceil(kgVuot / 0.5);

        finalFee = giaCoBan + soBlock * giaBlock;
        logExplanation = `Rơi vào mốc [${khoiLuongData.klkh_ten}]. Cước cơ bản: ${giaCoBan.toLocaleString('vi-VN')}đ + (${soBlock} block x ${giaBlock.toLocaleString('vi-VN')}đ) = ${finalFee.toLocaleString('vi-VN')}đ`;

        console.log(
          `      + KL vượt mốc: ${totalWeight.toFixed(2)} - ${khoiLuongData.klkh_trongluongmin} = ${kgVuot.toFixed(2)} kg`,
        );
        console.log(
          `      + Số block 0.5kg (Làm tròn lên): Math.ceil(${kgVuot.toFixed(2)} / 0.5) = ${soBlock} block`,
        );
      } else {
        console.log(`   => Rơi vào nhánh: MỐC CỐ ĐỊNH`);
        const giaRaw = await layCuocMoiNhat(
          db,
          dvvc_ma,
          info.kvvc_khach,
          tvc_ma,
          klkh_ma,
        );
        finalFee = batBuocCoCuoc(giaRaw, moTaCuoc);
        logExplanation = `Rơi vào mốc [${khoiLuongData.klkh_ten}]. Tính giá cố định: ${finalFee.toLocaleString('vi-VN')}đ`;
      }

      console.log(`\n🎯 [TỔNG KẾT TÍNH TOÁN]`);
      console.log(`   - Cách tính: ${logExplanation}`);
      console.log(` 💰 [CƯỚC PHÍ SHOP NÀY]: ${finalFee.toLocaleString('vi-VN')} đ`);
      console.log(`📦 =======================================================\n`);

      // ✅ TRẢ VỀ THÔNG TIN CHO FRONTEND ĐỂ LƯU ĐƠN HÀNG
      return {
        shippingFee: finalFee,
        dvvc_ma,
        klkh_ma,
        dc_layhangma,
        xa_ma_lay: xa_ma_shop,
      };
    } catch (error) {
      console.log(` ❌ [LỖI TÍNH PHÍ SHOP ${gh_ma}]: ${error.message}`);
      console.log(`📦 =======================================================\n`);
      throw error;
    }
  },
};

module.exports = PhiVanChuyenService;
