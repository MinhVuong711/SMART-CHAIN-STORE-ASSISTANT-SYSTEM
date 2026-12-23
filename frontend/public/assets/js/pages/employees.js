import { getCurrentUser } from "../core/auth.js";
import {
  createAccount,
  deleteAccount,
  getApprovalPinStatus,
  getEmployees,
  getEmployee,
  revealApprovalPin,
  setApprovalPin,
  updateAccount,
  updateEmployee,
} from "../services/auth.service.js";
import { getStores } from "../services/store.service.js";
import { sidebar } from "../components/sidebar.js";
import { header } from "../components/header.js";
import { footer } from "../components/footer.js";
import { toast } from "../components/toast.js";
import { reloadWithFeedback } from "../components/reload-feedback.js";
import { getInitialStoreId, saveStoreContext } from "../utils/store-context.js";
import { addFilterClearButton, bindFilterClearButtons } from "../utils/filter-clear.js";

let user;
let stores = [];
let employees = [];
let storeId = "";
let query = "";
const ALL_EMPLOYEES = "all-employees";
const app = document.querySelector("#app");
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[char]));

const genderLabel = (gender) => ({
  male: "Nam",
  female: "Nữ",
  other: "Khác",
}[gender] || "Chưa cập nhật");

function dateLabel(value) {
  if (!value) return "Chưa cập nhật";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Chưa cập nhật"
    : new Intl.DateTimeFormat("vi-VN").format(date);
}

