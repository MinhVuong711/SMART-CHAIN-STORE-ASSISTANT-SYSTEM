import { getCurrentUser } from "../core/auth.js";
import { getStores } from "../services/store.service.js";
import {
  cancelOrder,
  approveOrder,
  approveOrderWithPin,
  completeOrder,
  createOrder,
  getApprovalSettings,
  getOrders,
  getOrderDetails,
  updateOrder,
} from "../services/order.service.js";
import { getCustomers } from "../services/customer.service.js";
import { getProducts } from "../services/product.service.js";
import { getStoreManagers, getStoreOrderCreators } from "../services/auth.service.js";
import { sidebar } from "../components/sidebar.js";
import { header } from "../components/header.js";
import { footer } from "../components/footer.js";
import { toast } from "../components/toast.js";
import { reloadWithFeedback } from "../components/reload-feedback.js";
import { money } from "../core/formatters.js";
import { getInitialStoreId, saveStoreContext } from "../utils/store-context.js";
import { sortOrders } from "../utils/order-sort.js";
import { orderCompleterDisplay } from "../utils/order-completer-display.js";
import { orderCreatorFilterLabel } from "../utils/order-creator-label.js";
import { bindFilterClearButtons } from "../utils/filter-clear.js";
import {
  canFilterCancelledOrders,
  matchesStaffCreatorFilter,
  shouldShowCompleterFilter,
  shouldShowStaffCreatorFilter,
} from "../utils/order-filter-visibility.js";
import { notifyOrderDataChanged } from "../utils/order-data-change.js";
import { orderStatusClass, orderStatusLabel } from "../utils/order-status.js";
import { ORDER_APPROVAL_THRESHOLD, staffOrderActions, staffOrderNeedsApproval } from "../utils/order-approval.js";

let user;
let stores = [];
let orders = [];
let customers = [];
let products = [];
let creators = [];
let storeId = "";
let query = "";
let status = "";
let completedByFilter = "";
let staffCreatorFilter = "";
let createdDateRange = { from: "", to: "" };
let completionSort = "";
let creatorsAvailable = true;
let page = 1;
let limit = 10;
let approvalThreshold = ORDER_APPROVAL_THRESHOLD;
const app = document.querySelector("#app");
document.documentElement.classList.add("order-management-page");
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[char]));

function formatDateTime(value) {
  if (!value) return "Chưa ghi nhận";
  const date = new Date(String(value).replace(" ", "T"));
  return Number.isNaN(date.getTime())
    ? "Không xác định"
    : date.toLocaleString("vi-VN");
}

function completerOptions() {
  return creators
    .map((creator) => ({ creator, label: orderCreatorFilterLabel(creator) }))
    .filter(({ label }) => label !== null)
    .map(({ creator, label }) => {
      return `<option value="${creator.id}">${escapeHtml(label)}</option>`;
    })
    .join("");
}

function createDateControl(id, label, ariaLabel, value) {
  const control = document.createElement("div");
  control.className = "order-date-control";
  const caption = document.createElement("label");
  caption.htmlFor = id;
  caption.textContent = label;
  const input = document.createElement("input");
  input.id = id;
  input.type = "date";
  input.className = "form-control";
  input.value = value;
  input.setAttribute("aria-label", ariaLabel);
  const inputWrapper = document.createElement("div");
  inputWrapper.className = "order-date-input";
  inputWrapper.append(input, createFilterClearButton(id, label));
  control.append(caption, inputWrapper);
  return { control, input };
}

function createFilterClearButton(controlId, label) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "order-filter-clear";
  button.dataset.clearFilter = controlId;
  button.setAttribute("aria-label", `Xóa ${label}`);
  button.textContent = "×";
  button.hidden = true;
  return button;
}

function updateCreatedDateRange(field, input) {
  const nextRange = { ...createdDateRange, [field]: input.value };
  if (nextRange.from && nextRange.to && nextRange.from > nextRange.to) {
    toast("Ngày bắt đầu không được sau ngày kết thúc.", "warning");
    input.value = createdDateRange[field];
    return;
  }
  createdDateRange = nextRange;
  page = 1;
  load({ ordersOnly: true });
}

