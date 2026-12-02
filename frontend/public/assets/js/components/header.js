document.addEventListener("click", (event) => {
  const toggle = event.target instanceof Element ? event.target.closest("#sidebar-collapse-toggle") : null;
  if (!toggle) return;
  const shell = toggle.closest(".app-shell");
  if (!shell) return;
  const collapsed = shell.classList.toggle("sidebar-collapsed");
  toggle.setAttribute("aria-expanded", String(!collapsed));
  toggle.setAttribute("aria-label", collapsed ? "Mở rộng sidebar" : "Thu gọn sidebar");
  toggle.title = collapsed ? "Mở rộng sidebar" : "Thu gọn sidebar";
  toggle.innerHTML = `<i class="bi bi-layout-sidebar${collapsed ? "-inset" : ""}"></i>`;
});

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[char]));

export function header(user, stores, selected) {
  const admin = user?.role === "admin";
  const logged = !!user;
  const store = stores.find((item) => String(item.id) === String(selected));
  const path = location.pathname.replace(/\/+$/, "") || "/";
  const pageLabels = {
    "/": "Trang chủ",
    "/stores": "Cửa hàng",
    "/products": "Sản phẩm",
    "/customers": "Khách hàng",
    "/orders": "Đơn hàng",
    "/analytics": "Thống kê",
    "/ai": "Trợ lý AI",
  };
  const page = pageLabels[path] || "Trang chủ";
  const name = user?.username || user?.full_name || user?.name || "Người dùng";
  const role = user?.role === "admin" ? "Admin" : "staff";

  return `<header class="topbar">
    <button class="btn btn-light mobile-toggle me-3" id="menu-toggle" aria-label="Mở menu"><i class="bi bi-list"></i></button>
    <button class="btn btn-light sidebar-collapse-toggle me-3" id="sidebar-collapse-toggle" aria-label="Thu gọn sidebar" aria-expanded="true" title="Thu gọn sidebar"><i class="bi bi-layout-sidebar"></i></button>
    <nav aria-label="breadcrumb"><ol class="breadcrumb mb-0"><li class="breadcrumb-item"><a href="/" class="breadcrumb-home">Trang chủ</a></li>${page === "Trang chủ" ? "" : `<li class="breadcrumb-item active" aria-current="page">${page}</li>`}</ol></nav>
    <div class="ms-auto d-flex align-items-center gap-3">
      ${!logged ? "" : admin
        ? `<label class="visually-hidden" for="store-select">Chọn cửa hàng</label><select id="store-select" class="form-select form-select-sm" style="max-width:210px"><option value="">${stores.length ? "Chọn cửa hàng" : "Chưa có cửa hàng"}</option>${stores.map((item) => `<option value="${item.id}" ${String(item.id) === String(selected) ? "selected" : ""}>${escapeHtml(item.name)}${item.address ? ` — ${escapeHtml(item.address)}` : ""}</option>`).join("")}</select>`
        : `<span class="small text-muted"><i class="bi bi-shop me-1"></i>${escapeHtml(store?.name || "Chưa được phân công cửa hàng")}</span>`}
      <div class="avatar">${logged ? escapeHtml(name[0]?.toUpperCase() || "U") : "<i class='bi bi-person'></i>"}</div>
      <div class="user-caption d-none d-sm-block">${logged ? `${escapeHtml(name)} - ${role}` : "Chưa đăng nhập"}</div>
      <button class="btn btn-sm btn-outline-secondary ${logged ? "" : "d-none"}" id="logout" aria-label="Đăng xuất"><i class="bi bi-box-arrow-right"></i></button>
    </div>
  </header>`;
}