function dateInputValue(value) {
  if (!value) return "";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value.slice(0, 10);
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

function tenureLabel(value) {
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
    const previousMonth = new Date(now.getFullYear(), now.getMonth(), 0);
    days += previousMonth.getDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  const parts = [];
  if (years) parts.push(`${years} năm`);
  if (months) parts.push(`${months} tháng`);
  if (!years && !months || days) parts.push(`${days} ngày`);
  return parts.join(" ");
}

function selectedStoreName(employeeStoreId) {
  return stores.find((store) => String(store.id) === String(employeeStoreId))?.name
    || `Cửa hàng #${employeeStoreId ?? "—"}`;
}

function layout() {
  const staffStoreId = user.role === "admin" ? null : Number(user.store_id);
  const storeOptions = user.role === "admin"
    ? `<option value="" ${storeId === ALL_EMPLOYEES || !storeId ? "selected" : ""} hidden>Chi nhánh</option>${stores.map((store) => `<option value="${store.id}" ${String(store.id) === String(storeId) ? "selected" : ""}>${escapeHtml(store.name)}</option>`).join("")}`
    : `<option value="${staffStoreId || ""}" selected>${escapeHtml(selectedStoreName(staffStoreId))}</option>`;

  const canManageAccounts = ["admin", "manager"].includes(user.role);
  const headerStoreId = storeId === ALL_EMPLOYEES || !storeId
    ? getInitialStoreId(user, stores)
    : storeId;
  app.innerHTML = `<div class="app-shell">${sidebar(user)}<main class="main d-flex flex-column">${header(user, stores, headerStoreId)}<section class="content flex-grow-1"><div class="employee-hero"><h1 class="h3 mb-1">Quản lý nhân viên</h1><p class="text-muted mb-2">Xem nhân viên theo chi nhánh${user.role === "admin" ? " và quản lý tài khoản toàn hệ thống." : user.role === "manager" ? " và quản lý tài khoản nhân viên cửa hàng mình." : "."}</p><span class="badge text-bg-light border"><i class="bi bi-person-badge me-1"></i><span id="employee-count">${employees.length}</span> nhân viên</span></div><div class="card"><div class="employee-toolbar"><div class="employee-toolbar-main"><input id="employee-search" class="form-control" value="${escapeHtml(query)}" placeholder="Tìm tên, mã nhân viên hoặc tài khoản..." aria-label="Tìm nhân viên"><select id="employee-store" class="form-select" aria-label="Lọc nhân viên theo chi nhánh" ${user.role !== "admin" ? "disabled" : ""}>${storeOptions}</select></div><div class="employee-toolbar-actions">${canManageAccounts ? '<button class="btn btn-sm btn-primary" id="employee-add"><i class="bi bi-person-plus me-1"></i>Thêm tài khoản</button>' : ""}<button class="btn btn-sm btn-outline-primary reload-button" id="employee-reload"><i class="bi bi-arrow-clockwise"></i><span>Tải lại</span></button></div></div><div id="employee-list"></div></div></section>${footer()}</main></div>`;
  const employeeStoreSelect = document.querySelector("#employee-store");
  if (user.role === "admin") {
    employeeStoreSelect.dataset.defaultValue = "";
    addFilterClearButton(employeeStoreSelect, "employee-select-filter", "chi nhánh");
  }

  if (user.role === "admin") {
    const headerStoreSelect = document.querySelector("#store-select");
    if (headerStoreSelect) {
      const allEmployeesOption = document.createElement("option");
      allEmployeesOption.value = ALL_EMPLOYEES;
      allEmployeesOption.textContent = "Tất cả nhân viên";
      headerStoreSelect.add(allEmployeesOption, 0);
      headerStoreSelect.value = storeId === ALL_EMPLOYEES || !storeId
        ? ALL_EMPLOYEES
        : storeId;
    }
  }

  document.querySelector("#menu-toggle")?.addEventListener("click", () => {
    document.querySelector("#sidebar").classList.toggle("open");
    document.querySelector("#backdrop").classList.toggle("show");
  });

  const changeStore = (nextStoreId) => {
    storeId = nextStoreId;
    if (storeId !== ALL_EMPLOYEES) saveStoreContext(storeId);
    layout();
    load();
  };
  document.querySelector("#employee-store").addEventListener("change", (event) => {
    changeStore(event.target.value || ALL_EMPLOYEES);
  });
  document.querySelector("#store-select")?.addEventListener("change", (event) => {
    changeStore(event.target.value);
  });
  document.querySelector("#employee-search").addEventListener("input", (event) => {
    query = event.target.value.trim().toLocaleLowerCase();
    render();
  });
  document.querySelector("#employee-reload").onclick = (event) => {
    reloadWithFeedback(event.currentTarget, load, "employee-reload-status");
  };
  document.querySelector("#employee-add")?.addEventListener("click", createEmployeeAccount);
  bindFilterClearButtons();
  const status = document.createElement("span");
  status.id = "employee-reload-status";
  status.className = "reload-status";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  document.querySelector(".employee-toolbar").after(status);
}

function render() {
  const matchingEmployees = employees.filter((employee) => [
    employee.full_name,
    employee.username,
    employee.employee_code,
    employee.phone,
  ].some((value) => String(value || "").toLocaleLowerCase().includes(query)));

  const count = document.querySelector("#employee-count");
  if (count) count.textContent = String(matchingEmployees.length);
  const list = document.querySelector("#employee-list");
  if (!list) return;

  if (!matchingEmployees.length) {
    list.innerHTML = `<div class="employee-empty"><i class="bi bi-person-lines-fill"></i><h2 class="h5 mt-3">${query ? "Không tìm thấy nhân viên phù hợp" : "Chưa có nhân viên"}</h2><p class="text-muted mb-0">${query ? "Thử từ khóa khác." : "Chi nhánh này chưa có tài khoản nhân viên."}</p></div>`;
    return;
  }

  list.innerHTML = `<div class="table-responsive"><table class="table employee-table align-middle mb-0"><caption class="visually-hidden">Danh sách nhân viên</caption><thead><tr><th>Nhân viên</th>${user.role === "admin" ? "<th>Vai trò</th>" : ""}<th>Mã nhân viên</th><th>Chi nhánh</th><th>Thâm niên</th><th>Tài khoản</th><th class="text-end">Thao tác</th></tr></thead><tbody>${matchingEmployees.map((employee) => {
    const displayName = employee.full_name || employee.username;
    const accountStatus = employee.is_active === false
      ? '<span class="badge text-bg-secondary">Đã khóa</span>'
      : '<span class="badge text-bg-success">Đang hoạt động</span>';
    const canViewProfile = user.role === "admin" || employee.role === "staff"
      || (user.role === "manager" && Number(user.id) === Number(employee.id));
    const canEditProfile = user.role === "admin" || (user.role === "manager" && employee.role === "staff");
    const canManageAccount = ["admin", "manager"].includes(user.role)
      && (user.role === "admin" || employee.role !== "manager");
    return `<tr><td><div class="employee-identity"><span class="employee-avatar">${escapeHtml(displayName?.[0]?.toUpperCase() || "?")}</span><div><strong>${escapeHtml(displayName)}</strong><div class="small text-muted">Tài khoản: ${escapeHtml(employee.username)}</div></div></div></td>${user.role === "admin" ? `<td>${employee.role === "manager" ? "Manager" : "Staff"}</td>` : ""}<td>${escapeHtml(employee.employee_code || `#${employee.id}`)}</td><td>${escapeHtml(selectedStoreName(employee.store_id))}</td><td>${escapeHtml(tenureLabel(employee.created_at))}</td><td class="text-nowrap">${accountStatus}</td><td class="text-end text-nowrap">${canViewProfile ? `<button class="btn btn-sm btn-outline-primary employee-view" data-id="${employee.id}" aria-label="Xem chi tiết ${escapeHtml(displayName)}" title="Xem chi tiết"><i class="bi bi-eye"></i></button>` : ""}${canEditProfile ? `<button class="btn btn-sm btn-outline-secondary employee-edit ms-1" data-id="${employee.id}" aria-label="Sửa hồ sơ ${escapeHtml(displayName)}" title="Sửa hồ sơ"><i class="bi bi-pencil"></i></button>` : ""}${canManageAccount ? `<button class="btn btn-sm btn-outline-secondary employee-account ms-1" data-id="${employee.id}" aria-label="Quản lý tài khoản ${escapeHtml(displayName)}" title="Quản lý tài khoản"><i class="bi bi-person-gear"></i></button><button class="btn btn-sm btn-outline-danger employee-delete ms-1" data-id="${employee.id}" aria-label="Xóa tài khoản ${escapeHtml(displayName)}" title="Xóa tài khoản"><i class="bi bi-person-x"></i></button>` : ""}</td></tr>`;
  }).join("")}</tbody></table></div>`;

  list.querySelectorAll(".employee-view").forEach((button) => {
    button.onclick = () => openProfile(button.dataset.id, false);
  });
  list.querySelectorAll(".employee-edit").forEach((button) => {
    button.onclick = () => openProfile(button.dataset.id, true);
  });
  list.querySelectorAll(".employee-account").forEach((button) => {
    button.onclick = () => editEmployeeAccount(button.dataset.id);
  });
  list.querySelectorAll(".employee-delete").forEach((button) => {
    button.onclick = () => removeEmployeeAccount(button.dataset.id);
  });
}

function showAccountForm({ employee = null } = {}) {
  const isAdmin = user.role === "admin";
  const title = employee ? "Quản lý tài khoản nhân viên" : "Tạo tài khoản";
  const currentStoreId = employee?.store_id ?? user.store_id;
  document.body.insertAdjacentHTML("beforeend", `<div class="modal fade" id="employee-account-modal" tabindex="-1" aria-labelledby="employee-account-title"><div class="modal-dialog"><div class="modal-content"><form id="employee-account-form"><div class="modal-header"><h2 class="modal-title fs-5" id="employee-account-title">${title}</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Đóng"></button></div><div class="modal-body"><div id="employee-account-error" class="text-danger small mb-3" role="alert"></div><label class="form-label" for="account-username">Tên đăng nhập</label><input id="account-username" class="form-control mb-3" maxlength="255" value="${escapeHtml(employee?.username || "")}" required>${employee ? `<label class="form-label" for="account-active">Trạng thái</label><select id="account-active" class="form-select mb-3"><option value="true" ${employee.is_active !== false ? "selected" : ""}>Đang hoạt động</option><option value="false" ${employee.is_active === false ? "selected" : ""}>Đã khóa</option></select>` : '<label class="form-label" for="account-password">Mật khẩu ban đầu</label><input id="account-password" type="password" class="form-control" autocomplete="new-password" required><div class="form-text mb-3">Dùng mật khẩu mạnh và riêng cho tài khoản này. Nếu Chrome báo mật khẩu bị lộ, hãy thay bằng mật khẩu khác; không nên bỏ qua cảnh báo.</div>'}${isAdmin ? `<label class="form-label" for="account-role">Vai trò</label><select id="account-role" class="form-select mb-3"><option value="staff" ${employee?.role !== "manager" ? "selected" : ""}>Staff</option><option value="manager" ${employee?.role === "manager" ? "selected" : ""}>Manager</option></select><label class="form-label" for="account-store">Cửa hàng</label><select id="account-store" class="form-select" required><option value="">Chọn cửa hàng</option>${stores.map((store) => `<option value="${store.id}" ${String(store.id) === String(currentStoreId || "") ? "selected" : ""}>${escapeHtml(store.name)}</option>`).join("")}</select>` : `<div class="small text-muted">Cửa hàng: ${escapeHtml(selectedStoreName(user.store_id))}</div>`}</div><div class="modal-footer"><button type="button" class="btn btn-light" data-bs-dismiss="modal">Hủy</button><button type="submit" class="btn btn-primary">${employee ? "Lưu thay đổi" : "Tạo tài khoản"}</button></div></form></div></div></div>`);

  const element = document.querySelector("#employee-account-modal");
  const modal = new bootstrap.Modal(element);
  modal.show();
  element.addEventListener("hidden.bs.modal", () => element.remove());
  element.querySelector("#employee-account-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const error = element.querySelector("#employee-account-error");
    const username = element.querySelector("#account-username").value.trim();
    if (!username) {
      error.textContent = "Vui lòng nhập tên đăng nhập.";
      return;
    }

    const payload = { username };
    if (employee) {
      payload.is_active = element.querySelector("#account-active").value === "true";
    } else {
      payload.password = element.querySelector("#account-password").value;
    }
    if (isAdmin) {
      const targetStore = Number(element.querySelector("#account-store").value);
      if (!Number.isInteger(targetStore) || targetStore <= 0) {
        error.textContent = "Vui lòng chọn cửa hàng.";
        return;
      }
      payload.store_id = targetStore;
      payload.role = element.querySelector("#account-role").value;
    }

    const button = element.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      if (employee) await updateAccount(employee.id, payload);
      else await createAccount(payload);
      modal.hide();
      toast(employee ? "Đã cập nhật tài khoản." : "Đã tạo tài khoản.", "success");
      await load();
    } catch (requestError) {
      error.textContent = requestError.response?.data?.error || "Không thể lưu tài khoản. Vui lòng thử lại.";
      button.disabled = false;
    }
  });
}

