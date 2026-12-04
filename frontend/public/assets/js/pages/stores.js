import { getCurrentUser } from "../core/auth.js";
import { sidebar } from "../components/sidebar.js";
import { header } from "../components/header.js";
import { footer } from "../components/footer.js";
import { toast } from "../components/toast.js";
import { reloadWithFeedback } from "../components/reload-feedback.js";
import { getStores, getStoreById, createStore, updateStore, deleteStore } from "../services/store.service.js";
import { getProducts } from "../services/product.service.js";
import { getEmployees, getStaffCounts, getStoreManagers } from "../services/auth.service.js";

const app = document.querySelector("#app");
const numberFormat = new Intl.NumberFormat("vi-VN");
let user;
let stores = [];
let storeOptions = [];
let page = 1;
let limit = 9;
let loading = false;
let metricsVersion = 0;

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[char]));

function productCount(payload) {
  if (Array.isArray(payload)) return payload.length;
  if (Array.isArray(payload?.products)) return payload.products.length;
  if (Array.isArray(payload?.data)) return payload.data.length;
  return null;
}

function layout() {
  app.innerHTML = `<div class="app-shell">${sidebar(user)}<main class="main d-flex flex-column">${header(user, storeOptions, user.role === "staff" ? user.store_id : "")}<section class="content flex-grow-1"><div class="d-flex justify-content-between align-items-start mb-4"><div><nav aria-label="breadcrumb"><ol class="breadcrumb"><li class="breadcrumb-item"><a href="/">Trang chủ</a></li><li class="breadcrumb-item active" aria-current="page">Cửa hàng</li></ol></nav><h1 class="h3 mb-1">Quản lý cửa hàng</h1><p class="text-muted">${user.role === "staff" ? "Thông tin cửa hàng bạn đang được phân công." : "Theo dõi và quản lý các cửa hàng trong toàn hệ thống."}</p></div></div><div id="store-content"></div></section>${footer()}</main></div>`;
  const reloadStatus = document.createElement("div");
  reloadStatus.id = "store-reload-status";
  reloadStatus.className = "reload-status store-reload-status";
  reloadStatus.setAttribute("role", "status");
  reloadStatus.setAttribute("aria-live", "polite");
  document.querySelector("#store-content").before(reloadStatus);
  document.querySelector("#menu-toggle")?.addEventListener("click", () => {
    document.querySelector("#sidebar").classList.toggle("open");
    document.querySelector("#backdrop").classList.toggle("show");
  });
}

function refreshHeader() {
  const selector = document.querySelector("#store-select");
  if (!selector) return;
  selector.replaceChildren(new Option(storeOptions.length ? "Chọn cửa hàng" : "Chưa có cửa hàng", ""));
  storeOptions.forEach((store) => {
    selector.add(new Option(`${store.name}${store.address ? ` — ${store.address}` : ""}`, store.id));
  });
  selector.onchange = (event) => {
    if (event.target.value) view(event.target.value, event.target);
  };
}

function modal(title, store = {}, mode = "create") {
  const manager = user.role === "manager";
  return `<div class="modal fade" id="store-modal" tabindex="-1"><div class="modal-dialog"><div class="modal-content"><form id="store-form"><div class="modal-header"><h2 class="modal-title fs-5">${title}</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Đóng"></button></div><div class="modal-body"><div id="form-error" class="text-danger small mb-2" aria-live="polite"></div>${mode !== "create" ? `<div class="small text-muted mb-3">Mã cửa hàng: ${store.id}</div>` : ""}<label class="form-label" for="store-name">Tên cửa hàng <span class="text-danger">*</span></label><input id="store-name" class="form-control mb-3" autocomplete="organization" value="${esc(store.name)}" required ${manager ? "disabled" : ""}><label class="form-label" for="store-address">Địa chỉ</label><textarea id="store-address" class="form-control mb-3" rows="2">${esc(store.address)}</textarea><label class="form-label" for="store-phone">Số điện thoại</label><input id="store-phone" class="form-control" type="tel" value="${esc(store.phone)}"></div><div class="modal-footer"><button type="button" class="btn btn-light" data-bs-dismiss="modal">Hủy</button><button class="btn btn-primary" id="save-store">${mode === "create" ? "Tạo cửa hàng" : "Lưu thay đổi"}</button></div></form></div></div></div>`;
}