function layout() {
  const store = stores.find((item) => String(item.id) === String(storeId));
  app.innerHTML = `
    <div class="app-shell">
      ${sidebar(user)}
      <main class="main d-flex flex-column">
        ${header(user, stores, storeId)}
        <section class="content flex-grow-1">
          <div class="order-hero mb-4">
            <div class="text-primary small fw-semibold">QUẢN LÝ ĐƠN HÀNG</div>
            <h1 class="h3 mb-1">Quản lý đơn hàng</h1>
            <p class="text-muted mb-2">Tạo và theo dõi đơn hàng theo từng cửa hàng.</p>
            <div class="order-hero-summary">
              <span class="badge text-bg-light border"><i class="bi bi-receipt me-1"></i>${escapeHtml(store?.name || "Chưa chọn cửa hàng")} · <span id="order-count">${orders.length}</span> đơn hàng</span>
              <div class="order-page-actions">
                <div class="order-reload-action">
                  <button class="btn btn-outline-primary" id="reload"><i class="bi bi-arrow-clockwise"></i> Tải lại</button>
                  <span id="reload-status" class="reload-status" role="status" aria-live="polite"></span>
                </div>
                <button class="btn btn-primary" id="add" ${storeId ? "" : "disabled"}><i class="bi bi-plus-lg"></i> Tạo đơn hàng</button>
              </div>
            </div>
          </div>
          <div class="card">
            <div class="order-toolbar">
              <div class="order-filters d-flex gap-2">
                <div class="page-search">
                  <input id="search" class="form-control" value="${escapeHtml(query)}" placeholder="Tìm mã đơn hoặc tên khách hàng..." aria-label="Lọc đơn hàng theo mã đơn hoặc tên khách hàng">
                  <button type="button" class="order-filter-clear" data-clear-filter="search" aria-label="Xóa tìm kiếm" hidden>×</button>
                </div>
                <div class="order-filter-select order-status-filter">
                  <select id="status" class="form-select" aria-label="Trạng thái đơn">
                    <option value="" selected hidden>Trạng thái đơn</option>
                    <option value="pending_approval">Chờ Duyệt</option>
                    <option value="pending">Chờ xử lý</option>
                    <option value="completed">Hoàn thành</option>
                  </select>
                  <button type="button" class="order-filter-clear" data-clear-filter="status" aria-label="Xóa lọc trạng thái" hidden>×</button>
                </div>
                ${shouldShowStaffCreatorFilter(user.role) ? `
                <div class="order-filter-select order-staff-creator-filter">
                  <select id="staff-created-by" class="form-select" aria-label="Người chốt đơn">
                    <option value="" selected hidden>Người chốt đơn</option>
                    <option value="mine">Tôi</option>
                    <option value="all">Tất cả</option>
                  </select>
                  <button type="button" class="order-filter-clear" data-clear-filter="staff-created-by" aria-label="Xóa lọc người chốt đơn" hidden>×</button>
                </div>` : ""}
                <div class="order-filter-select order-completer-filter">
                  <select id="completed-by" class="form-select" aria-label="Người hoàn thành" ${creatorsAvailable ? "" : "disabled"}>
                    <option value="" selected hidden>Người hoàn thành</option>
                    <option value="all">Tất cả nhân viên</option>
                    ${creatorsAvailable ? completerOptions() : '<option value="" disabled>Không tải được danh sách nhân viên</option>'}
                  </select>
                  <button type="button" class="order-filter-clear" data-clear-filter="completed-by" aria-label="Xóa lọc người hoàn thành" hidden>×</button>
                </div>
                <div class="order-filter-select order-sort-filter">
                  <select id="completion-sort" class="form-select" aria-label="Thời gian đơn">
                    <option value="" selected hidden>Thời gian đơn</option>
                    <option value="created-desc">Đơn tạo mới nhất</option>
                    <option value="completed-desc">Hoàn thành mới nhất</option>
                    <option value="completed-asc">Hoàn thành cũ nhất</option>
                  </select>
                  <button type="button" class="order-filter-clear" data-clear-filter="completion-sort" aria-label="Đặt thời gian đơn về mặc định" hidden>×</button>
                </div>
                <select id="limit" class="form-select" aria-label="Số bản ghi">
                  <option>10</option>
                  <option>20</option>
                  <option>50</option>
                </select>
              </div>
            </div>
            <div id="order-list"></div>
          </div>
        </section>
        ${footer()}
      </main>
    </div>`;
  document.querySelector("#order-list")?.closest(".card")?.classList.add("order-list-card");
  const filters = document.querySelector(".order-filters");
  const fromDate = createDateControl("order-from-date", "Từ ngày", "Ngày tạo đơn từ ngày", createdDateRange.from);
  const toDate = createDateControl("order-to-date", "Đến ngày", "Ngày tạo đơn đến ngày", createdDateRange.to);
  filters.append(fromDate.control, toDate.control, document.querySelector("#limit"));
  fromDate.input.addEventListener("change", () => updateCreatedDateRange("from", fromDate.input));
  toDate.input.addEventListener("change", () => updateCreatedDateRange("to", toDate.input));
  if (canFilterCancelledOrders(user.role)) {
    const cancelledOption = document.createElement("option");
    cancelledOption.value = "cancelled";
    cancelledOption.textContent = "Đã hủy";
    document.querySelector("#status").add(cancelledOption);
  }
  if (!shouldShowCompleterFilter(user.role)) {
    document.querySelector("#completed-by")?.closest(".order-filter-select")?.remove();
  }
  const staffCreatorSelect = document.querySelector("#staff-created-by");
  if (staffCreatorSelect) {
    staffCreatorSelect.value = staffCreatorFilter;
    staffCreatorSelect.onchange = (event) => {
      staffCreatorFilter = event.target.value;
      page = 1;
      render();
    };
  }

  const reload = document.querySelector("#reload");
  reload.className = "btn btn-sm btn-outline-primary reload-button";
  reload.innerHTML = '<i class="bi bi-arrow-clockwise"></i><span>Tải lại</span>';
  reload.disabled = !storeId;
  document.querySelector("#menu-toggle")?.addEventListener("click", () => {
    document.querySelector("#sidebar").classList.toggle("open");
    document.querySelector("#backdrop").classList.toggle("show");
  });
  document.querySelector("#store-select")?.addEventListener("change", (event) => {
    storeId = event.target.value;
    completedByFilter = "";
    creators = [];
    saveStoreContext(storeId);
    page = 1;
    layout();
    load();
  });
  document.querySelector("#search").oninput = (event) => {
    query = event.target.value.trim().toLowerCase();
    page = 1;
    render();
  };
  document.querySelector("#status").value = status;
  document.querySelector("#status").onchange = (event) => {
    const previousStatus = status;
    status = event.target.value;
    page = 1;
    if (status === "cancelled" || previousStatus === "cancelled") load({ ordersOnly: true });
    else render();
  };
  const completedBySelect = document.querySelector("#completed-by");
  if (completedBySelect) {
    completedBySelect.value = completedByFilter;
    completedBySelect.onchange = (event) => {
      completedByFilter = event.target.value;
      page = 1;
      render();
    };
  }
  document.querySelector("#completion-sort").value = completionSort;
  document.querySelector("#completion-sort").onchange = (event) => {
    completionSort = event.target.value;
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
  document.querySelector("#add").onclick = () => showCreateOrderModal();
  bindFilterClearButtons();
}

function renderCompleterFilter() {
  const select = document.querySelector("#completed-by");
  if (!select) return;
  select.disabled = !creatorsAvailable;
  select.innerHTML = `<option value="" selected hidden>Người hoàn thành</option><option value="all">Tất cả nhân viên</option>${creatorsAvailable ? completerOptions() : '<option value="" disabled>Không tải được danh sách nhân viên</option>'}`;
  select.value = completedByFilter;
  const clearButton = document.querySelector('[data-clear-filter="completed-by"]');
  if (clearButton) {
    clearButton.hidden = !select.value;
    clearButton.parentElement.classList.toggle("has-clear", !clearButton.hidden);
  }
}

function render() {
  const count = document.querySelector("#order-count");
  if (count) count.textContent = String(orders.length);
  const customerById = new Map(customers.map((customer) => [String(customer.id), customer]));
  const creatorById = new Map(creators.map((creator) => [String(creator.id), creator]));
  const matching = orders.filter((order) => {
    const customerName = customerById.get(String(order.customer_id))?.name || "";
    const orderStatus = String(order.status || "").toLowerCase();
    const isCancelled = orderStatus === "cancelled" || orderStatus === "canceled";
    return (!status || (status === "cancelled" ? isCancelled : orderStatus === status))
      && (!completedByFilter || completedByFilter === "all" || String(order.completed_by) === completedByFilter)
      && (!shouldShowStaffCreatorFilter(user.role)
        || matchesStaffCreatorFilter(order, user.id, staffCreatorFilter))
      && (!query || String(order.id).includes(query) || customerName.toLowerCase().includes(query));
  });
  const hasFilters = Boolean(
    query || status || (completedByFilter && completedByFilter !== "all")
      || createdDateRange.from || createdDateRange.to || staffCreatorFilter === "mine",
  );
  const filtered = sortOrders(matching, completionSort || "created-desc");
  const total = Math.ceil(filtered.length / limit) || 1;
  const rows = filtered.slice((page - 1) * limit, page * limit);
  const box = document.querySelector("#order-list");

  box.innerHTML = rows.length
    ? `<div class="table-responsive"><table class="table order-table align-middle"><caption class="visually-hidden">Danh sách đơn hàng</caption><thead><tr><th>Mã đơn</th><th>Khách hàng</th><th>Tổng tiền</th><th>Trạng thái</th><th>Người tạo</th><th>Thao tác</th></tr></thead><tbody>${rows.map((order) => {
      const creator = creatorById.get(String(order.created_by));
      const creatorRole = creator?.role === "admin" ? "Admin" : creator?.role === "manager" ? "Manager" : creator?.role === "staff" ? "Staff" : "Chưa xác định";
      const orderStatus = String(order.status || "").toLowerCase();
      const statusLabel = orderStatusLabel(order.status);
      const canManageOrders = ["admin", "manager"].includes(user.role);
      // Nhân viên hoàn thành ngay đơn thường của mình; đơn ngoại lệ (> 10 triệu) nhờ quản lý nhập PIN.
      const staffActions = staffOrderActions(order, user);
      const approvalButton = orderStatus === "pending_approval" && canManageOrders
        ? `<button class="btn btn-sm btn-approve-order approve-order" data-id="${order.id}">Duyệt đơn</button>`
        : staffActions.canRequestPinApproval
          ? `<button class="btn btn-sm btn-approve-order approve-pin-order" data-id="${order.id}" title="Quản lý nhập mã PIN để duyệt đơn vượt ${money(approvalThreshold)}"><i class="bi bi-shield-lock me-1" aria-hidden="true"></i>Nhập PIN duyệt</button>`
          : "";
      const completeButton = orderStatus === "pending" && (canManageOrders || staffActions.canComplete)
        ? `<button class="btn btn-sm btn-primary complete-order" data-id="${order.id}">Hoàn thành</button>`
        : "";
      const canEditPendingOrder = ["pending", "pending_approval"].includes(orderStatus) && canManageOrders;
      const editButtons = canEditPendingOrder
        ? `<button class="btn btn-sm btn-outline-secondary edit-order" data-id="${order.id}" aria-label="Sửa đơn"><i class="bi bi-pencil"></i></button><button class="btn btn-sm btn-outline-danger cancel-order" data-id="${order.id}" aria-label="Hủy đơn"><i class="bi bi-x-circle"></i></button>`
        : "";
      const customer = customerById.get(String(order.customer_id));
      const customerIsVip = String(customer?.customer_type).toLowerCase() === "vip";
      const customerName = customer?.name || `Khách hàng #${order.customer_id}`;
      return `<tr><td><strong>#${order.id}</strong></td><td><div class="customer-identity"><div class="customer-identity-copy"><div class="customer-name-row"><strong>${escapeHtml(customerName)}</strong>${customerIsVip ? '<span class="customer-vip-badge">VIP</span>' : ""}</div><div class="small text-muted">CusID: #${order.customer_id}</div></div></div></td><td>${money(order.total_price)}</td><td><span class="status ${orderStatusClass(order.status)}">${escapeHtml(statusLabel)}</span></td><td><span>${escapeHtml(creator?.full_name?.trim() || creator?.username || `Người dùng #${order.created_by}`)}</span><small class="order-creator-role">${creatorRole}</small></td><td><div class="order-actions"><button class="btn btn-sm btn-outline-primary detail" data-id="${order.id}" aria-label="Xem chi tiết"><i class="bi bi-eye"></i> Xem</button>${approvalButton}${completeButton}${editButtons}</div></td></tr>`;
    }).join("")}</tbody></table></div><div class="d-flex justify-content-between p-3 order-pagination"><small class="text-muted">Hiển thị ${(page - 1) * limit + 1}–${Math.min(page * limit, filtered.length)} trong ${filtered.length} đơn hàng</small><div class="pagination-actions"><button class="btn btn-sm btn-outline-secondary" id="prev" ${page === 1 ? "disabled" : ""}>Trang trước</button><button class="btn btn-sm btn-outline-secondary" id="next" ${page >= total ? "disabled" : ""}>Trang sau</button></div></div>`
    : `<div class="order-empty"><i class="bi bi-receipt fs-1 text-primary"></i><h2 class="h5 mt-3">${hasFilters ? "Không tìm thấy đơn hàng phù hợp" : "Chưa có đơn hàng"}</h2><p class="text-muted">${hasFilters ? "Hãy thử bộ lọc khác." : "Tạo đơn hàng đầu tiên cho cửa hàng."}</p></div>`;

  const orderTable = box.querySelector(".order-table");
  if (orderTable) {
    const headerRow = orderTable.querySelector("thead tr");
    const showCompleter = shouldShowCompleterFilter(user.role);
    if (showCompleter) {
      const completedHeader = document.createElement("th");
      completedHeader.textContent = "Người hoàn thành";
      headerRow.insertBefore(completedHeader, headerRow.lastElementChild);
    }
    const completedAtHeader = document.createElement("th");
    completedAtHeader.textContent = "Thời gian hoàn thành";
    headerRow.insertBefore(completedAtHeader, headerRow.lastElementChild);
    orderTable.querySelectorAll("tbody tr").forEach((row, index) => {
      const order = rows[index];
      const creator = creatorById.get(String(order.created_by));
      const creatorCode = document.createElement("small");
      creatorCode.className = "order-identity-code";
      creatorCode.textContent = `Mã: ${creator?.employee_code || "Chưa xác định"}`;
      row.children[4].append(creatorCode);

      if (showCompleter) {
        const completedById = order.completed_by;
        const completer = completedById == null
          ? null
          : creatorById.get(String(completedById));
        const completerDisplay = orderCompleterDisplay(order, completer);
        const completedCell = document.createElement("td");
        const completedName = document.createElement("span");
        completedName.textContent = completerDisplay.name;
        const completedRole = document.createElement("small");
        completedRole.className = "order-creator-role";
        completedRole.textContent = completerDisplay.role;
        const completedCode = document.createElement("small");
        completedCode.className = "order-identity-code";
        completedCode.textContent = `Mã: ${completerDisplay.employeeCode}`;
        completedCell.append(completedName, completedRole, completedCode);
        row.insertBefore(completedCell, row.lastElementChild);
      }
      const completedAtCell = document.createElement("td");
      completedAtCell.textContent = formatDateTime(order.completed_at);
      row.insertBefore(completedAtCell, row.lastElementChild);
    });
  }

  document.querySelector("#prev")?.addEventListener("click", () => {
    page -= 1;
    render();
  });
  document.querySelector("#next")?.addEventListener("click", () => {
    page += 1;
    render();
  });
  document.querySelectorAll(".detail").forEach((button) => {
    button.onclick = () => detail(button.dataset.id);
  });
  document.querySelectorAll(".complete-order").forEach((button) => {
    button.onclick = () => markOrderComplete(button.dataset.id, button);
  });
  document.querySelectorAll(".approve-order").forEach((button) => {
    button.onclick = () => markOrderApproved(button.dataset.id, button);
  });
  document.querySelectorAll(".approve-pin-order").forEach((button) => {
    button.onclick = () => showPinApprovalModal(button.dataset.id);
  });
  document.querySelectorAll(".edit-order").forEach((button) => {
    button.onclick = () => editOrder(button.dataset.id);
  });
  document.querySelectorAll(".cancel-order").forEach((button) => {
    button.onclick = () => cancelOrderFromList(button.dataset.id, button);
  });
}

// Báo cho chuông thông báo (đơn chờ duyệt) làm mới ngay sau thao tác trên tab này.
function announceOrdersChanged() {
  window.dispatchEvent(new CustomEvent("orders:changed"));
}

async function markOrderApproved(orderId, button) {
  if (!window.confirm(`Xác nhận duyệt đơn hàng #${orderId}?`)) return;
  button.disabled = true;
  try {
    const result = await approveOrder(orderId);
    toast(result.order?.already_approved ? "Đơn hàng đã được duyệt trước đó." : "Đã duyệt đơn hàng.", "success");
    announceOrdersChanged();
    await load();
  } catch (error) {
    toast(error.response?.data?.error || "Không thể duyệt đơn hàng.", "danger");
    button.disabled = false;
  }
}