function createEmployeeAccount() {
  showAccountForm();
}

function editEmployeeAccount(employeeId) {
  const employee = employees.find((item) => String(item.id) === String(employeeId));
  if (employee) showAccountForm({ employee });
}

async function removeEmployeeAccount(employeeId) {
  const employee = employees.find((item) => String(item.id) === String(employeeId));
  if (!employee || !confirm(`Khóa và xóa mềm tài khoản “${employee.username}”?`)) return;
  try {
    await deleteAccount(employee.id);
    toast("Đã xóa tài khoản nhân viên.", "success");
    await load();
  } catch (error) {
    toast(error.response?.data?.error || "Không thể xóa tài khoản.", "danger");
  }
}

function profileField(label, value, wide = false) {
  return `<div class="employee-profile-field ${wide ? "employee-profile-field-wide" : ""}"><span class="employee-profile-label">${escapeHtml(label)}</span><div class="employee-profile-value">${escapeHtml(value || "Chưa cập nhật")}</div></div>`;
}

function showProfile(employee, editing) {
  const displayName = employee.full_name || employee.username;
  const canManageNationalId = user.role === "admin" || Number(user.id) === Number(employee.id);
  const nationalIdField = canManageNationalId
    ? `<label class="form-label" for="employee-national-id">CCCD/CMND</label><input id="employee-national-id" class="form-control" inputmode="numeric" autocomplete="off" maxlength="12" placeholder="${employee.has_national_id ? "Đã có thông tin — nhập số mới để thay đổi" : "Nhập 9 hoặc 12 chữ số"}"><div class="employee-sensitive-note mt-1">Mã giấy tờ được mã hóa trong cơ sở dữ liệu.</div>${employee.has_national_id ? `<div class="form-check mt-2"><input id="employee-clear-national-id" class="form-check-input" type="checkbox"><label class="form-check-label" for="employee-clear-national-id">Xóa CCCD đã lưu</label></div>` : ""}`
    : '<div class="employee-sensitive-note">Chỉ nhân viên đó hoặc quản trị viên mới có thể cập nhật CCCD/CMND.</div>';
  const fields = editing
    ? `<label class="form-label" for="employee-full-name">Tên đầy đủ</label><input id="employee-full-name" class="form-control mb-3" maxlength="255" value="${escapeHtml(employee.full_name || "")}"><div class="row"><div class="col-md-6"><label class="form-label" for="employee-dob">Ngày sinh</label><input id="employee-dob" type="date" class="form-control mb-3" value="${escapeHtml(dateInputValue(employee.date_of_birth))}"></div><div class="col-md-6"><label class="form-label" for="employee-gender">Giới tính</label><select id="employee-gender" class="form-select mb-3"><option value="">Chưa cập nhật</option><option value="male" ${employee.gender === "male" ? "selected" : ""}>Nam</option><option value="female" ${employee.gender === "female" ? "selected" : ""}>Nữ</option><option value="other" ${employee.gender === "other" ? "selected" : ""}>Khác</option></select></div></div><label class="form-label" for="employee-hometown">Quê quán</label><input id="employee-hometown" class="form-control mb-3" maxlength="255" value="${escapeHtml(employee.hometown || "")}"><div class="row"><div class="col-md-6"><label class="form-label" for="employee-phone">Số điện thoại</label><input id="employee-phone" type="tel" inputmode="numeric" class="form-control mb-3" value="${escapeHtml(employee.phone || "")}"></div><div class="col-md-6"><label class="form-label" for="employee-email">Email</label><input id="employee-email" type="email" class="form-control mb-3" value="${escapeHtml(employee.email || "")}"></div></div>${nationalIdField}`
    : `<div class="employee-profile-grid">${profileField("Tên đầy đủ", displayName, true)}${profileField("Tài khoản", employee.username)}${profileField("Mã nhân viên", employee.employee_code)}${profileField("Ngày sinh", dateLabel(employee.date_of_birth))}${profileField("Giới tính", genderLabel(employee.gender))}${profileField("Quê quán", employee.hometown)}${profileField("Số điện thoại", employee.phone)}${profileField("Email", employee.email)}${profileField("CCCD/CMND", employee.national_id)}${profileField("Chi nhánh làm việc", selectedStoreName(employee.store_id))}${profileField("Ngày tạo tài khoản", dateLabel(employee.created_at))}${profileField("Thâm niên", tenureLabel(employee.created_at), true)}</div>${employee.national_id === "************" ? '<p class="employee-sensitive-note mt-3 mb-0">CCCD được che vì chỉ nhân viên đó hoặc quản trị viên mới có quyền xem đầy đủ.</p>' : employee.has_national_id ? '<p class="employee-sensitive-note mt-3 mb-0">CCCD được giải mã ở chế độ xem có quyền; dữ liệu lưu trong database luôn được mã hóa.</p>' : ""}`;

  const canEditProfile = user.role === "admin" || (user.role === "manager" && employee.role === "staff");
  document.body.insertAdjacentHTML("beforeend", `<div class="modal fade" id="employee-modal" tabindex="-1" aria-labelledby="employee-modal-title"><div class="modal-dialog modal-lg modal-dialog-centered"><div class="modal-content"><form id="employee-form"><div class="modal-header"><h2 class="modal-title fs-5" id="employee-modal-title">${editing ? "Sửa thông tin nhân viên" : "Chi tiết nhân viên"}</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Đóng"></button></div><div class="modal-body"><div class="small text-muted mb-3">${escapeHtml(employee.employee_code || `Mã nhân viên #${employee.id}`)} · ${escapeHtml(selectedStoreName(employee.store_id))}</div><div id="employee-form-error" class="text-danger small mb-3" role="alert"></div>${fields}</div><div class="modal-footer"><button type="button" class="btn btn-light" data-bs-dismiss="modal">Đóng</button>${editing ? '<button type="submit" class="btn btn-primary" id="employee-save">Lưu thay đổi</button>' : canEditProfile ? '<button type="button" class="btn btn-primary" id="employee-edit-from-detail"><i class="bi bi-pencil me-1"></i>Sửa thông tin</button>' : ""}</div></form></div></div></div>`);

  const element = document.querySelector("#employee-modal");
  const modal = new bootstrap.Modal(element);
  modal.show();
  element.addEventListener("hidden.bs.modal", () => element.remove());

  if (!editing && canManageApprovalPin(employee)) renderApprovalPinSection(element, employee);

  element.querySelector("#employee-edit-from-detail")?.addEventListener("click", () => {
    modal.hide();
    element.addEventListener("hidden.bs.modal", () => showProfile(employee, true), { once: true });
  });

  element.querySelector("#employee-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const error = element.querySelector("#employee-form-error");
    const saveButton = element.querySelector("#employee-save");
    const phone = element.querySelector("#employee-phone").value.trim();
    const email = element.querySelector("#employee-email").value.trim();
    const nationalId = element.querySelector("#employee-national-id")?.value.trim() || "";
    const clearNationalId = element.querySelector("#employee-clear-national-id")?.checked || false;

    if (phone && !/^\d{9,11}$/.test(phone)) {
      error.textContent = "Số điện thoại cần có từ 9 đến 11 chữ số.";
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      error.textContent = "Email không đúng định dạng.";
      return;
    }
    if (nationalId && !/^(?:\d{9}|\d{12})$/.test(nationalId)) {
      error.textContent = "CCCD/CMND cần có 9 hoặc 12 chữ số.";
      return;
    }
    if (nationalId && clearNationalId) {
      error.textContent = "Bỏ chọn xóa CCCD hoặc xóa nội dung CCCD mới.";
      return;
    }

    const payload = {
      full_name: element.querySelector("#employee-full-name").value.trim() || null,
      date_of_birth: element.querySelector("#employee-dob").value || null,
      gender: element.querySelector("#employee-gender").value || null,
      hometown: element.querySelector("#employee-hometown").value.trim() || null,
      phone: phone || null,
      email: email || null,
    };
    if (nationalId) payload.national_id = nationalId;
    else if (clearNationalId) payload.national_id = null;

    saveButton.disabled = true;
    error.textContent = "";
    try {
      await updateEmployee(employee.id, payload);
      modal.hide();
      toast("Cập nhật thông tin nhân viên thành công.", "success");
      await load();
    } catch (requestError) {
      error.textContent = requestError.response?.data?.error
        || "Không thể cập nhật nhân viên. Vui lòng thử lại.";
      saveButton.disabled = false;
    }
  });
}

