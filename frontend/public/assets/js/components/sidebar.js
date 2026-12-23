export function sidebar(user) {
  const path = location.pathname.replace(/\/+$/, "") || "/";
  const items = [
    ["speedometer2", "Trang chủ", "/"],
    ["shop", "Cửa hàng", "/stores"],
    ["box-seam", "Sản phẩm", "/products"],
    ["people", "Khách hàng", "/customers"],
    ["receipt", "Đơn hàng", "/orders"],
    ...(user?.role === "admin" || user?.role === "manager" ? [
      ["clipboard-check", "Báo cáo chốt ca", "/daily-reports"],
      ["person-badge", "Nhân viên", "/employees"],
      ["bar-chart", "Thống kê", "/analytics"],
      ["stars", "Trợ lý AI", "/ai"],
    ] : []),
  ];

  return `<aside class="sidebar" id="sidebar">
    <div class="brand"><img src="/assets/images/logo.svg" alt="" class="brand-logo"><span><strong>Smart Chain Store</strong><small>Assistant System</small></span></div>
    <div class="nav-section">Không gian làm việc</div>
    ${items.map(([icon, title, href]) => {
      const active = href === "/" ? path === "/" : path.startsWith(href);
      return `<a href="${href}" class="side-link ${active ? "active" : ""}" aria-label="${title}" title="${title}" ${active ? 'aria-current="page"' : ""}><i class="bi bi-${icon}"></i><span>${title}</span></a>`;
    }).join("")}
  </aside><div class="sidebar-backdrop" id="backdrop"></div>`;
}
