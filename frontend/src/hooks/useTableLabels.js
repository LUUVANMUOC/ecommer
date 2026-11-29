// src/hooks/useTableLabels.js
// Tự gắn nhãn cột (data-label) cho các bảng có class "table-card".
//
// Vì sao cần: trên điện thoại CSS biến mỗi <tr> thành một thẻ dọc, mỗi ô cần
// biết nhãn cột của mình để hiển thị dạng "Nhãn: giá trị". Việc gắn nhãn được
// làm tự động để không phải sửa thủ công hàng trăm ô và không đụng vào logic.
//
// Mỗi ô được đánh thêm data-cell để CSS biết cách trình bày:
//   - "title": ô đầu tiên có nội dung → làm tiêu đề của thẻ
//   - "control": ô chỉ chứa checkbox/radio (cột chọn dòng) → canh trái, không nhãn
//   - "value": các ô còn lại → hiển thị "Nhãn: giá trị"
import { useEffect } from "react";

const TABLE_SELECTOR = "table.table-card";

// Nhãn không cần hiện vì đã quá rõ (cột nút thao tác)
const HIDDEN_LABELS = new Set(["thao tác", "thao tac", "hành động", "chức năng"]);

const isControlCell = (cell) => {
  if ((cell.innerText || "").trim()) return false;
  return Boolean(
    cell.querySelector(
      'input[type="checkbox"], input[type="radio"], [role="checkbox"]',
    ),
  );
};

/**
 * Dựng nhãn cho từng cột, xử lý cả bảng có tiêu đề nhiều tầng (rowspan/colspan).
 * Ví dụ bảng giá vận chuyển: hàng 1 là tuyến (Nội Miền / Liên Miền), hàng 2 là
 * khu vực (Nội Thành / Ngoại thành / Đặc biệt) → nhãn "Nội Miền · Nội Thành".
 */
const buildColumnLabels = (table) => {
  const headRows = Array.from(table.querySelectorAll("thead > tr"));
  if (!headRows.length) return [];

  // Lưới ô tiêu đề: grid[hàng][cột] = { text, rowStart }
  const grid = [];
  const lineAt = (r) => {
    if (!grid[r]) grid[r] = [];
    return grid[r];
  };

  headRows.forEach((row, r) => {
    const line = lineAt(r);
    let col = 0;
    Array.from(row.children).forEach((cell) => {
      while (line[col]) col += 1;
      const text = (cell.textContent || "").trim().replace(/\s+/g, " ");
      const colspan = Math.max(1, Number(cell.getAttribute("colspan") || 1));
      const rowspan = Math.max(1, Number(cell.getAttribute("rowspan") || 1));
      for (let dr = 0; dr < rowspan; dr += 1) {
        const target = lineAt(r + dr);
        for (let dc = 0; dc < colspan; dc += 1) {
          target[col + dc] = { text, rowStart: r };
        }
      }
      col += colspan;
    });
  });

  const width = grid.reduce((max, line) => Math.max(max, line.length), 0);
  const labels = [];
  for (let c = 0; c < width; c += 1) {
    const parts = [];
    grid.forEach((line, r) => {
      const cell = line ? line[c] : null;
      // Ô rowspan chỉ tính ở hàng bắt đầu, tránh lặp nhãn
      if (!cell || cell.rowStart !== r || !cell.text) return;
      if (parts[parts.length - 1] === cell.text) return;
      parts.push(cell.text);
    });
    labels.push(parts.join(" · "));
  }
  return labels;
};

/** Gắn nhãn + data-cell cho mọi ô dựa trên text của ô tiêu đề cùng cột */
const applyLabels = (table) => {
  const labels = buildColumnLabels(table);
  if (!labels.length) return;

  table.querySelectorAll("tbody > tr").forEach((row) => {
    let titleAssigned = false;
    let col = 0;

    Array.from(row.children).forEach((cell) => {
      const colspan = Number(cell.getAttribute("colspan") || 1);
      const label = labels[col] || "";
      col += Math.max(1, colspan);

      // Ô gộp cột (colspan) không có nhãn riêng: hiển thị nguyên khối
      if (colspan > 1) {
        cell.removeAttribute("data-label");
        cell.setAttribute("data-cell", "span");
        return;
      }

      // Cột chọn dòng: giữ checkbox, không gắn nhãn
      if (isControlCell(cell)) {
        cell.removeAttribute("data-label");
        cell.setAttribute("data-cell", "control");
        return;
      }

      // Ô hoàn toàn rỗng (VD: cột chọn dòng của đơn không được phép chọn)
      // → ẩn đi để thẻ gọn, không để lại khoảng trắng thừa.
      const hasAnyNode = Array.from(cell.childNodes).some(
        (node) =>
          (node.nodeType === 3 && node.textContent.trim()) || node.nodeType === 1,
      );
      if (!hasAnyNode) {
        cell.removeAttribute("data-label");
        cell.setAttribute("data-cell", "empty");
        return;
      }

      if (label && !HIDDEN_LABELS.has(label.toLowerCase())) {
        cell.setAttribute("data-label", label);
      } else {
        cell.removeAttribute("data-label");
      }

      // Ô nội dung đầu tiên làm tiêu đề thẻ
      const hasContent = Boolean(
        (cell.innerText || "").trim() ||
          cell.querySelector("img, svg, a, button"),
      );
      if (!titleAssigned && hasContent) {
        cell.setAttribute("data-cell", "title");
        titleAssigned = true;
      } else {
        cell.setAttribute("data-cell", "value");
      }
    });
  });

  // Dòng tổng kết (<tfoot>): hiển thị như một thẻ riêng, mỗi ô kèm nhãn cột
  table.querySelectorAll("tfoot > tr").forEach((row) => {
    let col = 0;
    Array.from(row.children).forEach((cell) => {
      const colspan = Number(cell.getAttribute("colspan") || 1);
      const label = labels[col] || "";
      col += Math.max(1, colspan);
      if (colspan > 1) {
        cell.removeAttribute("data-label");
        return;
      }
      if (label && !HIDDEN_LABELS.has(label.toLowerCase())) {
        cell.setAttribute("data-label", label);
      } else {
        cell.removeAttribute("data-label");
      }
    });
  });
};

const applyAll = () => {
  document.querySelectorAll(TABLE_SELECTOR).forEach(applyLabels);
};

export const useTableLabels = () => {
  useEffect(() => {
    applyAll();

    let pending = false;
    const schedule = () => {
      if (pending) return;
      pending = true;
      // Dùng setTimeout thay vì requestAnimationFrame: rAF bị hoãn khi tab ở
      // nền nên nhãn có thể không bao giờ được gắn.
      setTimeout(() => {
        pending = false;
        applyAll();
      }, 0);
    };

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        // Chỉ quan tâm thay đổi nằm trong bảng hoặc thêm bảng mới
        const target = mutation.target;
        const host =
          target.nodeType === 1
            ? target.closest?.(TABLE_SELECTOR)
            : target.parentElement?.closest?.(TABLE_SELECTOR);
        if (host) {
          schedule();
          return;
        }
        for (const node of mutation.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (
            node.matches?.(TABLE_SELECTOR) ||
            node.querySelector?.(TABLE_SELECTOR)
          ) {
            schedule();
            return;
          }
        }
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
};

export default useTableLabels;