// Mã PIN duyệt đơn: quản lý tự đổi PIN của mình; Admin đổi PIN của mọi quản lý.
function canManageApprovalPin(employee) {
  return employee.role === "manager"
    && (user.role === "admin" || (user.role === "manager" && Number(user.id) === Number(employee.id)));
}

const PIN_REVEAL_SECONDS = 30;

function pinDigits(pin) {
  const digits = pin ? String(pin).split("") : Array(6).fill("");
  return digits.map((digit) => `<span class="employee-pin-digit${pin ? " revealed" : ""}">${pin ? escapeHtml(digit) : '<i aria-hidden="true"></i>'}</span>`).join("");
}

function renderApprovalPinSection(modalElement, employee) {
  const body = modalElement.querySelector(".modal-body");
  const isSelf = Number(user.id) === Number(employee.id);
  body.insertAdjacentHTML("beforeend", `<section class="employee-pin-card" aria-labelledby="employee-pin-title"><div class="employee-pin-head"><div><h3 class="employee-pin-title" id="employee-pin-title"><i class="bi bi-shield-lock me-1" aria-hidden="true"></i>Mã PIN duyệt đơn</h3><div class="employee-pin-status" id="employee-pin-status">Đang tải trạng thái...</div></div><div class="employee-pin-actions"><button type="button" class="btn btn-sm btn-outline-secondary" id="employee-pin-reveal" hidden><i class="bi bi-eye me-1" aria-hidden="true"></i>Xem mã PIN</button><button type="button" class="btn btn-sm btn-outline-primary" id="employee-pin-toggle" disabled>Đặt mã PIN</button></div></div><div class="employee-pin-display" id="employee-pin-display" hidden><div class="employee-pin-digits" id="employee-pin-digits" aria-label="Mã PIN đang ẩn">${pinDigits(null)}</div><div class="employee-pin-display-meta" id="employee-pin-display-meta"><span class="text-muted">Mã PIN đang được ẩn</span></div></div><div class="employee-pin-verify" id="employee-pin-verify" hidden><label class="form-label" for="employee-pin-password"><i class="bi bi-person-lock me-1" aria-hidden="true"></i>Xác thực để xem mã PIN${isSelf ? "" : ` của ${escapeHtml(employee.full_name || employee.username)}`}</label><div class="employee-pin-verify-row"><input id="employee-pin-password" class="form-control" type="password" autocomplete="current-password" placeholder="Nhập mật khẩu đăng nhập của bạn"><button type="button" class="btn btn-sm btn-light" id="employee-pin-verify-cancel">Hủy</button><button type="button" class="btn btn-sm btn-primary" id="employee-pin-verify-submit">Xác nhận</button></div><div id="employee-pin-verify-error" class="text-danger small mt-1" role="alert"></div></div><p class="employee-sensitive-note mb-0" id="employee-pin-note">Dùng khi nhân viên cần duyệt đơn ngoại lệ (vượt ngưỡng giá trị) ngay tại quầy. Mã PIN được mã hóa; chỉ xem lại được sau khi nhập mật khẩu đăng nhập, tự ẩn sau ${PIN_REVEAL_SECONDS} giây và mọi lượt xem đều được ghi nhật ký.</p><div class="employee-pin-editor" id="employee-pin-editor" hidden><div id="employee-pin-error" class="text-danger small mb-2" role="alert"></div><div class="row g-2"><div class="col-sm-6"><label class="form-label" for="employee-pin-new">Mã PIN mới (6 chữ số)</label><input id="employee-pin-new" class="form-control pin-field" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password"></div><div class="col-sm-6"><label class="form-label" for="employee-pin-confirm">Nhập lại mã PIN</label><input id="employee-pin-confirm" class="form-control pin-field" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password"></div></div><div class="d-flex justify-content-end gap-2 mt-2"><button type="button" class="btn btn-sm btn-light" id="employee-pin-cancel">Hủy</button><button type="button" class="btn btn-sm btn-primary" id="employee-pin-save">Lưu mã PIN</button></div></div></section>`);
  const status = body.querySelector("#employee-pin-status");
  const toggle = body.querySelector("#employee-pin-toggle");
  const revealButton = body.querySelector("#employee-pin-reveal");
  const display = body.querySelector("#employee-pin-display");
  const digits = body.querySelector("#employee-pin-digits");
  const displayMeta = body.querySelector("#employee-pin-display-meta");
  const verify = body.querySelector("#employee-pin-verify");
  const password = body.querySelector("#employee-pin-password");
  const verifySubmit = body.querySelector("#employee-pin-verify-submit");
  const verifyError = body.querySelector("#employee-pin-verify-error");
  const editor = body.querySelector("#employee-pin-editor");
  const error = body.querySelector("#employee-pin-error");
  const newPin = body.querySelector("#employee-pin-new");
  const confirmPin = body.querySelector("#employee-pin-confirm");
  const save = body.querySelector("#employee-pin-save");
  let hideTimer = null;
  let pinStatus = null;

  // Ẩn mã PIN: xóa chữ số khỏi DOM, dừng đếm ngược.
  const hidePin = () => {
    if (hideTimer) window.clearInterval(hideTimer);
    hideTimer = null;
    digits.innerHTML = pinDigits(null);
    digits.setAttribute("aria-label", "Mã PIN đang ẩn");
    displayMeta.innerHTML = '<span class="text-muted">Mã PIN đang được ẩn</span>';
    display.classList.remove("is-revealed");
    if (pinStatus?.viewable) revealButton.hidden = false;
  };
  const showPin = (pin) => {
    let remaining = PIN_REVEAL_SECONDS;
    digits.innerHTML = pinDigits(pin);
    digits.setAttribute("aria-label", `Mã PIN: ${String(pin).split("").join(" ")}`);
    display.classList.add("is-revealed");
    revealButton.hidden = true;
    const renderMeta = () => {
      displayMeta.innerHTML = `<span class="employee-pin-countdown"><i class="bi bi-clock-history me-1" aria-hidden="true"></i>Tự ẩn sau ${remaining} giây</span><button type="button" class="btn btn-sm btn-link p-0" id="employee-pin-hide"><i class="bi bi-eye-slash me-1" aria-hidden="true"></i>Ẩn ngay</button>`;
      displayMeta.querySelector("#employee-pin-hide").addEventListener("click", hidePin);
    };
    renderMeta();
    hideTimer = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0 || !document.body.contains(display)) hidePin();
      else renderMeta();
    }, 1000);
  };
  modalElement.addEventListener("hide.bs.modal", hidePin);

  const showStatus = (nextStatus) => {
    pinStatus = nextStatus;
    const legacyNote = nextStatus.has_pin && !nextStatus.viewable
      ? ' <span class="employee-pin-legacy">· đặt trước khi có chức năng xem, đổi mã PIN để xem được</span>'
      : "";
    status.innerHTML = nextStatus.has_pin
      ? `<span class="badge text-bg-success">Đã thiết lập</span>${nextStatus.updated_at ? ` <span class="text-muted">· cập nhật ${escapeHtml(dateLabel(nextStatus.updated_at))}</span>` : ""}${nextStatus.locked ? ' <span class="badge text-bg-warning">Đang tạm khóa do nhập sai</span>' : ""}${legacyNote}`
      : '<span class="badge text-bg-secondary">Chưa thiết lập</span>';
    toggle.textContent = nextStatus.has_pin ? "Đổi mã PIN" : "Đặt mã PIN";
    toggle.disabled = false;
    display.hidden = !nextStatus.has_pin;
    revealButton.hidden = !nextStatus.viewable;
    hidePin();
  };
  getApprovalPinStatus(employee.id)
    .then(showStatus)
    .catch((requestError) => {
      status.textContent = requestError.response?.data?.error || "Không thể tải trạng thái mã PIN.";
    });

  const closeVerify = () => {
    verify.hidden = true;
    password.value = "";
    verifyError.textContent = "";
    if (pinStatus?.viewable && !display.classList.contains("is-revealed")) revealButton.hidden = false;
  };
  const closeEditor = () => {
    editor.hidden = true;
    toggle.hidden = false;
    newPin.value = "";
    confirmPin.value = "";
    error.textContent = "";
  };
  revealButton.addEventListener("click", () => {
    closeEditor();
    verify.hidden = false;
    revealButton.hidden = true;
    password.focus();
  });
  body.querySelector("#employee-pin-verify-cancel").addEventListener("click", closeVerify);
  password.addEventListener("input", () => { verifyError.textContent = ""; });
  password.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      verifySubmit.click();
    }
  });
  verifySubmit.addEventListener("click", async () => {
    if (!password.value) {
      verifyError.textContent = "Vui lòng nhập mật khẩu đăng nhập.";
      return;
    }
    verifySubmit.disabled = true;
    try {
      const result = await revealApprovalPin(employee.id, password.value);
      password.value = "";
      verify.hidden = true;
      verifyError.textContent = "";
      showPin(result.pin);
    } catch (requestError) {
      password.value = "";
      verifyError.textContent = requestError.response?.data?.error || "Không thể hiển thị mã PIN.";
      if (requestError.response?.data?.code === "PIN_NOT_VIEWABLE") {
        getApprovalPinStatus(employee.id).then(showStatus).catch(() => {});
      }
    } finally {
      verifySubmit.disabled = false;
    }
  });

  toggle.addEventListener("click", () => {
    closeVerify();
    hidePin();
    revealButton.hidden = true;
    editor.hidden = false;
    toggle.hidden = true;
    newPin.focus();
  });
  body.querySelector("#employee-pin-cancel").addEventListener("click", () => {
    closeEditor();
    if (pinStatus?.viewable) revealButton.hidden = false;
  });
  [newPin, confirmPin].forEach((input) => {
    input.addEventListener("input", () => {
      input.value = input.value.replace(/\D/g, "").slice(0, 6);
      error.textContent = "";
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        save.click();
      }
    });
  });
  save.addEventListener("click", async () => {
    if (!/^\d{6}$/.test(newPin.value)) {
      error.textContent = "Mã PIN phải gồm đúng 6 chữ số.";
      return;
    }
    if (newPin.value !== confirmPin.value) {
      error.textContent = "Mã PIN nhập lại không khớp.";
      return;
    }
    save.disabled = true;
    try {
      await setApprovalPin(employee.id, newPin.value);
      toast("Đã cập nhật mã PIN duyệt đơn.", "success");
      closeEditor();
      showStatus(await getApprovalPinStatus(employee.id));
    } catch (requestError) {
      error.textContent = requestError.response?.data?.error || "Không thể cập nhật mã PIN.";
    } finally {
      save.disabled = false;
    }
  });
}

