const pool = require('../../config/db');

/* =========================================================
   Bỏ dấu tiếng Việt ngay trong SQL (không cần extension unaccent)
   → gõ "ao thun" vẫn tìm được "Áo thun"
   ========================================================= */
const NHOM_DAU = {
    a: 'áàảãạăắằẳẵặâấầẩẫậÁÀẢÃẠĂẮẰẲẴẶÂẤẦẨẪẬ',
    e: 'éèẻẽẹêếềểễệÉÈẺẼẸÊẾỀỂỄỆ',
    i: 'íìỉĩịÍÌỈĨỊ',
    o: 'óòỏõọôốồổỗộơớờởỡợÓÒỎÕỌÔỐỒỔỖỘƠỚỜỞỠỢ',
    u: 'úùủũụưứừửữựÚÙỦŨỤƯỨỪỬỮỰ',
    y: 'ýỳỷỹỵÝỲỶỸỴ',
    d: 'đĐ',
};
const TU = Object.values(NHOM_DAU).join('');
const DEN = Object.entries(NHOM_DAU)
    .map(([goc, ds]) => goc.repeat(ds.length))
    .join('');

// lower(translate(x, $6, $7)) → chuỗi không dấu, không phân biệt hoa/thường
const norm = (expr) => `lower(translate(${expr}, $6::text, $7::text))`;
const normKeyword = `lower(translate($2::text, $6::text, $7::text))`;

/* =========================================================
   CTE dùng chung: lọc + ảnh bìa + khoảng giá + trạng thái + ngày duyệt
   Tham số: $1 gh_ma, $2 q, $3 th_ma, $4 dmsp_ma,
            $5 status, $6 TU, $7 DEN
   ($8..$15 = lọc nâng cao, $16/$17 = LIMIT/OFFSET)
   ========================================================= */
const CTE = `
WITH sp_loc AS (
    SELECT
        sp.sp_ma, sp.sp_ten, sp.sp_mota,
        sp.sp_luotxem, sp.sp_luotthich, sp.sp_luotmua, sp.sp_diemdanhgiatrungbinh,
        sp.gh_ma, sp.th_ma, sp.dmsp_ma,
        th.th_ten,
        dm.dmsp_ten
    FROM sanpham sp
    LEFT JOIN thuonghieu th ON sp.th_ma = th.th_ma
    LEFT JOIN danhmucsanpham dm ON sp.dmsp_ma = dm.dmsp_ma
    WHERE sp.gh_ma = $1
      AND (
        $2::text IS NULL
        OR ${norm('sp.sp_ma')} LIKE '%' || ${normKeyword} || '%'
        OR ${norm('sp.sp_ten')} LIKE '%' || ${normKeyword} || '%'
        OR EXISTS (
            SELECT 1
            FROM chitietsanpham c
            WHERE c.sp_ma = sp.sp_ma
              AND ${norm('c.ctsp_ten')} LIKE '%' || ${normKeyword} || '%'
        )
      )
      AND ($3::text IS NULL OR sp.th_ma = $3)
      AND ($4::text IS NULL OR sp.dmsp_ma = $4)
),
anh_bia AS (
    SELECT DISTINCT ON (c.sp_ma)
        c.sp_ma,
        ha.hasp_link AS cover_url
    FROM chitietsanpham c
    JOIN hinhanhsanpham ha ON ha.ctsp_ma = c.ctsp_ma
    WHERE c.sp_ma IN (SELECT sp_ma FROM sp_loc)
    ORDER BY c.sp_ma, ha.hasp_laanhchinh DESC, ha.hasp_thutu ASC, ha.hasp_ma ASC
),
gia_ban AS (
    SELECT
        c.sp_ma,
        MIN(gb.gb_gia) AS min_price,
        MAX(gb.gb_gia) AS max_price
    FROM chitietsanpham c
    JOIN LATERAL (
        SELECT g.gb_gia
        FROM giabangoc g
        WHERE g.ctsp_ma = c.ctsp_ma
        ORDER BY g.gb_thoidiem DESC, g.gb_ma DESC
        LIMIT 1
    ) gb ON true
    WHERE c.sp_ma IN (SELECT sp_ma FROM sp_loc)
      AND gb.gb_gia > 0
    GROUP BY c.sp_ma
),
trang_thai AS (
    SELECT
        c.sp_ma,
        COUNT(DISTINCT c.ctsp_ma) AS so_phan_loai,
        CASE
            WHEN bool_or(l.ttctsp_ma = 'TTCTSP0002') THEN 'active'
            WHEN bool_or(l.ttctsp_ma = 'TTCTSP0001') THEN 'pending'
            WHEN bool_or(l.ttctsp_ma = 'TTCTSP0003') THEN 'suspended'
            ELSE 'draft'
        END AS status
    FROM chitietsanpham c
    LEFT JOIN LATERAL (
        SELECT x.ttctsp_ma
        FROM chitiettrangthaisanpham x
        WHERE x.ctsp_ma = c.ctsp_ma
        ORDER BY x.ctttsp_thoidiem DESC, x.ttctsp_ma DESC
        LIMIT 1
    ) l ON true
    WHERE c.sp_ma IN (SELECT sp_ma FROM sp_loc)
    GROUP BY c.sp_ma
),
/* Thời điểm được duyệt gần nhất (TTCTSP0002 = Đang bán) */
duyet AS (
    SELECT
        c.sp_ma,
        MAX(x.ctttsp_thoidiem) AS duyet_luc
    FROM chitietsanpham c
    JOIN chitiettrangthaisanpham x ON x.ctsp_ma = c.ctsp_ma
    WHERE c.sp_ma IN (SELECT sp_ma FROM sp_loc)
      AND x.ttctsp_ma = 'TTCTSP0002'
    GROUP BY c.sp_ma
),
base AS (
    SELECT
        s.*,
        COALESCE(tt.status, 'draft') AS status,
        COALESCE(tt.so_phan_loai, 0) AS so_phan_loai,
        COALESCE(s.sp_diemdanhgiatrungbinh, 0) AS sao_tb,
        ab.cover_url,
        gb.min_price,
        gb.max_price,
        dy.duyet_luc
    FROM sp_loc s
    LEFT JOIN trang_thai tt ON tt.sp_ma = s.sp_ma
    LEFT JOIN anh_bia ab ON ab.sp_ma = s.sp_ma
    LEFT JOIN gia_ban gb ON gb.sp_ma = s.sp_ma
    LEFT JOIN duyet dy ON dy.sp_ma = s.sp_ma
)
`;