async function markOrderComplete(orderId, button) {
  const question = user.role === "staff"
    ? `Khách đã thanh toán? Xác nhận hoàn thành đơn hàng #${orderId}.`
    : `Xác nhận chuyển đơn hàng #${orderId} sang Hoàn thành?`;
  if (!window.confirm(question)) return;
  button.disabled = true;
  try {
    const result = await completeOrder(orderId);
    toast(result.order?.already_completed ? "Đơn hàng đã được hoàn thành trước đó." : "Đã hoàn thành đơn hàng.", "success");
    announceOrdersChanged();
    await load();
  } catch (error) {
    toast(error.response?.data?.error || "Không thể hoàn thành đơn hàng.", "danger");
    button.disabled = false;
  }
}

// Đơn ngoại lệ trên tài khoản nhân viên: quản lý có mặt chọn tên mình và nhập mã PIN để duyệt.
async function showPinApprovalModal(orderId) {
  let managers = [];
  try {
    managers = await getStoreManagers(storeId);
  } catch (error) {
    toast(error.response?.data?.error || "Không thể tải danh sách quản lý cửa hàng.", "danger");
    return;
  }
  if (!managers.length) {
    toast("Cửa hàng chưa có quản lý đang hoạt động để duyệt đơn.", "warning");
    return;
  }
  const order = orders.find((item) => String(item.id) === String(orderId));
  document.getElementById("pin-approval-modal")?.remove();
  document.body.insertAdjacentHTML("beforeend", `<div class="modal fade" id="pin-approval-modal" tabindex="-1" aria-labelledby="pin-approval-title"><div class="modal-dialog modal-dialog-centered pin-approval-dialog"><div class="modal-content"><form id="pin-approval-form" autocomplete="off"><div class="modal-header"><h2 class="modal-title fs-5" id="pin-approval-title"><i class="bi bi-shield-lock me-2 text-primary" aria-hidden="true"></i>Duyệt đơn #${escapeHtml(orderId)} bằng mã PIN</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Đóng"></button></div><div class="modal-body"><p class="text-muted small mb-3">Đơn ${order ? `trị giá <strong>${money(order.total_price)}</strong> ` : ""}vượt ${money(approvalThreshold)} nên cần quản lý duyệt. Quản lý chọn tên và tự nhập mã PIN của mình.</p><div id="pin-approval-error" class="alert alert-danger py-2 small" role="alert" hidden></div><label class="form-label" for="pin-approval-manager">Quản lý duyệt</label><select id="pin-approval-manager" class="form-select mb-3" required>${managers.length > 1 ? '<option value="">Chọn quản lý</option>' : ""}${managers.map((manager) => `<option value="${manager.id}">${escapeHtml(manager.full_name?.trim() || manager.username)}</option>`).join("")}</select><label class="form-label" for="pin-approval-pin">Mã PIN (6 chữ số)</label><input id="pin-approval-pin" class="form-control pin-input" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" required></div><div class="modal-footer"><button type="button" class="btn btn-light" data-bs-dismiss="modal">Hủy</button><button type="submit" class="btn btn-primary" id="pin-approval-submit">Duyệt đơn</button></div></form></div></div></div>`);
  const element = document.querySelector("#pin-approval-modal");
  const modal = new bootstrap.Modal(element);
  element.addEventListener("hidden.bs.modal", () => element.remove());
  element.addEventListener("shown.bs.modal", () => {
    const managerSelect = element.querySelector("#pin-approval-manager");
    (managerSelect.value ? element.querySelector("#pin-approval-pin") : managerSelect).focus();
  });
  modal.show();
  const pinInput = element.querySelector("#pin-approval-pin");
  pinInput.addEventListener("input", () => {
    pinInput.value = pinInput.value.replace(/\D/g, "").slice(0, 6);
  });
  element.querySelector("#pin-approval-form").onsubmit = async (event) => {
    event.preventDefault();
    const errorBox = element.querySelector("#pin-approval-error");
    const submit = element.querySelector("#pin-approval-submit");
    const managerId = Number(element.querySelector("#pin-approval-manager").value);
    const pin = pinInput.value.trim();
    const showError = (message) => {
      errorBox.textContent = message;
      errorBox.hidden = false;
    };
    if (!Number.isInteger(managerId) || managerId <= 0) return showError("Vui lòng chọn quản lý duyệt đơn.");
    if (!/^\d{6}$/.test(pin)) return showError("Mã PIN phải gồm đúng 6 chữ số.");
    errorBox.hidden = true;
    submit.disabled = true;
    try {
      const result = await approveOrderWithPin(orderId, managerId, pin);
      modal.hide();
      notifyOrderDataChanged(orderId);
      announceOrdersChanged();
      toast(`${result.order?.approved_by?.name || "Quản lý"} đã duyệt đơn #${orderId}. Bấm Hoàn thành khi khách đã thanh toán.`, "success");
      await load();
    } catch (error) {
      pinInput.value = "";
      pinInput.focus();
      showError(error.response?.data?.error || "Không thể duyệt đơn bằng mã PIN.");
      submit.disabled = false;
      if (error.response?.status === 409 && error.response?.data?.code !== "PIN_NOT_SET") await load();
    }
  };
}

