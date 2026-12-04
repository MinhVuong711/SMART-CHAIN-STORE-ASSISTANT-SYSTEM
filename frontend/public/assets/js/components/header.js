import { logout } from "../core/auth.js";
import { changePassword, getMyProfile } from "../services/auth.service.js";
import { toast } from "./toast.js";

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

function profileField(label, value, wide = false) {
  return `<div class="account-profile-field ${wide ? "account-profile-field-wide" : ""}"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value || "Chưa cập nhật")}</strong></div>`;
}

function profileDate(value) {
  if (!value) return "Chưa cập nhật";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Chưa cập nhật"
    : new Intl.DateTimeFormat("vi-VN").format(date);
}

function profileTenure(value) {
  if (!value) return "Chưa có dữ liệu ngày tạo tài khoản";
  const started = new Date(value);
  if (Number.isNaN(started.getTime())) return "Chưa có dữ liệu ngày tạo tài khoản";
  const now = new Date();
  if (started > now) return "Ngày tạo tài khoản không hợp lệ";
  let years = now.getFullYear() - started.getFullYear();
  let months = now.getMonth() - started.getMonth();
  let days = now.getDate() - started.getDate();
  if (days < 0) {
    months -= 1;
    days += new Date(now.getFullYear(), now.getMonth(), 0).getDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return [years ? `${years} năm` : "", months ? `${months} tháng` : "", `${days} ngày`]
    .filter(Boolean)
    .join(" ");
}

function openAccountDialog(id, markup) {
  document.getElementById(id)?.remove();
  document.body.insertAdjacentHTML("beforeend", markup);
  const dialog = document.getElementById(id);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  dialog.querySelectorAll("[data-account-dialog-close]").forEach((button) => {
    button.addEventListener("click", () => dialog.close());
  });
  dialog.showModal();
  return dialog;
}

function showProfileDialog(profile, storeName) {
  const gender = { male: "Nam", female: "Nữ", other: "Khác" }[profile.gender] || "Chưa cập nhật";
  const branch = profile.store_id ? storeName || `Cửa hàng #${profile.store_id}` : "Toàn hệ thống";
  const fields = [
    profileField("Tên đầy đủ", profile.full_name || profile.username, true),
    profileField("Tài khoản", profile.username),
    profileField("Mã nhân viên", profile.employee_code),
    profileField("Ngày sinh", profileDate(profile.date_of_birth)),
    profileField("Giới tính", gender),
    profileField("Quê quán", profile.hometown),
    profileField("Số điện thoại", profile.phone),
    profileField("Email", profile.email),
    profileField("CCCD/CMND", profile.national_id, true),
    profileField("Chi nhánh làm việc", branch, true),
    profileField("Ngày tạo tài khoản", profileDate(profile.created_at)),
    profileField("Thâm niên", profileTenure(profile.created_at), true),
  ].join("");
  const note = profile.has_national_id
    ? '<p class="account-profile-note">CCCD được giải mã chỉ cho chủ hồ sơ; dữ liệu lưu trong cơ sở dữ liệu luôn được mã hóa.</p>'
    : "";
  return openAccountDialog("account-profile-dialog", `<dialog class="account-dialog" id="account-profile-dialog" aria-labelledby="account-profile-title"><div class="account-dialog-header"><div><span class="account-dialog-eyebrow">Hồ sơ cá nhân</span><h2 id="account-profile-title">Chi tiết nhân viên</h2></div><button type="button" class="account-dialog-close" data-account-dialog-close aria-label="Đóng"><i class="bi bi-x-lg" aria-hidden="true"></i></button></div><div class="account-dialog-body"><div class="account-profile-grid">${fields}</div>${note}</div><div class="account-dialog-footer"><button type="button" class="btn btn-light" data-account-dialog-close>Đóng</button></div></dialog>`);
}

function showPasswordDialog() {
  const dialog = openAccountDialog("account-password-dialog", `<dialog class="account-dialog account-password-dialog" id="account-password-dialog" aria-labelledby="account-password-title"><div class="account-dialog-header"><div><span class="account-dialog-eyebrow">Bảo mật tài khoản</span><h2 id="account-password-title">Đổi mật khẩu</h2></div><button type="button" class="account-dialog-close" data-account-dialog-close aria-label="Đóng"><i class="bi bi-x-lg" aria-hidden="true"></i></button></div><form id="account-password-form"><div class="account-dialog-body"><div id="account-password-error" class="text-danger small mb-3" role="alert"></div><label class="form-label" for="account-current-password">Mật khẩu hiện tại</label><input id="account-current-password" class="form-control mb-3" type="password" autocomplete="current-password" required><label class="form-label" for="account-new-password">Mật khẩu mới</label><input id="account-new-password" class="form-control mb-3" type="password" autocomplete="new-password" minlength="8" required><label class="form-label" for="account-confirm-password">Xác nhận mật khẩu mới</label><input id="account-confirm-password" class="form-control" type="password" autocomplete="new-password" minlength="8" required></div><div class="account-dialog-footer"><button type="button" class="btn btn-light" data-account-dialog-close>Hủy</button><button type="submit" class="btn btn-primary" id="account-password-submit">Đổi mật khẩu</button></div></form></dialog>`);
  const form = dialog.querySelector("#account-password-form");
  const error = dialog.querySelector("#account-password-error");
  const submit = dialog.querySelector("#account-password-submit");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const currentPassword = dialog.querySelector("#account-current-password").value;
    const newPassword = dialog.querySelector("#account-new-password").value;
    const confirmation = dialog.querySelector("#account-confirm-password").value;
    if (newPassword.length < 8) {
      error.textContent = "Mật khẩu mới phải có ít nhất 8 ký tự.";
      toast(error.textContent, "danger");
      return;
    }
    if (newPassword !== confirmation) {
      error.textContent = "Mật khẩu xác nhận không khớp.";
      toast(error.textContent, "danger");
      return;
    }

    submit.disabled = true;
    error.textContent = "";
    try {
      await changePassword(currentPassword, newPassword);
      dialog.close();
      toast("Đổi mật khẩu thành công.", "success");
    } catch (requestError) {
      const message = requestError.response?.status === 403
        ? "Mật khẩu hiện tại không đúng."
        : requestError.response?.status === 400
          ? "Mật khẩu mới không hợp lệ."
          : "Không thể đổi mật khẩu. Vui lòng thử lại.";
      error.textContent = message;
      toast(message, "danger");
    } finally {
      if (submit.isConnected) submit.disabled = false;
    }
  });
}