function showModal(title, store, mode) {
  document.body.insertAdjacentHTML("beforeend", modal(title, store, mode));
  const element = document.querySelector("#store-modal");
  const instance = new bootstrap.Modal(element);
  instance.show();
  element.addEventListener("shown.bs.modal", () => element.querySelector("#store-name").focus(), { once: true });
  element.addEventListener("hidden.bs.modal", () => element.remove());
  element.querySelector("#store-form").onsubmit = async (event) => {
    event.preventDefault();
    const name = element.querySelector("#store-name");
    const address = element.querySelector("#store-address");
    const phone = element.querySelector("#store-phone");
    const error = element.querySelector("#form-error");
    name.value = name.value.trim();
    address.value = address.value.trim();
    phone.value = phone.value.trim();
    error.textContent = !name.value ? "Tên cửa hàng không được để trống." : "";
    if (!name.value) return;

    const button = element.querySelector("#save-store");
    button.disabled = true;
    try {
      if (mode === "create") {
        await createStore({ name: name.value, address: address.value || null, phone: phone.value || null });
      } else {
        const payload = { address: address.value || null, phone: phone.value || null };
        if (user.role === "admin") payload.name = name.value;
        await updateStore(store.id, payload);
      }
      instance.hide();
      toast(mode === "create" ? "Tạo cửa hàng thành công." : "Cập nhật cửa hàng thành công.", "success");
      load();
    } catch (requestError) {
      error.textContent = requestError.response?.data?.error?.includes("exists")
        ? "Tên cửa hàng đã tồn tại."
        : "Không thể lưu cửa hàng. Vui lòng thử lại.";
      button.disabled = false;
    }
  };
}

function bindAdminActions() {
  document.querySelector("#add")?.addEventListener("click", () => showModal("Thêm cửa hàng", {}, "create"));
  document.querySelector("#add-empty")?.addEventListener("click", () => showModal("Thêm cửa hàng", {}, "create"));
  document.querySelector("#reload")?.addEventListener("click", (event) => (
    reloadWithFeedback(event.currentTarget, load, "store-reload-status")
  ));
  document.querySelector("#limit")?.addEventListener("change", (event) => {
    limit = Number(event.target.value);
    page = 1;
    load();
  });
  document.querySelector("#prev")?.addEventListener("click", () => {
    page -= 1;
    load();
  });
  document.querySelector("#next")?.addEventListener("click", () => {
    page += 1;
    load();
  });
  document.querySelectorAll(".view").forEach((button) => button.addEventListener("click", () => view(button.dataset.id, button)));
  document.querySelectorAll(".edit").forEach((button) => button.addEventListener("click", () => edit(button.dataset.id)));
  document.querySelectorAll(".remove").forEach((button) => button.addEventListener("click", () => remove(button.dataset.id)));
}