const LOC_STATUS = `($5::text IS NULL OR status = $5)`;

/* =========================================================
   Lọc nâng cao: khoảng động do client gửi (null = không lọc)
   Giá: sản phẩm khớp khi KHOẢNG giá của nó giao với khoảng chọn
   ========================================================= */
const LOC_NANG_CAO = `
      AND ($8::numeric IS NULL OR COALESCE(base.sp_luotmua, 0) >= $8::numeric)
      AND ($9::numeric IS NULL OR COALESCE(base.sp_luotmua, 0) <= $9::numeric)
      AND ($10::numeric IS NULL OR COALESCE(base.sp_luotxem, 0) >= $10::numeric)
      AND ($11::numeric IS NULL OR COALESCE(base.sp_luotxem, 0) <= $11::numeric)
      AND ($12::numeric IS NULL OR base.max_price >= $12::numeric)
      AND ($13::numeric IS NULL OR base.min_price <= $13::numeric)
      AND ($14::numeric IS NULL OR base.sao_tb >= $14::numeric)
      AND ($15::numeric IS NULL OR base.sao_tb <= $15::numeric)`;

const SORT_MAP = {
    moi: `base.sp_ma DESC`,
    mua: `base.sp_luotmua DESC NULLS LAST, base.sp_ma DESC`,
    xem: `base.sp_luotxem DESC NULLS LAST, base.sp_ma DESC`,
    sao: `base.sao_tb DESC, base.sp_ma DESC`,
    gia_tang: `base.min_price ASC NULLS LAST, base.sp_ma DESC`,
    gia_giam: `base.max_price DESC NULLS LAST, base.sp_ma DESC`,
    duyet: `base.duyet_luc DESC NULLS LAST, base.sp_ma DESC`,
    duyet_cu: `base.duyet_luc ASC NULLS LAST, base.sp_ma DESC`,
};