document.addEventListener("click", async (event) => {
  const target = event.target instanceof Element
    ? event.target.closest("#logout, [data-account-action]")
    : null;
  const menu = document.getElementById("account-menu");
  if (!target) {
    if (menu?.open && !menu.contains(event.target)) menu.open = false;
    return;
  }
  if (menu?.open) menu.open = false;

  const action = target.id === "logout" ? "logout" : target.dataset.accountAction;
  if (action === "logout") {
    if (window.confirm("Bạn có chắc muốn đăng xuất không?")) logout();
    return;
  }
  if (action === "profile") {
    target.disabled = true;
    try {
      const profile = await getMyProfile();
      showProfileDialog(profile, target.dataset.storeName);
    } catch (error) {
      toast(error.response?.data?.error || "Không thể tải hồ sơ cá nhân.", "danger");
    } finally {
      target.disabled = false;
    }
    return;
  }
  if (action === "password") showPasswordDialog();
});

export function header(user, stores, selected) {
  const admin = user?.role === "admin";
  const logged = !!user;
  const showStorePrompt = !selected;
  const store = stores.find((item) => String(item.id) === String(selected));
  const ownStore = stores.find((item) => String(item.id) === String(user?.store_id));
  const profileStoreName = user?.store_id
    ? ownStore?.name || `Cửa hàng #${user.store_id}`
    : "Toàn hệ thống";
  const path = location.pathname.replace(/\/+$/, "") || "/";
  const pageLabels = {
    "/": "Trang chủ",
    "/stores": "Cửa hàng",
    "/products": "Sản phẩm",
    "/customers": "Khách hàng",
    "/employees": "Nhân viên",
    "/profile": "Hồ sơ cá nhân",
    "/orders": "Đơn hàng",
    "/analytics": "Thống kê",
    "/ai": "Trợ lý AI",
  };
  const page = pageLabels[path] || "Trang chủ";
  const name = user?.full_name?.trim() || user?.username || user?.name || "Người dùng";
  const role = user?.role === "admin" ? "Admin" : user?.role === "manager" ? "Quản lý" : "Nhân viên";

  return `<header class="topbar">
    <button class="btn btn-light mobile-toggle me-3" id="menu-toggle" aria-label="Mở menu"><i class="bi bi-list"></i></button>
    <button class="btn btn-light sidebar-collapse-toggle me-3" id="sidebar-collapse-toggle" aria-label="Thu gọn sidebar" aria-expanded="true" title="Thu gọn sidebar"><i class="bi bi-layout-sidebar"></i></button>
    <nav aria-label="breadcrumb"><ol class="breadcrumb mb-0"><li class="breadcrumb-item"><a href="/" class="breadcrumb-home">Trang chủ</a></li>${page === "Trang chủ" ? "" : `<li class="breadcrumb-item active" aria-current="page">${page}</li>`}</ol></nav>
    <div class="ms-auto d-flex align-items-center gap-3">
      ${!logged ? "" : admin
        ? `<label class="visually-hidden" for="store-select">Chọn cửa hàng</label><select id="store-select" class="form-select form-select-sm" style="max-width:210px">${showStorePrompt ? `<option value="">${stores.length ? "Chọn cửa hàng" : "Chưa có cửa hàng"}</option>` : ""}${stores.map((item) => `<option value="${item.id}" ${String(item.id) === String(selected) ? "selected" : ""}>${escapeHtml(item.name)}${item.address ? ` — ${escapeHtml(item.address)}` : ""}</option>`).join("")}</select>`
        : `<span class="small text-muted"><i class="bi bi-shop me-1"></i>${escapeHtml(store?.name || "Chưa được phân công cửa hàng")}</span>`}
      ${logged ? `<details class="account-menu" id="account-menu"><summary class="avatar" aria-label="Mở menu tài khoản">${escapeHtml(name[0]?.toUpperCase() || "U")}</summary><div class="account-menu-panel" role="menu"><button type="button" class="account-menu-item" role="menuitem" data-account-action="profile" data-store-name="${escapeHtml(profileStoreName)}"><i class="bi bi-person me-2" aria-hidden="true"></i>Hồ sơ cá nhân</button><button type="button" class="account-menu-item" role="menuitem" data-account-action="password"><i class="bi bi-key me-2" aria-hidden="true"></i>Đổi mật khẩu</button><button type="button" class="account-menu-item account-menu-logout" role="menuitem" data-account-action="logout"><i class="bi bi-box-arrow-right me-2" aria-hidden="true"></i>Đăng xuất</button></div></details>` : '<div class="avatar"><i class="bi bi-person"></i></div>'}
      <div class="user-caption d-none d-sm-block">${logged ? `${escapeHtml(name)} - ${role}` : "Chưa đăng nhập"}</div>
      <button type="button" class="btn btn-sm btn-outline-secondary ${logged ? "" : "d-none"}" id="logout" aria-label="Đăng xuất"><i class="bi bi-box-arrow-right"></i></button>
    </div>
  </header>`;
}