async function renderAdmin(box) {
  box.innerHTML = `<div class="card p-3"><div class="store-toolbar mb-3"><div class="d-flex gap-2"><select id="limit" class="form-select form-select-sm" aria-label="Số bản ghi mỗi trang">${[9, 19, 49].map((size) => `<option ${size === limit ? "selected" : ""}>${size}</option>`).join("")}</select><button class="btn btn-light btn-sm" id="reload"><i class="bi bi-arrow-clockwise"></i> Tải lại</button><button class="btn btn-primary btn-sm" id="add"><i class="bi bi-plus-lg"></i> Thêm cửa hàng</button></div></div>${stores.length ? `<div class="store-grid">${stores.map((store, index) => `<article class="store-card" style="--store-accent:${["#0e8178", "#d4972f", "#547fa5"][index % 3]}"><div class="store-card-body"><div class="store-card-top"><div class="store-heading"><span class="store-mark"><i class="bi bi-shop-window"></i></span><div><span class="store-id">Cửa hàng #${store.id}</span><h2>${esc(store.name)}</h2></div></div><span class="status completed">Đang hoạt động</span></div><p class="store-address"><i class="bi bi-geo-alt me-1"></i>${esc(store.address) || "Chưa có địa chỉ"}</p><div class="store-metrics"><div class="store-metric"><span><i class="bi bi-box-seam"></i> Sản phẩm</span><strong id="product-count-${store.id}" aria-live="polite">Đang tải...</strong></div><div class="store-metric"><span><i class="bi bi-people"></i> Nhân viên</span><strong id="staff-count-${store.id}" aria-live="polite">Đang tải...</strong></div></div><div class="store-card-actions"><button class="btn btn-sm btn-outline-primary view" data-id="${store.id}" title="Chi tiết" aria-label="Xem ${esc(store.name)}"><i class="bi bi-eye"></i> Chi tiết</button><div class="store-icon-actions"><button class="btn btn-sm btn-light edit" data-id="${store.id}" title="Sửa" aria-label="Sửa ${esc(store.name)}"><i class="bi bi-pencil"></i></button><button class="btn btn-sm btn-light text-danger remove" data-id="${store.id}" title="Xóa" aria-label="Xóa ${esc(store.name)}"><i class="bi bi-trash"></i></button></div></div></div></article>`).join("")}</div>` : `<div class="store-empty"><i class="bi bi-shop"></i><h2 class="h5 mt-3">Chưa có cửa hàng</h2><p class="text-muted">Tạo cửa hàng đầu tiên để bắt đầu quản lý sản phẩm, khách hàng và đơn hàng.</p><button class="btn btn-primary" id="add-empty"><i class="bi bi-plus-lg"></i> Thêm cửa hàng</button></div>`}<div class="d-flex justify-content-between align-items-center mt-3"><small class="text-muted">${stores.length ? `Đang hiển thị ${stores.length} cửa hàng trên trang ${page}` : ""}</small><div><button class="btn btn-sm btn-outline-secondary me-2" id="prev" ${page === 1 ? "disabled" : ""}>Trang trước</button><button class="btn btn-sm btn-outline-secondary" id="next" ${stores.length < limit ? "disabled" : ""}>Trang sau</button></div></div></div>`;
  const reload = document.querySelector("#reload");
  reload.className = "btn btn-sm btn-outline-primary reload-button";
  reload.innerHTML = '<i class="bi bi-arrow-clockwise"></i><span>Tải lại</span>';
  bindAdminActions();
  return loadStoreMetrics();
}

async function loadStoreMetrics() {
  const version = ++metricsVersion;
  const productResults = await Promise.allSettled(stores.map((store) => getProducts(store.id).then(productCount)));
  const staffResult = await getStaffCounts().then(
    (counts) => ({ status: "fulfilled", counts }),
    (error) => ({ status: "rejected", error }),
  );
  if (version !== metricsVersion) return false;

  productResults.forEach((result, index) => {
    const element = document.querySelector(`#product-count-${stores[index].id}`);
    if (!element) return;
    if (result.status === "fulfilled" && result.value !== null) {
      element.textContent = numberFormat.format(result.value);
    } else {
      element.textContent = "Không tải được";
      element.classList.add("store-metric-error");
    }
  });

  const countsByStore = new Map(
    staffResult.status === "fulfilled"
      ? staffResult.counts.map((item) => [String(item.store_id), Number(item.staff_count)])
      : [],
  );
  stores.forEach((store) => {
    const element = document.querySelector(`#staff-count-${store.id}`);
    if (!element) return;
    if (staffResult.status === "fulfilled") {
      element.textContent = numberFormat.format(countsByStore.get(String(store.id)) || 0);
    } else {
      element.textContent = "Không tải được";
      element.classList.add("store-metric-error");
    }
  });
  return productResults.every((result) => result.status === "fulfilled" && result.value !== null)
    && staffResult.status === "fulfilled";
}

