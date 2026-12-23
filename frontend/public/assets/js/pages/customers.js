import {getCurrentUser} from "../core/auth.js";import {getStores} from "../services/store.service.js";import * as svc from "../services/customer.service.js";import {sidebar} from "../components/sidebar.js";import {header} from "../components/header.js";import {footer} from "../components/footer.js";import {toast} from "../components/toast.js";import {reloadWithFeedback} from "../components/reload-feedback.js";import {money, integer} from "../core/formatters.js";
import {getInitialStoreId, saveStoreContext} from "../utils/store-context.js";
import {sortCustomers} from "../utils/customer-sort.js";
import {addFilterClearButton,bindFilterClearButtons} from "../utils/filter-clear.js";
let user,stores=[],customers=[],storeId="",query="",typeFilter="",sortOrder="default",purchaseQuantities=new Map(),purchaseSortUnavailable=false,purchaseSortLoading=false,purchaseDateRange={from:"",to:""},page=1,limit=10,loadVersion=0;document.documentElement.classList.add("customer-management-page");const app=document.querySelector("#app");const esc=x=>String(x??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));
function createPurchaseDateControl(id,label,ariaLabel,value){const control=document.createElement("label");control.className="customer-date-control";const caption=document.createElement("span");caption.textContent=label;const input=document.createElement("input");input.id=id;input.type="date";input.className="form-control form-control-sm";input.value=value;input.setAttribute("aria-label",ariaLabel);control.append(caption,input);return input}
function updatePurchaseDateRange(field,input){const nextRange={...purchaseDateRange,[field]:input.value};if(nextRange.from&&nextRange.to&&nextRange.from>nextRange.to){toast("Ngày bắt đầu không được sau ngày kết thúc.","warning");input.value=purchaseDateRange[field];return}purchaseDateRange=nextRange;page=1;load()}
function layout() {
  const store = stores.find((item) => String(item.id) === String(storeId));
  app.innerHTML = `<div class="app-shell">${sidebar(user)}<main class="main d-flex flex-column">${header(user, stores, storeId)}<section class="content flex-grow-1"><div class="customer-hero mb-4"><div class="text-primary small fw-semibold">QUẢN LÝ KHÁCH HÀNG</div><h1 class="h3 mb-1">Quản lý khách hàng</h1><p class="text-muted mb-2">Quản lý thông tin khách hàng theo từng cửa hàng trong hệ thống.</p><div class="customer-hero-summary"><span class="badge text-bg-light border"><i class="bi bi-people me-1"></i>${store?.name || "Tất cả cửa hàng"} · <span id="customer-count">${customers.length}</span> khách hàng</span><div class="customer-page-actions"><div class="customer-reload-action"><button class="btn btn-outline-primary" id="reload"><i class="bi bi-arrow-clockwise"></i> Tải lại</button><span id="reload-status" class="reload-status" role="status" aria-live="polite"></span></div><button class="btn btn-primary" id="add"><i class="bi bi-plus-lg"></i> Thêm khách hàng</button></div></div></div><div class="card"><div class="customer-toolbar"><div class="customer-filters"><div class="page-search"><input id="search" class="form-control" value="${esc(query)}" placeholder="Tìm CusID, tên, SĐT hoặc email..." aria-label="Lọc khách hàng theo mã, tên, số điện thoại hoặc email"></div><select id="customer-type" class="form-select" aria-label="Lọc theo phân loại khách hàng"><option value="" selected hidden>Phân loại khách</option><option value="all">Tất cả</option><option value="vip">Khách VIP</option><option value="regular">Khách thường</option></select>${user.role === "admin" ? `<select id="customer-store" class="form-select" aria-label="Lọc cửa hàng"><option value="">Tất cả cửa hàng</option>${stores.map((item) => `<option value="${item.id}" ${String(item.id) === String(storeId) ? "selected" : ""}>${esc(item.name)}</option>`).join("")}</select>` : ""}<select id="customer-sort" class="form-select" aria-label="Sắp xếp danh sách khách hàng" title="Lượng Mua tính theo số sản phẩm trong các đơn đã hoàn thành"><option value="default">Mặc định</option><option value="name-asc">Tên A–Z</option><option value="name-desc">Tên Z–A</option><option value="purchases" ${purchaseSortUnavailable ? "disabled" : ""}>Lượng Mua: Cao đến thấp</option><option value="purchases-asc" ${purchaseSortUnavailable ? "disabled" : ""}>Lượng Mua: Thấp đến cao</option></select><div class="customer-date-range" aria-label="Lọc lượng mua hàng theo thời gian"></div><select id="limit" class="form-select customer-results-limit" aria-label="Số bản ghi"><option>10</option><option>20</option><option>50</option></select></div></div><div id="customer-list"></div></div></section>${footer()}</main></div>`;
  document.querySelector("#customer-list")?.closest(".card")?.classList.add("customer-list-card");
  const typeSelect = document.querySelector("#customer-type");
  addFilterClearButton(typeSelect, "customer-type-filter", "phân loại khách");
  const storeSelect = document.querySelector("#customer-store");
  if (storeSelect) {
    const allStoresOption = storeSelect.querySelector('option[value=""]');
    allStoresOption.textContent = "Cửa hàng";
    allStoresOption.hidden = true;
    addFilterClearButton(storeSelect, "customer-store-filter", "cửa hàng");
  }
  const sortSelect = document.querySelector("#customer-sort");
  sortSelect.querySelector('option[value="default"]').remove();
  const sortPlaceholder = document.createElement("option");
  sortPlaceholder.value = "";
  sortPlaceholder.textContent = "Sắp xếp";
  sortPlaceholder.hidden = true;
  sortPlaceholder.selected = true;
  sortSelect.prepend(sortPlaceholder);
  addFilterClearButton(sortSelect, "customer-sort-filter", "sắp xếp");
  const reload = document.querySelector("#reload");
  reload.className = "btn btn-sm btn-outline-primary reload-button";
  reload.innerHTML = '<i class="bi bi-arrow-clockwise"></i><span>Tải lại</span>';
  const dateRange = document.querySelector(".customer-date-range");
  const fromInput=createPurchaseDateControl("purchase-from-date","Từ ngày","Ngày hoàn thành đơn từ ngày",purchaseDateRange.from);
  const toInput=createPurchaseDateControl("purchase-to-date","Đến ngày","Ngày hoàn thành đơn đến ngày",purchaseDateRange.to);
  dateRange.append(fromInput.closest("label"),toInput.closest("label"));
  const periodHint=document.createElement("span");
  periodHint.className="customer-period-hint";
  periodHint.textContent="Lượng mua tính theo đơn đã hoàn thành; để trống ngày để xem toàn thời gian.";
  const periodNote=document.createElement("div");
  periodNote.className="customer-period-note";
  periodNote.append(periodHint);
  document.querySelector("#customer-list").before(periodNote);
  fromInput.addEventListener("change",()=>updatePurchaseDateRange("from",fromInput));
  toInput.addEventListener("change",()=>updatePurchaseDateRange("to",toInput));
  const purchaseStatus = document.createElement("span");
  purchaseStatus.id = "customer-purchase-status";
  purchaseStatus.className = "customer-purchase-status";
  purchaseStatus.setAttribute("role", "status");
  purchaseStatus.setAttribute("aria-live", "polite");
  if (purchaseSortUnavailable) {
    purchaseStatus.textContent = "Không tải được lượng mua hàng; tùy chọn sắp xếp này hiện không khả dụng.";
  }
  document.querySelector(".customer-toolbar").after(purchaseStatus);

  document.querySelector("#menu-toggle")?.addEventListener("click", () => {
    document.querySelector("#sidebar").classList.toggle("open");
    document.querySelector("#backdrop").classList.toggle("show");
  });

  const changeStore = (nextStoreId) => {
    storeId = nextStoreId;
    purchaseSortUnavailable = false;
    page = 1;
    saveStoreContext(storeId);
    layout();
    load();
  };
  document.querySelector("#store-select")?.addEventListener("change", (event) => changeStore(event.target.value));
  document.querySelector("#customer-store")?.addEventListener("change", (event) => changeStore(event.target.value));
  document.querySelector("#search").oninput = (event) => {
    query = event.target.value.trim().toLowerCase();
    page = 1;
    render();
  };
  document.querySelector("#customer-type").value = typeFilter;
  document.querySelector("#customer-type").onchange = (event) => {
    typeFilter = event.target.value;
    page = 1;
    render();
  };
  sortSelect.value = sortOrder === "default" ? "" : sortOrder;
  document.querySelector("#customer-sort").onchange = (event) => {
    sortOrder = event.target.value || "default";
    page = 1;
    render();
  };
  document.querySelector("#limit").value = String(limit);
  document.querySelector("#limit").onchange = (event) => {
    limit = Number(event.target.value);
    page = 1;
    render();
  };
  document.querySelector("#reload").onclick = (event) => reloadWithFeedback(event.currentTarget, load, "reload-status");
  document.querySelector("#add").onclick = () => showForm();
  bindFilterClearButtons();
}
function render() {
  document.querySelectorAll('#customer-sort option[value^="purchases"]').forEach((option)=>{option.disabled=purchaseSortUnavailable||purchaseSortLoading});
  const matchingCustomers = customers.filter((customer) => [customer.id, customer.name, customer.phone, customer.email]
    .some((value) => String(value || "").toLowerCase().includes(query))
    && (!typeFilter || typeFilter === "all" || String(customer.customer_type || "regular").toLowerCase() === typeFilter));
  const list = sortCustomers(matchingCustomers, sortOrder, purchaseQuantities);
  const rows = list.slice((page - 1) * limit, page * limit);
  const total = Math.ceil(list.length / limit) || 1;
  const box = document.querySelector("#customer-list");
  const staffView = user.role === "staff";
  const missing = "<span class='text-muted customer-missing'>Chưa cập nhật</span>";

  box.innerHTML = rows.length
    ? `<div class="table-responsive"><table class="table customer-table align-middle${staffView ? " customer-table--staff" : ""}"><caption class="visually-hidden">Danh sách khách hàng</caption><thead><tr><th scope="col">Khách hàng</th><th scope="col">Số điện thoại</th><th scope="col">Email</th><th scope="col">Lượng mua</th><th scope="col">Cửa hàng</th><th scope="col" class="text-end">Thao tác</th></tr></thead><tbody>${rows.map((customer) => {
      const store = stores.find((item) => String(item.id) === String(customer.store_id));
      const isVip = String(customer.customer_type).toLowerCase() === "vip";
      return `<tr><td><div class="customer-identity"><div class="customer-identity-copy"><div class="customer-name-row">${staffView && !customer.name ? missing : `<strong>${esc(customer.name)}</strong>`}${isVip ? '<span class="customer-vip-badge">VIP</span>' : ""}</div><div class="small text-muted">CusID: #${customer.id}</div></div></div></td><td>${staffView && !customer.phone ? missing : `<a href="tel:${esc(customer.phone)}">${esc(customer.phone)}</a>`}</td><td>${customer.email ? `<a href="mailto:${esc(customer.email)}">${esc(customer.email)}</a>` : "<span class='text-muted'>Chưa cập nhật</span>"}</td><td>${integer(purchaseQuantities.get(String(customer.id))||0)}</td><td>${esc(store?.name || `Cửa hàng #${customer.store_id}`)}</td><td><div class="customer-row-actions"><button class="btn btn-sm btn-outline-primary view" data-id="${customer.id}" aria-label="Xem chi tiết"><i class="bi bi-eye"></i><span>Xem</span></button>${["admin", "manager"].includes(user.role) ? `<button class="btn btn-sm btn-outline-secondary edit" data-id="${customer.id}" aria-label="Sửa"><i class="bi bi-pencil"></i></button><button class="btn btn-sm btn-outline-danger remove" data-id="${customer.id}" aria-label="Xóa"><i class="bi bi-trash"></i></button>` : ""}</div></td></tr>`;
    }).join("")}</tbody></table></div><div class="d-flex justify-content-between p-3 customer-pagination"><small class="text-muted">Hiển thị ${(page - 1) * limit + 1}–${Math.min(page * limit, list.length)} trong ${list.length} khách hàng</small><div class="pagination-actions"><button class="btn btn-sm btn-outline-secondary" id="prev" ${page === 1 ? "disabled" : ""}>Trang trước</button><button class="btn btn-sm btn-outline-secondary" id="next" ${page >= total ? "disabled" : ""}>Trang sau</button></div></div>`
    : `<div class="customer-empty"><i class="bi bi-people"></i><h2 class="h5 mt-3">${query || (typeFilter && typeFilter !== "all") ? "Không tìm thấy khách hàng phù hợp" : "Chưa có khách hàng"}</h2><p class="text-muted">${query || (typeFilter && typeFilter !== "all") ? "Hãy thử từ khóa hoặc phân loại khác." : "Thêm khách hàng đầu tiên để có thể tạo và quản lý đơn hàng."}</p></div>`;

  if (purchaseSortLoading) {
    box.querySelectorAll(".customer-table tbody tr td:nth-child(4)").forEach((cell) => {
      cell.textContent = "…";
      cell.setAttribute("aria-label", "Đang tải lượng mua");
    });
  }
  document.querySelector("#prev")?.addEventListener("click", () => { page -= 1; render(); });
  document.querySelector("#next")?.addEventListener("click", () => { page += 1; render(); });
  document.querySelectorAll(".remove").forEach((button) => { button.onclick = () => remove(button.dataset.id); });
  document.querySelectorAll(".view").forEach((button) => { button.onclick = () => detail(button.dataset.id); });
  document.querySelectorAll(".edit").forEach((button) => {
    button.onclick = () => showForm(customers.find((customer) => String(customer.id) === button.dataset.id));
  });
}
function showForm(customer = {}, { readOnly = false, history = [], historyError = "" } = {}) {
  const admin = user.role === "admin";
  const canManage = ["admin", "manager"].includes(user.role);
  const canChooseType = canManage || !customer.id;
  const createMode = !customer.id;
  const title = readOnly ? "Chi tiết khách hàng" : customer.id ? "Cập nhật khách hàng" : "Thêm khách hàng";
  const typeControl = canChooseType
    ? `<label class="form-label" for="c-type">Phân loại</label><select id="c-type" class="form-select mb-3" ${readOnly ? "disabled" : ""}><option value="regular" ${customer.customer_type !== "vip" ? "selected" : ""}>Khách thường</option><option value="vip" ${customer.customer_type === "vip" ? "selected" : ""}>Khách VIP</option></select>`
    : `<div class="small text-muted mb-3">Phân loại: ${customer.customer_type === "vip" ? "VIP" : "Thường"}</div>`;
  const storeControl = admin
    ? `<label class="form-label" for="c-store">Cửa hàng *</label><select id="c-store" class="form-select" ${readOnly ? "disabled" : ""}><option value="">Chọn cửa hàng</option>${stores.map((store) => `<option value="${store.id}" ${String(store.id) === String(customer.store_id || storeId) ? "selected" : ""}>${esc(store.name)}</option>`).join("")}</select>`
    : `<div class="small text-muted">Cửa hàng: ${esc(stores.find((store) => String(store.id) === String(customer.store_id || storeId))?.name || "Chưa được phân công")}</div>`;
  const historyMarkup = readOnly
    ? `<section class="mt-4"><h3 class="h6">Lịch sử mua hàng</h3>${historyError ? `<p class="text-danger small">${esc(historyError)}</p>` : history.length ? `<div class="table-responsive"><table class="table table-sm"><thead><tr><th>Đơn hàng</th><th>Ngày tạo</th><th>Trạng thái</th><th class="text-end">Tổng tiền</th></tr></thead><tbody>${history.map((order) => `<tr><td>#${order.id}</td><td>${esc(order.created_at ? new Date(order.created_at).toLocaleString("vi-VN") : "—")}</td><td>${esc(order.status || "—")}</td><td class="text-end">${money(order.total_price)}</td></tr>`).join("")}</tbody></table></div>` : '<p class="text-muted small mb-0">Khách hàng chưa có lịch sử mua hàng.</p>'}</section>`
    : "";

  document.body.insertAdjacentHTML("beforeend", `<div class="modal fade ${createMode ? "customer-create-modal" : ""}" id="customer-modal" tabindex="-1"><div class="modal-dialog modal-lg"><div class="modal-content"><form id="customer-form"><div class="modal-header"><h2 class="modal-title fs-5">${title}</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Đóng"></button></div><div class="modal-body"><div id="form-error" class="text-danger small" role="alert"></div><label class="form-label" for="c-name">Tên khách hàng *</label><input id="c-name" class="form-control mb-3" value="${esc(customer.name)}" required ${readOnly ? "disabled" : ""}><label class="form-label" for="c-phone">Số điện thoại *</label><input id="c-phone" class="form-control mb-3" type="tel" inputmode="numeric" value="${esc(customer.phone)}" required ${readOnly ? "disabled" : ""}><label class="form-label" for="c-email">Email</label><input id="c-email" class="form-control mb-3" type="email" autocomplete="email" value="${esc(customer.email)}" ${readOnly ? "disabled" : ""}>${typeControl}${storeControl}${historyMarkup}</div><div class="modal-footer"><button type="button" class="btn btn-light" data-bs-dismiss="modal">${readOnly ? "Đóng" : "Hủy"}</button>${readOnly || !canManage && customer.id ? "" : `<button class="btn btn-primary">Lưu</button>`}</div></form></div></div></div>`);
  const element = document.querySelector("#customer-modal");
  const modal = new bootstrap.Modal(element);
  modal.show();
  element.addEventListener("hidden.bs.modal", () => element.remove());
  if (readOnly) return;

  element.querySelector("#customer-form").onsubmit = async (event) => {
    event.preventDefault();
    const name = element.querySelector("#c-name");
    const phone = element.querySelector("#c-phone");
    const email = element.querySelector("#c-email");
    const error = element.querySelector("#form-error");
    name.value = name.value.trim();
    phone.value = phone.value.trim();
    email.value = email.value.trim();
    if (!name.value) return error.textContent = "Vui lòng nhập tên khách hàng.";
    if (!/^[0-9]{9,11}$/.test(phone.value)) return error.textContent = "Số điện thoại phải gồm từ 9 đến 11 chữ số.";
    if (email.value && !/^\S+@\S+\.\S+$/.test(email.value)) return error.textContent = "Địa chỉ email không hợp lệ.";

    const payload = { name: name.value, phone: phone.value, email: email.value || null };
    if (canChooseType) payload.customer_type = element.querySelector("#c-type").value;
    if (admin) payload.store_id = Number(element.querySelector("#c-store").value);
    if (admin && !payload.store_id) return error.textContent = "Vui lòng chọn cửa hàng.";

    try {
      if (customer.id) await svc.updateCustomer(customer.id, payload);
      else await svc.createCustomer(payload);
      modal.hide();
      toast(customer.id ? "Cập nhật khách hàng thành công." : "Thêm khách hàng thành công.", "success");
      load();
    } catch (requestError) {
      error.textContent = requestError.response?.data?.error?.includes("Phone")
        ? "Số điện thoại đã tồn tại trong cửa hàng này."
        : requestError.response?.data?.error || "Không thể lưu khách hàng. Vui lòng thử lại.";
    }
  };
}

