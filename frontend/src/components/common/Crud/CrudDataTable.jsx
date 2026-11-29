const alignClass = (align) =>
  align === "center"
    ? "text-center"
    : align === "right"
      ? "text-right"
      : "text-left";

/**
 * Bảng dữ liệu dùng chung.
 *
 * - Từ md trở lên: hiển thị bảng như cũ.
 * - Trên điện thoại: chuyển thành danh sách thẻ dọc (mỗi dòng 1 thẻ) để không
 *   phải cuộn ngang. Nội dung ô nào hiển thị trên thẻ được điều khiển bằng
 *   `col.card` (mặc định true). Cột đầu tiên luôn là tiêu đề của thẻ.
 */
const CrudDataTable = ({
  columns,
  data,
  loading,
  emptyText = "Chưa có dữ liệu.",
  onEdit,
  onDelete,
  keyField = "id",
  nameField = "name", // Tên hiển thị khi xóa (VD: 'th_ten')
  onRowClick, // Hàm xử lý khi click vào dòng
  selectedRowId, // ID của dòng đang được chọn
}) => {
  const colSpan = columns.length + 1;
  const titleCol = columns[0];
  const detailCols = columns.slice(1).filter((c) => c.card !== false);

  const cellValue = (col, item) =>
    col.render ? col.render(item) : item[col.key];

  const handleDelete = (item) => {
    const displayName = item[nameField] || item[columns[0].key];
    onDelete(item[keyField], displayName);
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-[#E2DED3] bg-white shadow-[0_1px_0_rgba(20,32,28,0.04)]">
      {/* ================= BẢNG: md trở lên ================= */}
      <div className="hidden overflow-x-auto md:block">
        <table className="table-card w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-[#E2DED3] bg-[#F7F5F0]">
              {columns.map((col, index) => (
                <th
                  key={index}
                  scope="col"
                  className={`h-11 px-6 text-[13px] font-semibold text-[#5B6661] ${alignClass(col.align)} ${col.width || ""}`}
                >
                  {col.label}
                </th>
              ))}
              <th
                scope="col"
                className="h-11 w-36 px-6 text-center text-[13px] font-semibold text-[#5B6661]"
              >
                Thao tác
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#EFEBE2]">
            {loading ? (
              <tr>
                <td colSpan={colSpan} className="px-6 py-14 text-center">
                  <div className="inline-flex items-center gap-3 text-sm text-[#7A857F]">
                    <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-[#E2DED3] border-t-[#F2A93B]" />
                    Đang tải dữ liệu...
                  </div>
                </td>
              </tr>
            ) : data.length === 0 ? (
              <tr>
                <td colSpan={colSpan} className="px-6 py-14 text-center">
                  <div className="flex flex-col items-center gap-2 text-[#7A857F]">
                    <span className="material-symbols-outlined text-[36px] text-[#C9C3B5]">
                      inbox
                    </span>
                    <p className="text-sm">{emptyText}</p>
                  </div>
                </td>
              </tr>
            ) : (
              data.map((item) => {
                const isSelected = selectedRowId === item[keyField];

                return (
                  <tr
                    key={item[keyField]}
                    onClick={() => onRowClick && onRowClick(item)}
                    className={`group transition-colors ${
                      onRowClick ? "cursor-pointer" : ""
                    } ${isSelected ? "bg-[#FDF3E1]" : "hover:bg-[#FAF8F3]"}`}
                  >
                    {columns.map((col, index) => (
                      <td
                        key={index}
                        className={`px-6 py-3.5 text-sm text-[#1B2421] ${alignClass(col.align)} ${
                          index === 0 && isSelected
                            ? "shadow-[inset_3px_0_0_0_#F2A93B]"
                            : ""
                        }`}
                      >
                        {cellValue(col, item)}
                      </td>
                    ))}

                    <td className="px-6 py-3.5 text-center">
                      <div className="flex items-center justify-center gap-1">
                        {onEdit && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation(); // Không kích hoạt onRowClick
                              onEdit(item);
                            }}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7A857F] transition-colors hover:bg-[#F1EEE6] hover:text-[#14201C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2A93B]"
                            title="Chỉnh sửa"
                            aria-label="Chỉnh sửa"
                          >
                            <span className="material-symbols-outlined text-[18px]">
                              edit
                            </span>
                          </button>
                        )}
                        {onDelete && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDelete(item);
                            }}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#9A5B45] transition-colors hover:bg-[#FBEDE4] hover:text-[#B42318] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B42318]/40"
                            title="Xóa"
                            aria-label="Xóa"
                          >
                            <span className="material-symbols-outlined text-[18px]">
                              delete
                            </span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* ================= THẺ: điện thoại ================= */}
      <div className="divide-y divide-[#EFEBE2] md:hidden">
        {loading ? (
          <div className="flex items-center justify-center gap-3 px-4 py-12 text-sm text-[#7A857F]">
            <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-[#E2DED3] border-t-[#F2A93B]" />
            Đang tải dữ liệu...
          </div>
        ) : data.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-12 text-center text-[#7A857F]">
            <span className="material-symbols-outlined text-[36px] text-[#C9C3B5]">
              inbox
            </span>
            <p className="text-sm">{emptyText}</p>
          </div>
        ) : (
          data.map((item) => {
            const isSelected = selectedRowId === item[keyField];

            return (
              <div
                key={item[keyField]}
                onClick={() => onRowClick && onRowClick(item)}
                className={`px-4 py-3.5 ${onRowClick ? "cursor-pointer" : ""} ${
                  isSelected ? "bg-[#FDF3E1]" : ""
                }`}
              >
                <div className="mb-2 pr-1 text-sm font-semibold leading-snug text-[#14201C] [overflow-wrap:anywhere]">
                  {cellValue(titleCol, item)}
                </div>

                {detailCols.length > 0 && (
                  <dl className="space-y-1.5">
                    {detailCols.map((col, index) => (
                      <div
                        key={index}
                        className="flex items-start justify-between gap-3 text-[13px]"
                      >
                        <dt className="shrink-0 text-[#7A857F]">{col.label}</dt>
                        <dd
                          className={`min-w-0 text-right text-[#1B2421] [overflow-wrap:anywhere] ${alignClass(col.align)}`}
                        >
                          {cellValue(col, item)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}

                {(onEdit || onDelete) && (
                  <div className="mt-3 flex items-center gap-2">
                    {onEdit && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEdit(item);
                        }}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E2DED3] bg-[#FBFAF7] px-3 py-2 text-[13px] font-medium text-[#3D4A44] active:bg-[#F1EEE6]"
                      >
                        <span className="material-symbols-outlined text-[17px]">
                          edit
                        </span>
                        Sửa
                      </button>
                    )}
                    {onDelete && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDelete(item);
                        }}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#EBD9CF] bg-[#FBEDE4] px-3 py-2 text-[13px] font-medium text-[#B42318] active:bg-[#F7E0D3]"
                      >
                        <span className="material-symbols-outlined text-[17px]">
                          delete
                        </span>
                        Xóa
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};

export default CrudDataTable;