async function renderStaff(box) {
  const title = user.role === "manager" ? "Cửa hàng đang quản lý" : "Cửa hàng được phân công";
  box.innerHTML = `<div class="card p-4 staff-store-card">${user.store_id ? `<div class="stat-icon mb-3"><i class="bi bi-shop"></i></div><h2 class="h5">${title}</h2><div id="staff-store"><div class="spinner-border spinner-border-sm text-primary" role="status"><span class="visually-hidden">Đang tải</span></div></div>` : `<div class="store-empty"><i class="bi bi-person-exclamation"></i><h2 class="h5 mt-3">Tài khoản chưa được phân công cửa hàng</h2><p class="text-muted">Vui lòng liên hệ quản trị viên để được phân công cửa hàng.</p></div>`}</div>`;
  if (!user.store_id) return true;

  const [storeResult, productsResult, managersResult] = await Promise.allSettled([
    getStoreById(user.store_id),
    getProducts(user.store_id),
    user.role === "staff" ? getStoreManagers(user.store_id) : Promise.resolve([]),
  ]);
  const container = document.querySelector("#staff-store");
  if (!container) return false;
  if (storeResult.status === "rejected") {
    container.innerHTML = `<p class="text-danger">${storeResult.reason.response?.status === 404 ? "Không tìm thấy cửa hàng được phân công." : "Không thể tải thông tin cửa hàng."}</p><button class="btn btn-outline-primary btn-sm" id="retry-staff-store">Thử lại</button>`;
    container.querySelector("#retry-staff-store").addEventListener("click", (event) => (
      reloadWithFeedback(event.currentTarget, load, "store-reload-status")
    ));
    return false;
  }

  const store = storeResult.value;
  const count = productsResult.status === "fulfilled" ? productCount(productsResult.value) : null;
  const managerNames = managersResult.status === "fulfilled"
    ? managersResult.value.map((manager) => esc(String(manager.full_name || "").trim() || manager.username)).join(", ")
    : "";
  const managerText = managersResult.status === "rejected"
    ? "Không thể tải thông tin quản lý."
    : managerNames || "Chưa có quản lý được phân công.";
  const storeIdLabel = user.role === "manager" ? `<span class="store-id">Cửa hàng #${store.id}</span>` : "";
  const managerInfo = user.role === "staff"
    ? `<p class="text-muted mb-2"><i class="bi bi-person-badge me-1"></i><strong>Quản lý:</strong> ${managerText}</p>`
    : "";
  container.innerHTML = `<div class="staff-store-details">${storeIdLabel}<h3 class="h4 ${user.role === "staff" ? "mt-0" : "mt-2"}">${esc(store.name)}</h3><p class="store-address"><i class="bi bi-geo-alt me-1"></i>${esc(store.address) || "Chưa có địa chỉ"}</p><p class="store-address"><i class="bi bi-telephone me-1"></i>${esc(store.phone) || "Chưa có số điện thoại"}</p>${managerInfo}<div class="store-metrics staff-metrics"><div class="store-metric"><span><i class="bi bi-box-seam"></i> Sản phẩm</span><strong class="${count === null ? "store-metric-error" : ""}">${count === null ? "Không tải được" : numberFormat.format(count)}</strong></div></div><span class="status completed">Đang hoạt động</span>${user.role === "manager" ? `<button class="btn btn-outline-primary btn-sm mt-3" id="manager-store-edit"><i class="bi bi-pencil me-1"></i>Sửa thông tin liên hệ</button>` : ""}</div>`;
  container.querySelector("#manager-store-edit")?.addEventListener("click", () => {
    showModal("Cập nhật thông tin cửa hàng", store, "edit");
  });
  return productsResult.status === "fulfilled" && count !== null
    && (user.role !== "staff" || managersResult.status === "fulfilled");
}

async function render() {
  const box = document.querySelector("#store-content");
  if (user.role !== "admin") {
    return renderStaff(box);
  }
  return renderAdmin(box);
}