async function openProfile(employeeId, editing) {
  try {
    const employee = await getEmployee(employeeId);
    const canEditProfile = user.role === "admin" || (user.role === "manager" && employee.role === "staff");
    if (editing && !canEditProfile) {
      toast("Bạn không có quyền sửa hồ sơ nhân viên này.", "warning");
      return;
    }
    showProfile(employee, editing);
  } catch (error) {
    toast(error.response?.data?.error || "Không thể tải hồ sơ nhân viên.", "danger");
  }
}

async function load() {
  const list = document.querySelector("#employee-list");
  if (!list) return false;
  list.innerHTML = '<div class="employee-empty"><span class="spinner-border spinner-border-sm text-primary" aria-hidden="true"></span><p class="text-muted mt-2 mb-0">Đang tải danh sách nhân viên...</p></div>';
  try {
    const employeeStoreId = user.role === "admin"
      ? (storeId === ALL_EMPLOYEES ? undefined : storeId || undefined)
      : user.store_id;
    employees = await getEmployees(employeeStoreId);
    render();
    return true;
  } catch (error) {
    employees = [];
    list.innerHTML = `<div class="employee-empty"><i class="bi bi-exclamation-circle"></i><h2 class="h5 mt-3">Không thể tải danh sách nhân viên</h2><p class="text-muted">${escapeHtml(error.response?.data?.error || "Vui lòng kiểm tra kết nối dịch vụ.")}</p><button class="btn btn-primary" id="employee-retry">Thử lại</button></div>`;
    document.querySelector("#employee-retry").onclick = () => load();
    return false;
  }
}

async function init() {
  user = await getCurrentUser();
  if (!user) {
    location.replace("/login");
    return;
  }
  try {
    stores = await getStores(1, 100);
  } catch {
    stores = [];
  }
  storeId = getInitialStoreId(user, stores);
  layout();
  await load();
}

init();
