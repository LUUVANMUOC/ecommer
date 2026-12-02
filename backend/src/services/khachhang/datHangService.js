// backend/src/services/khachhang/datHangService.js
const pool = require('../../config/db');
const ThongTinNhanHangModel = require('../../models/khachhang/thongTinNhanHangModel');
const PhiVanChuyenService = require('./phiVanChuyenService');

// Hàm hỗ trợ format tiền tệ
const formatVND = (amount) => Number(amount).toLocaleString('vi-VN') + ' đ';
const formatLog = (title) => `\n================ [ ${title.toUpperCase()} ] ================`;

// Lỗi nghiệp vụ: controller trả đúng HTTP status thay vì 500.
const loiNghiepVu = (message, status = 422, code = 'DU_LIEU_KHONG_HOP_LE') => {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
};

// Sai số cho phép khi so phí ship client gửi lên với phí server tính lại.
// Chỉ để tránh lỗi làm tròn số thực, KHÔNG phải để nới lỏng kiểm tra.
const SAI_SO_PHI_SHIP = 1;

const DatHangService = {
  // =========================================================================
  // TÍNH LẠI TOÀN BỘ ĐƠN CỦA 1 SHOP, CHỈ DÙNG DỮ LIỆU TRONG DB
  // =========================================================================
  // Payload của client KHÔNG được tin: trước đây server ghi thẳng
  // subTotal, dvvc_ma, dc_layhangma, klkh_ma, finalShippingFee do client gửi,
  // nên gọi thẳng API có thể đặt đơn với ĐVVC không có kho, phí ship 0đ, giá
  // tự chọn. Hàm này dựng lại mọi con số từ DB rồi đối chiếu với những gì
  // client hiển thị; lệch thì từ chối cả đơn.
  tinhLaiDonHang: async (client, order, xa_ma_nhan) => {
    const gh_ma = order.gh_ma;

    // ---- 1. Giá và tồn kho: lấy từ DB, kiểm sản phẩm thuộc đúng shop ----
    //
    // Gộp các dòng trùng ctsp_ma trước khi kiểm tồn: nếu kiểm từng dòng riêng
    // thì 2 dòng 8 + 8 với tồn 10 đều "qua" nhưng cộng lại là 16 -> trừ kho
    // xuống số âm.
    const gop = new Map();
    for (const item of order.items || []) {
      const soLuong = Number(item.ctgh_soluong ?? item.soluong);
      if (!item.ctsp_ma || !Number.isInteger(soLuong) || soLuong <= 0) {
        throw loiNghiepVu(
          `Số lượng sản phẩm ${item.ctsp_ma || '(trống)'} không hợp lệ.`,
        );
      }
      gop.set(item.ctsp_ma, (gop.get(item.ctsp_ma) || 0) + soLuong);
    }

    const items = [];
    let subTotal = 0;

    for (const [ctsp_ma, soLuong] of gop) {
      const res = await client.query(
        `SELECT ctsp.ctsp_ma, ctsp.ctsp_ten, ctsp.ctsp_gianban,
                ctsp.ctsp_soluongton, sp.gh_ma
         FROM chitietsanpham ctsp
         JOIN sanpham sp ON ctsp.sp_ma = sp.sp_ma
         WHERE ctsp.ctsp_ma = $1
         FOR UPDATE OF ctsp`,
        [ctsp_ma],
      );
      const sp = res.rows[0];
      if (!sp) {
        throw loiNghiepVu(`Không tìm thấy sản phẩm ${ctsp_ma}.`);
      }
      if (sp.gh_ma !== gh_ma) {
        throw loiNghiepVu(
          `Sản phẩm ${ctsp_ma} không thuộc shop ${gh_ma}.`,
        );
      }
      if (Number(sp.ctsp_soluongton) < soLuong) {
        throw loiNghiepVu(
          `Sản phẩm "${sp.ctsp_ten}" chỉ còn ${sp.ctsp_soluongton}, ` +
            `không đủ ${soLuong}.`,
        );
      }

      const gia = Number(sp.ctsp_gianban);
      subTotal += gia * soLuong;
      // Giữ cả 2 tên trường: `soluong` cho phiVanChuyenService,
      // `ctgh_soluong` cho calculatePlatformFee và INSERT chitietdonhang.
      items.push({
        ctsp_ma: sp.ctsp_ma,
        ctsp_ten: sp.ctsp_ten,
        ctsp_gianban: gia,
        soluong: soLuong,
        ctgh_soluong: soLuong,
      });
    }

    if (items.length === 0) {
      throw loiNghiepVu(`Đơn của shop ${gh_ma} không có sản phẩm nào.`);
    }

    // ---- 2. Phí ship + ĐVVC + mốc KL: tính lại, đồng thời kiểm vùng phủ ----
    // calculateShippingFee tự chặn 422 KHONG_PHU_XA nếu ĐVVC của shop không
    // có kho tại xã lấy hàng hoặc xã giao hàng.
    const phiShip = await PhiVanChuyenService.calculateShippingFee(
      gh_ma,
      xa_ma_nhan,
      items,
      client,
    );

    // ---- 3. Voucher shop: phải thuộc shop, còn hiệu lực, đủ điều kiện ----
    let shopDiscount = 0;
    if (order.voucherShop) {
      const res = await client.query(
        `SELECT * FROM magiamgia_shop
         WHERE mgg_shop_ma = $1 AND gh_ma = $2
           AND mgg_shop_trangthai = TRUE
           AND mgg_shop_soluongconlai > 0
           AND (mgg_shop_thoidiembatdau IS NULL OR mgg_shop_thoidiembatdau <= NOW())
           AND (mgg_shop_thoidiemketthuc IS NULL OR mgg_shop_thoidiemketthuc >= NOW())`,
        [order.voucherShop, gh_ma],
      );
      const vc = res.rows[0];
      if (!vc) {
        throw loiNghiepVu(
          `Mã giảm giá ${order.voucherShop} không dùng được cho shop ${gh_ma}.`,
        );
      }
      if (subTotal >= Number(vc.mgg_shop_giatridontoithieu)) {
        shopDiscount = (subTotal * Number(vc.mgg_shop_phantramgiam)) / 100;
        const toiDa = Number(vc.mgg_shop_sotiengiamtoidamoilan || 0);
        if (toiDa > 0) shopDiscount = Math.min(shopDiscount, toiDa);
        shopDiscount = Math.min(shopDiscount, subTotal);
      }
    }

    // ---- 4. Voucher vận chuyển: còn hiệu lực, đủ điều kiện ----
    let shippingDiscount = 0;
    if (order.voucherVC) {
      const res = await client.query(
        `SELECT * FROM magiamgia_vanchuyen
         WHERE mgg_vc_ma = $1
           AND mgg_vc_trangthai = TRUE
           AND mgg_vc_soluongconlai > 0
           AND (mgg_vc_thoidiembatdau IS NULL OR mgg_vc_thoidiembatdau <= NOW())
           AND (mgg_vc_thoidiemketthuc IS NULL OR mgg_vc_thoidiemketthuc >= NOW())`,
        [order.voucherVC],
      );
      const vc = res.rows[0];
      if (!vc) {
        throw loiNghiepVu(`Mã giảm giá vận chuyển ${order.voucherVC} không dùng được.`);
      }
      if (subTotal >= Number(vc.mgg_vc_giatridontoithieu)) {
        shippingDiscount =
          (phiShip.shippingFee * Number(vc.mgg_vc_phantramgiam)) / 100;
        const toiDa = Number(vc.mgg_vc_sotiengiamtoidamoilan || 0);
        if (toiDa > 0) shippingDiscount = Math.min(shippingDiscount, toiDa);
        shippingDiscount = Math.min(shippingDiscount, phiShip.shippingFee);
      }
    }

    const finalShippingFee = phiShip.shippingFee - shippingDiscount;

    // ---- 5. Đối chiếu với con số client hiển thị cho khách ----
    // Nếu khách đã nhìn thấy một giá mà server tính ra giá khác, đặt hàng
    // luôn là sai (thu tiền khác với thứ khách đồng ý). Từ chối và buộc
    // frontend tính lại.
    const lech = [];
    const soSanh = (ten, client, server) => {
      if (client === undefined || client === null) return;
      if (Math.abs(Number(client) - Number(server)) > SAI_SO_PHI_SHIP) {
        lech.push(`${ten}: hiển thị ${formatVND(client)}, thực tế ${formatVND(server)}`);
      }
    };
    soSanh('Tiền hàng', order.subTotal, subTotal);
    soSanh('Phí ship gốc', order.originalShippingFee, phiShip.shippingFee);
    soSanh('Phí ship phải trả', order.finalShippingFee, finalShippingFee);
    soSanh('Giảm giá shop', order.shopDiscount, shopDiscount);
    soSanh('Giảm giá vận chuyển', order.shippingDiscount, shippingDiscount);

    if (order.dvvc_ma && order.dvvc_ma !== phiShip.dvvc_ma) {
      lech.push(
        `ĐVVC: hiển thị ${order.dvvc_ma}, thực tế ${phiShip.dvvc_ma}`,
      );
    }

    if (lech.length > 0) {
      const error = loiNghiepVu(
        `Thông tin đơn của shop ${gh_ma} đã thay đổi, vui lòng tải lại trang thanh toán. ` +
          lech.join('; '),
        409,
        'DU_LIEU_DA_THAY_DOI',
      );
      error.chiTiet = { gh_ma, lech };
      throw error;
    }

    // ---- 6. Trả về bộ số CHUẨN để ghi vào DB ----
    return {
      gh_ma,
      items,
      subTotal,
      shopDiscount,
      shippingDiscount,
      shippingFee: phiShip.shippingFee,
      finalShippingFee,
      voucherShop: order.voucherShop || null,
      voucherVC: order.voucherVC || null,
      klkh_ma: phiShip.klkh_ma,
      dc_layhangma: phiShip.dc_layhangma,
      dvvc_ma: phiShip.dvvc_ma,
    };
  },

  calculatePlatformFee: async (client, items) => {
    let totalPlatformFee = 0;
    let totalBasePrice = 0;
    console.log(`\n   💸 [TÍNH PHÍ SÀN CHO SHOP]`);

    for (const item of items) {
      const query = `
        SELECT p.psck_phantram 
        FROM chitietsanpham ctsp
        LEFT JOIN LATERAL (
            SELECT psck_phantram FROM phisanchieckhau 
            WHERE nh_ma = ctsp.nh_ma 
            ORDER BY psck_thoidiem DESC LIMIT 1
        ) p ON true
        WHERE ctsp.ctsp_ma = $1
      `;
      const res = await client.query(query, [item.ctsp_ma]);
      const itemTotalInclusive = Number(item.ctsp_gianban) * item.ctgh_soluong;

      if (res.rows.length > 0 && res.rows[0].psck_phantram) {
        const phantram = Number(res.rows[0].psck_phantram);

        // 🟢 THUẬT TOÁN MỚI: Tách giá gốc và phí sàn từ giá đã bao gồm phí
        // Giá gốc = Giá đã gồm phí / (1 + phí sàn / 100)
        const itemBasePrice = Math.round(itemTotalInclusive / (1 + phantram / 100));
        const fee = itemTotalInclusive - itemBasePrice;

        totalPlatformFee += fee;
        totalBasePrice += itemBasePrice;

        console.log(`      - Sản phẩm ${item.ctsp_ma}: Giá khách trả ${formatVND(itemTotalInclusive)} | Phí sàn ${phantram}% = ${formatVND(fee)} | Tiền shop nhận ${formatVND(itemBasePrice)}`);
      } else {
        totalBasePrice += itemTotalInclusive;
        console.log(`      - Sản phẩm ${item.ctsp_ma}: Không cấu hình phí sàn (0%) | Tiền shop nhận ${formatVND(itemTotalInclusive)}`);
      }
    }
    console.log(`      => TỔNG PHÍ SÀN SHOP NÀY: ${formatVND(totalPlatformFee)}`);
    console.log(`      => TỔNG TIỀN HÀNG GỐC (CHƯA PHÍ) SHOP NÀY: ${formatVND(totalBasePrice)}`);

    return { totalPlatformFee, totalBasePrice };
  },

  createOrder: async (payload) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      console.log(`\n🚀🚀🚀 BẮT ĐẦU QUÁ TRÌNH ĐẶT HÀNG 🚀🚀🚀`);

      // Mã đơn (DM…/DTS…) đang sinh bằng "lấy mã lớn nhất + 1". Nếu 2 khách
      // đặt cùng lúc, cả hai đọc cùng 1 mã lớn nhất -> cùng sinh 1 mã mới ->
      // 1 đơn bị lỗi khoá chính và khách nhận 500. Khoá advisory theo
      // transaction để xếp hàng phần cấp mã; tự nhả khi COMMIT/ROLLBACK.
      await client.query(
        `SELECT pg_advisory_xact_lock(hashtext('dat_hang_tao_ma'))`,
      );

      if (!Array.isArray(payload.orders) || payload.orders.length === 0) {
        throw loiNghiepVu('Đơn hàng không có sản phẩm nào.', 400, 'THIEU_SAN_PHAM');
      }

      // Chặn 1 shop xuất hiện 2 lần: nếu cho qua thì cùng 1 voucher shop bị
      // áp 2 lần (mỗi đơn trừ 1 lượt nhưng đều được giảm), và khách có thể
      // tách đơn để lách điều kiện "đơn tối thiểu".
      const trungShop = payload.orders
        .map((o) => o.gh_ma)
        .filter((ma, i, arr) => arr.indexOf(ma) !== i);
      if (trungShop.length > 0) {
        throw loiNghiepVu(
          `Đơn hàng có shop bị lặp: ${[...new Set(trungShop)].join(', ')}.`,
          400,
          'SHOP_BI_LAP',
        );
      }

      // 0. 🔒 ĐÓNG BĂNG ĐỊA CHỈ NHẬN HÀNG
      //    Clone dòng thongtinnhanhang + diachi thành bản ghi riêng của đơn.
      //    Nhờ vậy khách sửa/xóa địa chỉ trong sổ về sau không làm đổi đơn cũ.
      let ttnhSnapshotMa;
      try {
        ttnhSnapshotMa = await ThongTinNhanHangModel.cloneForOrder(
          client,
          payload.ttnh_ma,
          payload.kh_ma,
        );
      } catch (error) {
        // Địa chỉ không tồn tại / đã lưu trữ / của khách khác: lỗi dữ liệu
        // client gửi lên, không phải lỗi hệ thống.
        throw loiNghiepVu(
          error.message,
          400,
          'DIA_CHI_KHONG_HOP_LE',
        );
      }
      console.log(formatLog('0. ĐÓNG BĂNG ĐỊA CHỈ NHẬN HÀNG'));
      console.log(`   - Địa chỉ khách chọn: ${payload.ttnh_ma}`);
      console.log(`   - Bản sao lưu cho đơn: ${ttnhSnapshotMa}`);

      // Xã nhận hàng: đọc từ chính bản đóng băng, KHÔNG lấy từ payload
      // (nếu không khách có thể gửi xã khác với địa chỉ đã chọn).
      const xaRes = await client.query(
        `SELECT dc.xa_ma FROM thongtinnhanhang t
         JOIN diachi dc ON dc.dc_ma = t.dc_ma
         WHERE t.ttnh_ma = $1`,
        [ttnhSnapshotMa],
      );
      const xa_ma_nhan = xaRes.rows[0]?.xa_ma;
      if (!xa_ma_nhan) {
        throw loiNghiepVu(
          'Địa chỉ nhận hàng không xác định được xã/phường.',
          400,
          'DIA_CHI_KHONG_HOP_LE',
        );
      }

      // =====================================================================
      // 1. TÍNH LẠI TOÀN BỘ ĐƠN TỪ DB (chưa ghi gì ngoài bản đóng băng địa chỉ)
      //    Làm hết ở đây để nếu shop nào lỗi thì không có đơn nào được tạo.
      // =====================================================================
      const donDaTinh = [];
      for (const order of payload.orders) {
        console.log(formatLog(`1. KIỂM TRA & TÍNH LẠI ĐƠN SHOP: ${order.gh_ma}`));
        const daTinh = await DatHangService.tinhLaiDonHang(
          client,
          order,
          xa_ma_nhan,
        );
        donDaTinh.push(daTinh);
      }

      // Tổng tiền đơn = tổng tính lại từ DB (không dùng payload.finalTotal)
      const tongTienDon = donDaTinh.reduce(
        (sum, o) => sum + o.subTotal - o.shopDiscount + o.finalShippingFee,
        0,
      );

      // 2. Tạo mã đơn hàng tổng (DM_MA)
      const dmRes = await client.query(`SELECT dm_ma FROM donhangkhachmua ORDER BY dm_ma DESC LIMIT 1`);
      let newDmMa = 'DM00000001';
      if (dmRes.rows.length > 0) {
        const currentNum = parseInt(dmRes.rows[0].dm_ma.replace('DM', ''), 10);
        newDmMa = 'DM' + (currentNum + 1).toString().padStart(8, '0');
      }
      console.log(formatLog('2. TẠO ĐƠN HÀNG TỔNG (DONHANGKHACHMUA)'));
      console.log(`   - Mã đơn tổng mới: ${newDmMa}`);
      console.log(`   - Khách hàng: ${payload.kh_ma} | Địa chỉ (bản đóng băng): ${ttnhSnapshotMa}`);
      console.log(`   - Tổng tiền thanh toán (server tính): ${formatVND(tongTienDon)}`);
      if (
        payload.finalTotal !== undefined &&
        payload.finalTotal !== null &&
        Math.abs(Number(payload.finalTotal) - tongTienDon) > SAI_SO_PHI_SHIP
      ) {
        throw loiNghiepVu(
          `Tổng tiền đơn đã thay đổi (hiển thị ${formatVND(payload.finalTotal)}, ` +
            `thực tế ${formatVND(tongTienDon)}). Vui lòng tải lại trang thanh toán.`,
          409,
          'DU_LIEU_DA_THAY_DOI',
        );
      }

      await client.query(`
        INSERT INTO donhangkhachmua (dm_ma, dm_tongtien, kh_ma, ttnh_ma)
        VALUES ($1, $2, $3, $4)
      `, [newDmMa, tongTienDon, payload.kh_ma, ttnhSnapshotMa]);
      console.log(`   ✅ Đã insert thành công vào bảng donhangkhachmua.`);

      // ✅ Tự động tính ngày giao hàng dự kiến
      const deliveryDate = new Date();
      deliveryDate.setDate(deliveryDate.getDate() + 5);
      const formattedDeliveryDate = deliveryDate.toISOString().split('T')[0];
      console.log(`   - Ngày giao hàng dự kiến (Auto +5 ngày): ${formattedDeliveryDate}`);

      // 3. Duyệt qua từng Shop
      const shopKetQua = [];
      for (const order of donDaTinh) {
        console.log(formatLog(`3. GHI ĐƠN CỦA SHOP: ${order.gh_ma}`));

        // 🟢 Lấy về cả tiền gốc và phí sàn
        const { totalPlatformFee: platformFee, totalBasePrice } = await DatHangService.calculatePlatformFee(client, order.items);

        // Tạo mã DTS_MA
        const dtsRes = await client.query(`SELECT dts_ma FROM donhangtheoshop ORDER BY dts_ma DESC LIMIT 1`);
        let newDtsMa = 'DTS0000001';
        if (dtsRes.rows.length > 0) {
          const currentNum = parseInt(dtsRes.rows[0].dts_ma.replace('DTS', ''), 10);
          newDtsMa = 'DTS' + (currentNum + 1).toString().padStart(7, '0');
        }

        console.log(`   🚚 [CHI TIẾT PHÍ VẬN CHUYỂN & TỔNG TIỀN SHOP NÀY]`);
        console.log(`      - Tiền hàng khách trả (SubTotal): ${formatVND(order.subTotal)}`);
        console.log(`      - Tiền hàng gốc (Chưa gồm phí sàn): ${formatVND(totalBasePrice)}`);
        console.log(`      - Giảm giá từ Shop (Voucher Shop): -${formatVND(order.shopDiscount)}`);
        console.log(`      - Phí vận chuyển gốc (Trước giảm giá): ${formatVND(order.shippingFee)}`);
        console.log(`      - Giảm giá vận chuyển (Voucher VC): -${formatVND(order.shippingDiscount)}`);
        console.log(`      - Phí vận chuyển THỰC TẾ KHÁCH PHẢI TRẢ (finalShippingFee): ${formatVND(order.finalShippingFee)}`);

        if (order.voucherVC) {
          console.log(`      - Mã Voucher Vận chuyển áp dụng: ${order.voucherVC}`);
        }

        console.log(`      - Cân nặng (klkh_ma): ${order.klkh_ma} | ĐVVC: ${order.dvvc_ma}`);

        // Công thức tính tổng tiền khách phải trả cho Shop này:
        const finalAmountForShop = order.subTotal - order.shopDiscount + order.finalShippingFee;

        console.log(`      ------------------------------------------------`);
        console.log(`      💰 CÔNG THỨC KHÁCH TRẢ: (Tiền hàng) - (Giảm giá Shop) + (Phí Ship Thực Tế)`);
        console.log(`      💰 TÍNH TOÁN: ${formatVND(order.subTotal)} - ${formatVND(order.shopDiscount)} + ${formatVND(order.finalShippingFee)}`);
        console.log(`      => TỔNG KHÁCH TRẢ CHO SHOP NÀY: ${formatVND(finalAmountForShop)}`);
        console.log(`      ------------------------------------------------`);

        // 🟢 FIX: Thay order.subTotal thành totalBasePrice
        await client.query(`
          INSERT INTO donhangtheoshop (
            dts_ma, dts_thoidiemdukiengiao, dts_ghichu, 
            dts_tongtienhang, dts_tienvanchuyen, dts_tongtiengiamgia, 
            dts_tonggiamgiavanchuyen, dts_tonggiamgiashop,
            dts_tongtienkhachhangthanhtoan, dts_tongtienphisan, 
            dm_ma, gh_ma, mgg_shop_ma, mgg_vc_ma, 
            klkh_ma, dc_layhangma, dvvc_ma
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
        `, [
          newDtsMa, formattedDeliveryDate, payload.note,
          totalBasePrice, // <--- TIỀN HÀNG GỐC (CHƯA GỒM PHÍ SÀN)
          order.finalShippingFee, order.shopDiscount + order.shippingDiscount,
          order.shippingDiscount, // → dts_tonggiamgiavanchuyen
          order.shopDiscount,     // → dts_tonggiamgiashop
          finalAmountForShop, platformFee,
          newDmMa, order.gh_ma,
          order.voucherShop || null,
          order.voucherVC || null,
          order.klkh_ma, order.dc_layhangma, order.dvvc_ma
        ]);

        console.log(`   ✅ Đã insert thành công vào bảng donhangtheoshop.`);

        // 4. Insert chi tiết món hàng & Cập nhật kho
        console.log(`   🔄 [CHI TIẾT MÓN HÀNG & CẬP NHẬT KHO]`);
        for (const item of order.items) {
          await client.query(`
            INSERT INTO chitietdonhang (dts_ma, ctsp_ma, ctdh_soluong, ctdh_dongia, ctdh_thanhtien)
            VALUES ($1, $2, $3, $4, $5)
          `, [newDtsMa, item.ctsp_ma, item.ctgh_soluong, item.ctsp_gianban, item.ctsp_gianban * item.ctgh_soluong]);

          const prodInfo = await client.query(`SELECT ctsp_soluongton, ctsp_luotmua FROM chitietsanpham WHERE ctsp_ma = $1`, [item.ctsp_ma]);
          const oldStock = prodInfo.rows[0].ctsp_soluongton;
          const oldSold = prodInfo.rows[0].ctsp_luotmua;

          await client.query(`
            UPDATE chitietsanpham 
            SET ctsp_soluongton = ctsp_soluongton - $1,
                ctsp_luotmua = ctsp_luotmua + $1
            WHERE ctsp_ma = $2
          `, [item.ctgh_soluong, item.ctsp_ma]);

          console.log(`      - Món ${item.ctsp_ma} (${item.ctsp_ten}): Tồn kho: ${oldStock} -> CÒN LẠI: ${oldStock - item.ctgh_soluong}`);

          await client.query(`
            DELETE FROM chitietgiohang 
            WHERE kh_ma = $1 AND ctsp_ma = $2
          `, [payload.kh_ma, item.ctsp_ma]);
        }

        // 5. Cập nhật số lượng Voucher Shop
        if (order.voucherShop) {
          await client.query(`UPDATE magiamgia_shop SET mgg_shop_soluongconlai = mgg_shop_soluongconlai - 1 WHERE mgg_shop_ma = $1`, [order.voucherShop]);
        }

        // 6. Cập nhật số lượng Voucher Vận chuyển
        if (order.voucherVC) {
          await client.query(`UPDATE magiamgia_vanchuyen SET mgg_vc_soluongconlai = mgg_vc_soluongconlai - 1 WHERE mgg_vc_ma = $1`, [order.voucherVC]);
        }

        // 7. Thêm lịch sử trạng thái đơn hàng
        await client.query(`
          INSERT INTO chitiettrangthaidonhang (dts_ma, ttdh_ma, ctttdh_thoidiem, ctttdh_ghichu)
          VALUES ($1, $2, NOW(), $3)
        `, [newDtsMa, 'TTDH01', 'Khách hàng đặt đơn']);
        const shopInfo = await client.query(`SELECT gh_ten FROM gianhang WHERE gh_ma = $1`, [order.gh_ma]);
        shopKetQua.push({ dts_ma: newDtsMa, gh_ma: order.gh_ma, gh_ten: shopInfo.rows[0]?.gh_ten || order.gh_ma, tong_thanh_toan: finalAmountForShop });
       
      }

      await client.query('COMMIT');
      console.log(`\n✅✅✅ [THÀNH CÔNG] ĐÃ COMMIT TOÀN BỘ ĐƠN HÀNG ${newDmMa} VÀO DATABASE! ✅✅✅\n`);
      return { message: "Đặt hàng thành công!", dm_ma: newDmMa, shops: shopKetQua };

    } catch (error) {
      await client.query('ROLLBACK');
      console.error(`\n❌❌❌ [LỖI NGHIÊM TRỌNG] ĐÃ ROLLBACK TOÀN BỘ QUÁ TRÌNH ĐẶT HÀNG! ❌❌❌`);
      console.error(`Chi tiết lỗi:`, error);
      throw error;
    } finally {
      client.release();
    }
  }
};

module.exports = DatHangService;