async function view(id, trigger) {
  const cachedStore = storeOptions.find((store) => String(store.id) === String(id))
    || stores.find((store) => String(store.id) === String(id));
  if (!cachedStore) {
    toast("Không tìm thấy cửa hàng trong danh sách hiện tại.", "warning");
    return;
  }

  const isAdmin = user.role === "admin";
  document.body.insertAdjacentHTML("beforeend", `<div class="modal fade" id="store-detail-modal" tabindex="-1" aria-labelledby="store-detail-title"><div class="modal-dialog modal-xl modal-dialog-scrollable store-detail-dialog"><div class="modal-content"><div class="modal-header"><div><div class="store-detail-eyebrow">Thông tin chi nhánh</div><h2 class="modal-title fs-5" id="store-detail-title">${esc(cachedStore.name)}</h2></div><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Đóng"></button></div><div class="modal-body"><div class="store-detail-summary"><div class="store-detail-address"><i class="bi bi-geo-alt"></i><span id="store-detail-address">${esc(cachedStore.address || "Chưa có địa chỉ")}</span></div><div class="store-detail-counts">${isAdmin ? '<span><i class="bi bi-people"></i> <strong id="store-detail-staff-count">Đang tải...</strong> nhân viên</span>' : ""}<span><i class="bi bi-box-seam"></i> <strong id="store-detail-product-count">Đang tải...</strong> sản phẩm</span></div></div><div class="row g-3">${isAdmin ? '<section class="col-lg-5"><div class="store-detail-panel"><div class="store-detail-panel-heading"><h3>Danh sách nhân viên</h3></div><div id="store-detail-staff" role="status" aria-live="polite"><div class="store-detail-loading">Đang tải danh sách nhân viên...</div></div></div></section>' : ""}<section class="${isAdmin ? "col-lg-7" : "col-12"}"><div class="store-detail-panel"><div class="store-detail-panel-heading"><h3>Sản phẩm và tồn kho</h3></div><div id="store-detail-products" role="status" aria-live="polite"><div class="store-detail-loading">Đang tải danh sách sản phẩm...</div></div></div></section></div></div></div></div></div>`);
  const element = document.querySelector("#store-detail-modal");
  const instance = new bootstrap.Modal(element);
  addDetailSearch(element, "#store-detail-staff", "Tìm nhân viên...", "Lọc danh sách nhân viên");
  addDetailSearch(element, "#store-detail-products", "Tìm sản phẩm...", "Lọc danh sách sản phẩm");
  instance.show();
  element.addEventListener("hidden.bs.modal", () => {
    element.remove();
    if (trigger?.id === "store-select" && trigger.isConnected) trigger.value = "";
    if (trigger?.isConnected) trigger.focus();
  });
  element.addEventListener("click", (event) => {
    const retry = event.target instanceof Element
      ? event.target.closest("[data-retry-store-details]")
      : null;
    if (retry) loadStoreDetails(id, element, cachedStore);
  });
  loadStoreDetails(id, element, cachedStore);
}

function addDetailSearch(modalElement, containerSelector, placeholder, label) {
  const container = modalElement.querySelector(containerSelector);
  const heading = container?.closest(".store-detail-panel")?.querySelector(".store-detail-panel-heading");
  if (!heading) return;

  const input = document.createElement("input");
  input.type = "search";
  input.className = "form-control form-control-sm store-detail-search";
  input.placeholder = placeholder;
  input.setAttribute("aria-label", label);
  input.addEventListener("input", () => filterStoreDetailRows(modalElement));
  heading.append(input);
}

function filterStoreDetailRows(modalElement) {
  const filters = [
    { input: "Lọc danh sách nhân viên", container: "#store-detail-staff", rows: ".store-detail-staff-list > li", label: "Không tìm thấy nhân viên phù hợp." },
    { input: "Lọc danh sách sản phẩm", container: "#store-detail-products", rows: ".store-detail-table tbody > tr", label: "Không tìm thấy sản phẩm phù hợp." },
  ];

  filters.forEach((filter) => {
    const input = modalElement.querySelector(`[aria-label="${filter.input}"]`);
    const container = modalElement.querySelector(filter.container);
    if (!input || !container) return;

    const rows = [...container.querySelectorAll(filter.rows)];
    let visibleRows = 0;
    const query = input.value.trim().toLocaleLowerCase();
    rows.forEach((row) => {
      const matches = row.textContent.toLocaleLowerCase().includes(query);
      row.style.display = matches ? "" : "none";
      if (matches) visibleRows += 1;
    });

    container.querySelector("[data-search-empty]")?.remove();
    if (query && rows.length && !visibleRows) {
      const empty = document.createElement("div");
      empty.className = "store-detail-empty";
      empty.dataset.searchEmpty = "true";
      empty.textContent = filter.label;
      container.append(empty);
    }
  });
}