async function detail(id) {
  try {
    const customer = await svc.getCustomerById(id);
    let history = [];
    let historyError = "";
    try {
      history = await svc.getCustomerHistory(id, user.role === "admin" ? customer.store_id : user.store_id);
    } catch (error) {
      historyError = error.response?.data?.error || "Không thể tải lịch sử mua hàng.";
    }
    showForm(customer, { readOnly: true, history, historyError });
  } catch {
    toast("Không tìm thấy khách hàng.", "warning");
  }
}
async function remove(id){const c=customers.find(x=>String(x.id)===String(id));if(!confirm(`Xóa khách hàng “${c?.name||id}” khỏi danh sách? Lịch sử đơn hàng sẽ được giữ lại.`))return;try{await svc.deleteCustomer(id);toast("Đã xóa khách hàng khỏi danh sách.","success");load()}catch{toast("Không thể xóa khách hàng. Vui lòng thử lại.","danger")}}
async function load() {
  const requestVersion = ++loadVersion;
  const count = document.querySelector("#customer-count");
  if (location.search.includes("preview=1") || (!storeId && user.role !== "admin")) {
    customers = [];
    purchaseQuantities = new Map();
    purchaseSortUnavailable = true;
    purchaseSortLoading = false;
    if (count) count.textContent = "0";
    document.querySelectorAll('#customer-sort option[value^="purchases"]').forEach((option)=>{option.disabled=true});
    const purchaseStatus = document.querySelector("#customer-purchase-status");
    if (purchaseStatus) purchaseStatus.textContent = "Không tải được lượng mua hàng; tùy chọn sắp xếp này hiện không khả dụng.";
    render();
    return true;
  }
  try {
    const requestedStoreId = user.role === "admin" ? storeId || undefined : user.store_id;
    purchaseSortLoading = true;
    purchaseSortUnavailable = false;
    purchaseQuantities = new Map();
    const purchasesPromise = Promise.resolve()
      .then(() => svc.getCustomerPurchaseQuantities(requestedStoreId, purchaseDateRange))
      .then(
        (value) => ({ status: "fulfilled", value }),
        (reason) => ({ status: "rejected", reason }),
      );
    customers = await svc.getCustomers(requestedStoreId);
    if (requestVersion !== loadVersion) return false;
    if (count) count.textContent = String(customers.length);
    render();

    const purchasesResult = await purchasesPromise;
    if (requestVersion !== loadVersion) return false;
    purchaseSortLoading = false;
    purchaseSortUnavailable = purchasesResult.status === "rejected";
    purchaseQuantities = purchasesResult.status === "fulfilled"
      ? new Map(purchasesResult.value.map((row) => [String(row.customer_id), Number(row.purchase_quantity) || 0]))
      : new Map();
    if (purchaseSortUnavailable && ["purchases","purchases-asc"].includes(sortOrder)) sortOrder = "default";
    document.querySelectorAll('#customer-sort option[value^="purchases"]').forEach((option)=>{option.disabled=purchaseSortUnavailable});
    const purchaseStatus = document.querySelector("#customer-purchase-status");
    if (purchaseStatus) {
      purchaseStatus.textContent = purchaseSortUnavailable
        ? "Không tải được lượng mua hàng; tùy chọn sắp xếp này hiện không khả dụng."
        : "";
    }
    if (purchaseSortUnavailable) {
      const sortSelect = document.querySelector("#customer-sort");
      if (sortSelect) {
        sortSelect.value = sortOrder === "default" ? "" : sortOrder;
        const clearButton = document.querySelector('[data-clear-filter="customer-sort"]');
        if (clearButton) {
          clearButton.hidden = !sortSelect.value;
          clearButton.parentElement.classList.toggle("has-clear", !clearButton.hidden);
        }
      }
    }
    render();
    return true;
  } catch (error) {
    if (requestVersion !== loadVersion) return false;
    purchaseSortLoading = false;
    console.error("Customer list reload failed:", error);
    document.querySelector("#customer-list").innerHTML = '<div class="customer-empty"><h2 class="h5">Không thể tải danh sách khách hàng</h2><button class="btn btn-primary" id="retry-customers">Thử lại</button></div>';
    document.querySelector("#retry-customers").onclick = (event) => reloadWithFeedback(event.currentTarget, load, "reload-status");
    return false;
  }
}
async function init(){user=await getCurrentUser();if(!user&&!location.search.includes("preview=1")){location.replace("/login");return}if(!user)user={role:"admin",username:"Bản xem trước"};try{stores=await getStores(1,100,user)}catch{stores=[]}storeId=getInitialStoreId(user,stores);layout();load()}init();