async function editOrder(orderId) {
  try {
    const result = await getOrderDetails(orderId);
    if (!["pending", "pending_approval"].includes(String(result.order?.status).toLowerCase())) {
      toast("Chỉ có thể sửa đơn hàng đang chờ duyệt hoặc chờ xử lý.", "warning");
      return;
    }
    showCreateOrderModal(result.order, result.items || []);
  } catch (error) {
    toast(error.response?.data?.error || "Không thể tải đơn hàng để sửa.", "danger");
  }
}

async function cancelOrderFromList(orderId, button) {
  if (!confirm(`Hủy đơn hàng #${orderId}? Tồn kho sẽ được hoàn lại.`)) return;
  button.disabled = true;
  try {
    await cancelOrder(orderId);
    notifyOrderDataChanged(orderId);
    announceOrdersChanged();
    toast("Đã hủy đơn hàng và hoàn lại tồn kho.", "danger");
    await load();
  } catch (error) {
    toast(error.response?.data?.error || "Không thể hủy đơn hàng.", "danger");
    button.disabled = false;
  }
}

// Sản phẩm ngừng bán không hiện khi chọn hàng; chỉ giữ lại nếu đã có sẵn trong đơn đang sửa.
function isSellableProduct(product) {
  return product?.is_active === undefined || product?.is_active === null || Number(product.is_active) !== 0;
}