async function loadStoreDetails(id, modalElement, cachedStore) {
  const requests = [getStoreById(id), getProducts(id)];
  if (user.role === "admin") requests.push(getEmployees(id), getStoreManagers(id));
  const [storeResult, productsResult, staffResult, managersResult] = await Promise.allSettled(requests);
  if (!modalElement.isConnected) return;

  const store = storeResult.status === "fulfilled" ? storeResult.value : cachedStore;
  modalElement.querySelector("#store-detail-title").textContent = store.name;
  modalElement.querySelector("#store-detail-address").textContent = store.address || "Chưa có địa chỉ";
  if (storeResult.status === "rejected") {
    modalElement.querySelector("#store-detail-address").textContent = "Không tải được địa chỉ mới nhất.";
  }

  const staffBox = modalElement.querySelector("#store-detail-staff");
  if (staffBox && staffResult.status === "fulfilled" && Array.isArray(staffResult.value)) {
    const staff = staffResult.value.filter((employee) => employee.role === "staff");
    const managers = managersResult?.status === "fulfilled" && Array.isArray(managersResult.value)
      ? managersResult.value
      : [];
    modalElement.querySelector("#store-detail-staff-count").textContent = numberFormat.format(staff.length + managers.length);
    const managerRows = managers.map((manager) => {
      const name = manager.full_name?.trim() || manager.username || `Quản lý #${manager.id}`;
      return `<li><span class="store-detail-avatar">${esc(name[0]?.toUpperCase() || "M")}</span><span class="store-detail-employee"><strong>${esc(name)}</strong><small>Quản lý chi nhánh</small></span><span class="badge text-bg-light">Quản lý</span></li>`;
    }).join("");
    const staffRows = staff.map((employee) => {
      const name = employee.full_name?.trim() || employee.username || `Nhân viên #${employee.id}`;
      return `<li><span class="store-detail-avatar">${esc(name[0]?.toUpperCase() || "S")}</span><span class="store-detail-employee"><strong>${esc(name)}</strong><small>Mã nhân viên: #${employee.id}</small></span><span class="badge text-bg-light">Nhân viên</span></li>`;
    }).join("");
    const managerError = managersResult?.status === "rejected"
      ? '<div class="store-detail-error">Không thể tải thông tin quản lý.<button type="button" class="btn btn-sm btn-outline-primary" data-retry-store-details>Thử lại</button></div>'
      : "";
    staffBox.innerHTML = staff.length + managers.length
      ? `${managerError}<ul class="store-detail-staff-list">${managerRows}${staffRows}</ul>`
      : `${managerError}<div class="store-detail-empty">Chưa có nhân viên được phân công tại cửa hàng này.</div>`;
  } else if (staffBox) {
    modalElement.querySelector("#store-detail-staff-count").textContent = "—";
    staffBox.innerHTML = '<div class="store-detail-error">Không thể tải danh sách nhân viên.<button type="button" class="btn btn-sm btn-outline-primary" data-retry-store-details>Thử lại</button></div>';
  }

  const productsBox = modalElement.querySelector("#store-detail-products");
  if (productsResult.status === "fulfilled" && Array.isArray(productsResult.value)) {
    const products = productsResult.value;
    modalElement.querySelector("#store-detail-product-count").textContent = numberFormat.format(products.length);
    productsBox.innerHTML = products.length
      ? `<div class="table-responsive"><table class="table store-detail-table align-middle"><thead><tr><th>Sản phẩm</th><th>Tồn kho</th><th>Trạng thái</th></tr></thead><tbody>${products.map((product) => `<tr><td><strong>${esc(product.name)}</strong><small>Mã sản phẩm: #${product.id}</small></td><td>${storeStock(product)}</td><td><span class="badge ${Number(product.is_active) === 0 ? "text-bg-secondary" : "text-bg-success"}">${Number(product.is_active) === 0 ? "Ngừng bán" : "Đang bán"}</span></td></tr>`).join("")}</tbody></table></div>`
      : '<div class="store-detail-empty">Cửa hàng chưa có sản phẩm.</div>';
  } else {
    modalElement.querySelector("#store-detail-product-count").textContent = "—";
    productsBox.innerHTML = '<div class="store-detail-error">Không thể tải danh sách sản phẩm.<button type="button" class="btn btn-sm btn-outline-primary" data-retry-store-details>Thử lại</button></div>';
  }
  filterStoreDetailRows(modalElement);
}