const SanPhamModel = {
    // 1. Lấy tất cả sản phẩm của 1 Shop (giữ nguyên cho các trang khác dùng)
    getByGianHang: async (gh_ma) => {
        const query = `
            SELECT
                sp.sp_ma, sp.sp_ten, sp.sp_mota,
                sp.sp_luotxem, sp.sp_luotthich, sp.sp_luotmua, sp.sp_diemdanhgiatrungbinh,
                sp.gh_ma, sp.th_ma, sp.dmsp_ma,
                th.th_ten,
                dm.dmsp_ten
            FROM sanpham sp
            LEFT JOIN thuonghieu th ON sp.th_ma = th.th_ma
            LEFT JOIN danhmucsanpham dm ON sp.dmsp_ma = dm.dmsp_ma
            WHERE sp.gh_ma = $1
            ORDER BY sp.sp_ma DESC
        `;
        const result = await pool.query(query, [gh_ma]);
        return result.rows;
    },

    // 1b. Phân trang + tìm kiếm + lọc cơ bản + lọc nâng cao (khoảng động) + sắp xếp
    getPhanTrang: async ({
        gh_ma,
        q = null,
        th_ma = null,
        dmsp_ma = null,
        status = null,
        mua_tu = null,
        mua_den = null,
        xem_tu = null,
        xem_den = null,
        gia_tu = null,
        gia_den = null,
        sao_tu = null,
        sao_den = null,
        sort = null,
        page = 1,
        limit = 12,
    }) => {
        const pageNum = Math.max(1, Number(page) || 1);
        const limitNum = Math.min(100, Math.max(1, Number(limit) || 12));
        const offset = (pageNum - 1) * limitNum;
        const keyword = q && String(q).trim() ? String(q).trim() : null;

        // $1..$7 cho CTE, $8..$15 cho lọc nâng cao
        const baseParams = [
            gh_ma,
            keyword,
            th_ma || null,
            dmsp_ma || null,
            status || null,
            TU,
            DEN,
            mua_tu,
            mua_den,
            xem_tu,
            xem_den,
            gia_tu,
            gia_den,
            sao_tu,
            sao_den,
        ];

        const orderBy = SORT_MAP[sort] || SORT_MAP.moi;

        const { rows } = await pool.query(
            `${CTE}
             SELECT base.*, COUNT(*) OVER() AS total
             FROM base
             WHERE ${LOC_STATUS} ${LOC_NANG_CAO}
             ORDER BY ${orderBy}
             LIMIT $16 OFFSET $17`,
            [...baseParams, limitNum, offset]
        );

        let total;
        if (rows.length > 0) {
            total = Number(rows[0].total) || 0;
        } else {
            // Chỉ truyền 15 tham số → không còn $16/$17 "mồ côi"
            const countRes = await pool.query(
                `${CTE} SELECT COUNT(*)::int AS total FROM base WHERE ${LOC_STATUS} ${LOC_NANG_CAO}`,
                baseParams
            );
            total = countRes.rows[0]?.total || 0;
        }

        return {
            rows: rows.map(({ total: _total, ...rest }) => rest),
            total,
            page: pageNum,
            limit: limitNum,
            total_pages: Math.max(1, Math.ceil(total / limitNum)),
        };
    },

    // 1c. Khoảng thực tế của shop → dùng làm mốc cho các thanh trượt
    getKhoangLoc: async (gh_ma) => {
        const query = `
            WITH gia AS (
                SELECT
                    MIN(gb.gb_gia) AS min_price,
                    MAX(gb.gb_gia) AS max_price
                FROM chitietsanpham c
                JOIN sanpham sp ON sp.sp_ma = c.sp_ma
                JOIN LATERAL (
                    SELECT g.gb_gia
                    FROM giabangoc g
                    WHERE g.ctsp_ma = c.ctsp_ma
                    ORDER BY g.gb_thoidiem DESC, g.gb_ma DESC
                    LIMIT 1
                ) gb ON true
                WHERE sp.gh_ma = $1
                  AND gb.gb_gia > 0
            )
            SELECT
                COALESCE(MIN(sp.sp_luotmua), 0) AS mua_min,
                COALESCE(MAX(sp.sp_luotmua), 0) AS mua_max,
                COALESCE(MIN(sp.sp_luotxem), 0) AS xem_min,
                COALESCE(MAX(sp.sp_luotxem), 0) AS xem_max,
                COALESCE((SELECT min_price FROM gia), 0) AS gia_min,
                COALESCE((SELECT max_price FROM gia), 0) AS gia_max
            FROM sanpham sp
            WHERE sp.gh_ma = $1
        `;
        const { rows } = await pool.query(query, [gh_ma]);
        const r = rows[0] || {};

        return {
            mua: { min: Number(r.mua_min) || 0, max: Number(r.mua_max) || 0 },
            xem: { min: Number(r.xem_min) || 0, max: Number(r.xem_max) || 0 },
            gia: { min: Number(r.gia_min) || 0, max: Number(r.gia_max) || 0 },
        };
    },

    // 2. Lấy 1 sản phẩm
    getById: async (id) => {
        const query = `SELECT * FROM sanpham WHERE sp_ma = $1`;
        const result = await pool.query(query, [id]);
        return result.rows[0];
    },

    // 3. Sinh mã tự động (SP01, SP02...)
    getLatestMa: async () => {
        const query = `
            SELECT sp_ma FROM sanpham
            WHERE sp_ma ~ '^SP[0-9]+$'
            ORDER BY CAST(SUBSTRING(sp_ma FROM 3) AS INTEGER) DESC
            LIMIT 1
        `;
        const result = await pool.query(query);
        return result.rows[0] ? result.rows[0].sp_ma : null;
    },

    // 4. Thêm mới sản phẩm
    create: async (data) => {
        const query = `
            INSERT INTO sanpham (
                sp_ma, sp_ten, sp_mota, gh_ma, th_ma, dmsp_ma
            ) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *
        `;
        const values = [
            data.sp_ma,
            data.sp_ten,
            data.sp_mota,
            data.gh_ma,
            data.th_ma || null,
            data.dmsp_ma || null,
        ];
        const result = await pool.query(query, values);
        return result.rows[0];
    },

    // 5. Cập nhật sản phẩm (Chỉ cập nhật các trường cho phép)
    update: async (id, data) => {
        const query = `
            UPDATE sanpham
            SET sp_ten = $1, sp_mota = $2, th_ma = $3, dmsp_ma = $4
            WHERE sp_ma = $5
            RETURNING *
        `;
        const values = [
            data.sp_ten,
            data.sp_mota,
            data.th_ma || null,
            data.dmsp_ma || null,
            id,
        ];
        const result = await pool.query(query, values);
        return result.rows[0];
    },

    // 6. Xóa sản phẩm
    // ✅ SỬA LỖI: trước đây chỉ chạy "DELETE FROM sanpham", nên khi sản phẩm đã
    // được duyệt (có dòng trong chitiettrangthaisanpham) hoặc đã có ảnh/giá gốc,
    // Postgres chặn bằng FK và shop rơi vào ngõ cụt: xoá sản phẩm không được,
    // mà xoá phân loại cuối cùng cũng không được.
    // Giờ dọn toàn bộ bảng con trong 1 transaction, và báo lỗi thân thiện nếu
    // sản phẩm đã phát sinh đơn hàng / đánh giá (dữ liệu phải giữ lại).
    delete: async (id) => {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');

            const ctspRes = await client.query(
                'SELECT ctsp_ma FROM chitietsanpham WHERE sp_ma = $1',
                [id]
            );
            const ctspMas = ctspRes.rows.map((r) => r.ctsp_ma);

            if (ctspMas.length > 0) {
                // Chặn xoá nếu đã phát sinh dữ liệu giao dịch (không được xoá lịch sử)
                const usedRes = await client.query(
                    `SELECT
                        (SELECT COUNT(*) FROM chitietdonhang WHERE ctsp_ma = ANY($1::text[])) AS so_don,
                        (SELECT COUNT(*) FROM danhgiasanpham WHERE ctsp_ma = ANY($1::text[])) AS so_danhgia`,
                    [ctspMas]
                );
                const used = usedRes.rows[0];
                if (Number(used.so_don) > 0 || Number(used.so_danhgia) > 0) {
                    // catch bên dưới sẽ ROLLBACK
                    throw new Error(
                        'Không thể xóa sản phẩm vì đã phát sinh đơn hàng hoặc đánh giá. ' +
                        'Bạn chỉ có thể ngừng bán sản phẩm này.'
                    );
                }

                // Dọn các bảng con không có ON DELETE CASCADE
                await client.query('DELETE FROM chitiettrangthaisanpham WHERE ctsp_ma = ANY($1::text[])', [ctspMas]);
                await client.query('DELETE FROM hinhanhsanpham WHERE ctsp_ma = ANY($1::text[])', [ctspMas]);

                // Các bảng con có CASCADE nhưng xoá tường minh cho chắc chắn
                await client.query('DELETE FROM giabangoc WHERE ctsp_ma = ANY($1::text[])', [ctspMas]);
                await client.query('DELETE FROM giatrithuoctinh WHERE ctsp_ma = ANY($1::text[])', [ctspMas]);
                await client.query('DELETE FROM chitietgiohang WHERE ctsp_ma = ANY($1::text[])', [ctspMas]);
                await client.query('DELETE FROM chitietlichsutimkiem WHERE ctsp_ma = ANY($1::text[])', [ctspMas]);
                await client.query('DELETE FROM sanphamyeuthich WHERE ctsp_ma = ANY($1::text[])', [ctspMas]);

                await client.query('DELETE FROM chitietsanpham WHERE sp_ma = $1', [id]);
            }

            const query = 'DELETE FROM sanpham WHERE sp_ma = $1 RETURNING *';
            const result = await client.query(query, [id]);

            await client.query('COMMIT');
            return result.rows[0];
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    },
};

module.exports = SanPhamModel;