function addOrderItemRow(container, productId = "", quantity = 1) {
  const row = document.createElement("div");
  row.className = "row g-2 align-items-end mb-2 order-item-row";
  row.innerHTML = `<div class="col-md-7"><label class="form-label">Sản phẩm</label><select class="form-select order-product" required><option value="">Chọn sản phẩm</option>${products.filter((product) => isSellableProduct(product) || String(product.id) === String(productId)).map((product) => `<option value="${product.id}" ${String(product.id) === String(productId) ? "selected" : ""}>${escapeHtml(product.name)}${isSellableProduct(product) ? "" : " (ngừng bán)"} · ${money(product.price)}</option>`).join("")}</select></div><div class="col-md-3"><label class="form-label">Số lượng</label><input class="form-control order-quantity" type="number" min="1" step="1" value="${Number.isInteger(Number(quantity)) && Number(quantity) > 0 ? Number(quantity) : 1}" required></div><div class="col-md-2"><button type="button" class="btn btn-outline-danger w-100 remove-order-item" aria-label="Xóa sản phẩm">Xóa</button></div>`;
  container.append(row);
  row.querySelector(".order-product").addEventListener("change", () => {
    updateOrderEstimate();
    updateProductDropdownLabel();
    renderOrderProductPicker();
  });
  row.querySelector(".order-quantity").addEventListener("input", updateOrderEstimate);
  row.querySelector(".remove-order-item").addEventListener("click", () => {
    row.remove();
    updateOrderEstimate();
    updateProductDropdownLabel();
    renderOrderProductPicker();
  });
  updateOrderEstimate();
  updateProductDropdownLabel();
  renderOrderProductPicker();
}