function storeStock(product) {
  if (product.stock_quantity === null || product.stock_quantity === undefined) {
    return '<span class="badge text-bg-secondary">Chưa cập nhật tồn kho</span>';
  }
  const quantity = Number(product.stock_quantity);
  if (!Number.isInteger(quantity) || quantity < 0) {
    return '<span class="badge text-bg-secondary">Chưa có dữ liệu</span>';
  }
  const capacity = product.stock_capacity === null || product.stock_capacity === undefined
    ? null
    : Number(product.stock_capacity);
  const amount = `${numberFormat.format(quantity)}${Number.isInteger(capacity) && capacity >= 0 ? `/${numberFormat.format(capacity)}` : ""}`;
  return quantity > 0
    ? `<span class="badge text-bg-success">Còn hàng · ${amount}</span>`
    : `<span class="badge text-bg-danger">Hết hàng · ${amount}</span>`;
}

async function edit(id) {
  try {
    showModal("Cập nhật cửa hàng", await getStoreById(id), "edit");
  } catch {
    toast("Cửa hàng không còn tồn tại.", "warning");
    load();
  }
}

async function remove(id) {
  const store = stores.find((item) => String(item.id) === String(id));
  if (!confirm(`Bạn có chắc muốn xóa cửa hàng “${store?.name || id}” không?`)) return;
  try {
    await deleteStore(id);
    toast("Xóa cửa hàng thành công.", "success");
    load();
  } catch {
    toast("Không thể xóa cửa hàng. Vui lòng thử lại.", "danger");
  }
}

async function load() {
  if (loading) return false;
  loading = true;
  const box = document.querySelector("#store-content");
  if (box) {
    box.innerHTML = '<div class="card p-5 text-center"><div class="spinner-border text-primary" role="status"></div><p class="text-muted mt-2">Đang tải danh sách cửa hàng...</p></div>';
  }
  try {
    if (user.role !== "admin") {
      return await render();
    }
    const [pageResult, optionsResult] = await Promise.allSettled([
      getStores(page, limit),
      getStores(1, 100),
    ]);
    if (pageResult.status === "rejected") throw pageResult.reason;
    stores = pageResult.value;
    storeOptions = optionsResult.status === "fulfilled" ? optionsResult.value : stores;
    refreshHeader();
    const metricsLoaded = await render();
    if (optionsResult.status === "rejected") {
      toast("Không thể tải toàn bộ cửa hàng trong bộ lọc; danh sách trang hiện tại vẫn dùng được.", "warning");
    }
    return metricsLoaded;
  } catch (error) {
    console.error("Store list reload failed:", error);
    if (box) {
      box.innerHTML = '<div class="card p-5 text-center"><i class="bi bi-wifi-off fs-1 text-muted"></i><h2 class="h5 mt-3">Không thể tải danh sách cửa hàng</h2><p class="text-muted">Vui lòng kiểm tra API Gateway, Store Service và thử lại.</p><button class="btn btn-primary" id="retry">Thử lại</button></div>';
    }
    document.querySelector("#retry")?.addEventListener("click", (event) => (
      reloadWithFeedback(event.currentTarget, load, "store-reload-status")
    ));
    return false;
  } finally {
    loading = false;
  }
}

async function init() {
  user = await getCurrentUser();
  if (!user) {
    location.replace("/login");
    return;
  }
  layout();
  load();
}

init();