function renderOrderProductPicker() {
  const picker = document.querySelector("#order-product-picker");
  if (!picker) return;
  const filter = document.querySelector("#order-product-filter").value.trim().toLocaleLowerCase();
  const matchingProducts = products.filter((product) => isSellableProduct(product) && (
    !filter || `${product.name} ${product.id}`.toLocaleLowerCase().includes(filter)
  ));
  const shownProducts = matchingProducts.slice(0, 50);
  picker.innerHTML = shownProducts.length
    ? `${shownProducts.map((product) => `<button type="button" class="order-product-option" data-product-id="${product.id}"><span>${escapeHtml(product.name)}</span><small>${money(product.price)}</small></button>`).join("")}${matchingProducts.length > shownProducts.length ? '<small class="order-product-picker-note">Hiển thị 50 kết quả đầu tiên. Nhập tên hoặc mã để thu hẹp danh sách.</small>' : ""}`
    : '<div class="order-product-picker-empty">Không tìm thấy sản phẩm phù hợp.</div>';
}

function updateProductDropdownLabel() {
  const toggle = document.querySelector("#order-product-dropdown-toggle");
  if (!toggle) return;
  const selectedCount = [...document.querySelectorAll(".order-product")]
    .filter((select) => select.value).length;
  toggle.textContent = selectedCount
    ? `${selectedCount} sản phẩm đã chọn · Chọn thêm`
    : "Chọn sản phẩm";
}

function updateOrderEstimate() {
  const total = [...document.querySelectorAll(".order-item-row")].reduce((sum, row) => {
    const product = products.find((item) => String(item.id) === row.querySelector(".order-product").value);
    const quantity = Number(row.querySelector(".order-quantity").value);
    return sum + (product && Number.isFinite(quantity) && quantity > 0 ? Number(product.price) * quantity : 0);
  }, 0);
  const estimate = document.querySelector("#order-estimate");
  if (estimate) estimate.textContent = money(total);
  const approvalHint = document.querySelector("#order-approval-hint");
  if (approvalHint) approvalHint.hidden = !staffOrderNeedsApproval(user.role, total, approvalThreshold);
}

function showCreateOrderModal(existingOrder = null, existingItems = []) {
  if (!storeId) {
    toast("Vui lòng chọn cửa hàng trước khi tạo đơn hàng.", "warning");
    return true;
  }
  if (!customers.length || !products.length) {
    toast("Cửa hàng cần có ít nhất một khách hàng và một sản phẩm để tạo đơn hàng.", "warning");
    return;
  }

  const isEditing = Boolean(existingOrder);
  document.body.insertAdjacentHTML("beforeend", `<div class="modal fade" id="create-order-modal" tabindex="-1"><div class="modal-dialog modal-lg"><div class="modal-content"><form id="create-order-form"><div class="modal-header"><h2 class="modal-title fs-5">${isEditing ? `Sửa đơn hàng #${existingOrder.id}` : "Tạo đơn hàng"}</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Đóng"></button></div><div class="modal-body"><div id="order-form-error" class="text-danger small mb-2" role="alert"></div><label class="form-label" for="order-customer">Khách hàng *</label><select id="order-customer" class="form-select mb-3" required><option value="">Chọn khách hàng</option>${customers.map((customer) => `<option value="${customer.id}" ${String(customer.id) === String(existingOrder?.customer_id) ? "selected" : ""}>${escapeHtml(customer.name)} · ${escapeHtml(customer.phone || "")}</option>`).join("")}</select><h3 class="h6 mb-2">Sản phẩm</h3><div class="dropdown order-product-dropdown"><button class="form-select text-start" type="button" id="order-product-dropdown-toggle" data-bs-toggle="dropdown" data-bs-auto-close="outside" aria-expanded="false">Chọn sản phẩm</button><div class="dropdown-menu order-product-menu w-100 p-2" aria-labelledby="order-product-dropdown-toggle"><label class="visually-hidden" for="order-product-filter">Tìm sản phẩm</label><input id="order-product-filter" class="form-control mb-2" type="search" placeholder="Tìm sản phẩm theo tên hoặc mã..." aria-label="Tìm sản phẩm theo tên hoặc mã"><div id="order-product-picker" class="order-product-picker" role="list"></div></div></div><div id="order-items" class="mt-3"></div><div class="text-end fw-semibold mt-3">Tạm tính: <span id="order-estimate">${money(0)}</span><div class="small text-muted fw-normal">Giá cuối cùng được tính lại từ dữ liệu sản phẩm trên máy chủ.</div>${user.role === "staff" && !isEditing ? `<div id="order-approval-hint" class="order-approval-hint" role="note" hidden><i class="bi bi-shield-exclamation me-1" aria-hidden="true"></i>Đơn trên ${money(approvalThreshold)} là đơn ngoại lệ: cần quản lý duyệt (hoặc nhập mã PIN) trước khi hoàn thành.</div>` : ""}</div></div><div class="modal-footer"><button type="button" class="btn btn-light" data-bs-dismiss="modal">Hủy</button><button class="btn btn-primary" id="save-order">${isEditing ? "Lưu thay đổi" : "Tạo đơn hàng"}</button></div></form></div></div></div>`);

  const element = document.querySelector("#create-order-modal");
  const modal = new bootstrap.Modal(element);
  const itemsContainer = element.querySelector("#order-items");
  modal.show();
  element.addEventListener("hidden.bs.modal", () => element.remove());
  element.querySelector(".order-product-dropdown").addEventListener("shown.bs.dropdown", () => {
    element.querySelector("#order-product-filter").focus();
  });
  if (isEditing) {
    existingItems.forEach((item) => addOrderItemRow(itemsContainer, item.product_id, Number(item.quantity)));
  } else {
    addOrderItemRow(itemsContainer);
  }
  element.querySelector("#order-product-filter").addEventListener("input", renderOrderProductPicker);
  element.querySelector("#order-product-filter").addEventListener("keydown", (event) => {
    if (event.key === "Enter") event.preventDefault();
  });
  element.querySelector("#order-product-picker").addEventListener("click", (event) => {
    const option = event.target.closest("[data-product-id]");
    if (!option) return;
    const productId = option.dataset.productId;
    const emptyRow = [...itemsContainer.querySelectorAll(".order-item-row")]
      .find((row) => !row.querySelector(".order-product").value);
    if (emptyRow) {
      emptyRow.querySelector(".order-product").value = productId;
      updateOrderEstimate();
      renderOrderProductPicker();
    } else {
      addOrderItemRow(itemsContainer, productId);
    }
    updateProductDropdownLabel();
    bootstrap.Dropdown.getOrCreateInstance(element.querySelector("#order-product-dropdown-toggle")).hide();
  });
  element.querySelector("#create-order-form").onsubmit = async (event) => {
    event.preventDefault();
    const error = element.querySelector("#order-form-error");
    const saveButton = element.querySelector("#save-order");
    const itemRows = [...itemsContainer.querySelectorAll(".order-item-row")];
    const customerId = Number(element.querySelector("#order-customer").value);
    const items = itemRows.map((row) => ({
      product_id: Number(row.querySelector(".order-product").value),
      store_id: Number(storeId),
      quantity: Number(row.querySelector(".order-quantity").value),
    }));

    if (!Number.isInteger(customerId) || customerId <= 0) {
      error.textContent = "Vui lòng chọn khách hàng.";
      return;
    }
    if (!items.length || items.some((item) => !Number.isInteger(item.product_id) || item.product_id <= 0
      || !Number.isInteger(item.quantity) || item.quantity <= 0)) {
      error.textContent = "Chọn sản phẩm và nhập số lượng nguyên lớn hơn 0 cho từng dòng.";
      return;
    }

    saveButton.disabled = true;
    error.textContent = "";
    try {
      let created = null;
      if (isEditing) {
        await updateOrder(existingOrder.id, { customer_id: customerId, items });
      } else {
        created = await createOrder({ customer_id: customerId, items });
      }
      modal.hide();
      const createdMessage = user.role !== "staff"
        ? "Tạo đơn hàng thành công."
        : created?.status === "pending_approval"
          ? `Tạo đơn #${created.order_id} thành công. Đơn vượt ${money(approvalThreshold)} cần quản lý duyệt hoặc nhập mã PIN trước khi hoàn thành.`
          : `Tạo đơn #${created?.order_id ?? ""} thành công. Bấm Hoàn thành khi khách đã thanh toán.`;
      toast(
        isEditing ? "Cập nhật đơn hàng thành công." : createdMessage,
        created?.status === "pending_approval" ? "warning" : "success",
      );
      announceOrdersChanged();
      await load();
    } catch (requestError) {
      error.textContent = requestError.response?.data?.error
        || `Không thể ${isEditing ? "cập nhật" : "tạo"} đơn hàng. Vui lòng kiểm tra kết nối và thử lại.`;
      saveButton.disabled = false;
    }
  };
}

async function detail(id) {
  try {
    const result = await getOrderDetails(id);
    const items = result.items || [];
    document.body.insertAdjacentHTML("beforeend", `<div class="modal fade" id="order-modal" tabindex="-1"><div class="modal-dialog modal-lg modal-dialog-centered"><div class="modal-content"><div class="modal-header"><h2 class="modal-title fs-5">Chi tiết đơn hàng #${result.order.id}</h2><button class="btn-close" data-bs-dismiss="modal" aria-label="Đóng"></button></div><div class="modal-body"><p>Khách hàng: <strong>${escapeHtml(customers.find((customer) => String(customer.id) === String(result.order.customer_id))?.name || `Khách hàng #${result.order.customer_id}`)}</strong></p><div class="table-responsive"><table class="table"><thead><tr><th>Sản phẩm</th><th>Đơn giá</th><th>Số lượng</th><th>Thành tiền</th></tr></thead><tbody>${items.map((item) => `<tr><td>${escapeHtml(products.find((product) => String(product.id) === String(item.product_id))?.name || `Sản phẩm #${item.product_id}`)}</td><td>${money(item.price)}</td><td>${item.quantity}</td><td>${money(Number(item.price) * Number(item.quantity))}</td></tr>`).join("")}</tbody></table></div><div class="text-end fw-bold">Tổng tiền: ${money(result.order.total_price)}</div></div></div></div></div>`);
    const element = document.querySelector("#order-modal");
    const modal = new bootstrap.Modal(element);
    modal.show();
    element.addEventListener("hidden.bs.modal", () => element.remove());
  } catch (error) {
    toast(error.response?.data?.error || "Không thể tải chi tiết đơn hàng.", "danger");
  }
}

async function load({ ordersOnly = false } = {}) {
  if (!storeId) {
    orders = [];
    customers = [];
    products = [];
    creators = [];
    creatorsAvailable = false;
    renderCompleterFilter();
    render();
    return;
  }
  try {
    if (ordersOnly) {
      orders = await getOrders(storeId, createdDateRange, status);
      render();
      return true;
    }
    const [ordersResult, customersResult, productsResult, creatorsResult] = await Promise.allSettled([
      getOrders(storeId, createdDateRange, status),
      getCustomers(storeId),
      getProducts(storeId),
      getStoreOrderCreators(storeId),
    ]);
    const failedResult = [ordersResult, customersResult, productsResult].find((result) => result.status === "rejected");
    if (failedResult) throw failedResult.reason;
    orders = ordersResult.value;
    customers = customersResult.value;
    products = productsResult.value;
    creators = creatorsResult.status === "fulfilled" && Array.isArray(creatorsResult.value)
      ? creatorsResult.value
      : [];
    creatorsAvailable = creatorsResult.status === "fulfilled";
    renderCompleterFilter();
    render();
    if (creatorsResult.status === "rejected") {
      toast("Không thể tải tên và chức vụ người tạo đơn.", "warning");
    }
    return true;
  } catch (error) {
    orders = [];
    customers = [];
    products = [];
    creators = [];
    creatorsAvailable = false;
    renderCompleterFilter();
    const box = document.querySelector("#order-list");
    box.innerHTML = `<div class="order-empty"><h2 class="h5">Không thể tải dữ liệu đơn hàng</h2><p class="text-muted">${escapeHtml(error.response?.data?.error || "Vui lòng kiểm tra API Gateway và các service.")}</p><button class="btn btn-primary" id="retry-orders">Thử lại</button></div>`;
    document.querySelector("#retry-orders").onclick = (event) => reloadWithFeedback(event.currentTarget, load, "reload-status");
    return false;
  }
}

async function init() {
  user = await getCurrentUser();
  if (!user && !location.search.includes("preview=1")) {
    location.replace("/login");
    return;
  }
  if (!user) user = { role: "admin", username: "Bản xem trước" };
  try {
    stores = await getStores(1, 100);
  } catch {
    stores = [];
  }
  storeId = getInitialStoreId(user, stores);
  // Mở từ chuông thông báo: /orders?status=pending_approval[&store_id=…] lọc sẵn đơn chờ duyệt.
  const params = new URLSearchParams(location.search);
  if (["pending_approval", "pending", "completed"].includes(params.get("status"))) status = params.get("status");
  const linkedStoreId = params.get("store_id");
  if (user.role === "admin" && linkedStoreId && stores.some((store) => String(store.id) === linkedStoreId)) {
    storeId = linkedStoreId;
    saveStoreContext(storeId);
  }
  layout();
  load();
  getApprovalSettings()
    .then((settings) => {
      if (Number(settings?.approval_threshold) > 0) approvalThreshold = Number(settings.approval_threshold);
    })
    .catch(() => {});
}

init();
