import { getCurrentUser } from "../core/auth.js";
import { getStores } from "../services/store.service.js";
import { createOrder, getOrders, getOrderDetails, completeOrder } from "../services/order.service.js";
import { getCustomers } from "../services/customer.service.js";
import { getProducts } from "../services/product.service.js";
import { getStoreOrderCreators } from "../services/auth.service.js";
import { sidebar } from "../components/sidebar.js";
import { header } from "../components/header.js";
import { footer } from "../components/footer.js";
import { toast } from "../components/toast.js";
import { reloadWithFeedback } from "../components/reload-feedback.js";
import { money } from "../core/formatters.js";

let user;
let stores = [];
let orders = [];
let customers = [];
let products = [];
let creators = [];
let storeId = "";
let query = "";
let status = "";
let page = 1;
let limit = 10;
const app = document.querySelector("#app");
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[char]));

function layout() {
  const store = stores.find((item) => String(item.id) === String(storeId));
  app.innerHTML = `<div class="app-shell">${sidebar(user)}<main class="main d-flex flex-column">${header(user, stores, storeId)}<section class="content flex-grow-1"><div class="order-hero mb-4"><div class="text-primary small fw-semibold">QUẢN LÝ ĐƠN HÀNG</div><h1 class="h3 mb-1">Quản lý đơn hàng</h1><p class="text-muted mb-2">Tạo và theo dõi đơn hàng theo từng cửa hàng.</p><span class="badge text-bg-light border"><i class="bi bi-receipt me-1"></i>${escapeHtml(store?.name || "Chưa chọn cửa hàng")} · <span id="order-count">${orders.length}</span> đơn hàng</span></div><div class="card"><div class="order-toolbar"><div class="d-flex gap-2 flex-wrap"><div class="page-search"><input id="search" class="form-control" value="${escapeHtml(query)}" placeholder="Tìm mã đơn hoặc tên khách hàng..." aria-label="Lọc đơn hàng theo mã đơn hoặc tên khách hàng" aria-describedby="list-filter-help"><small class="filter-help" id="list-filter-help">Trên desktop, ô tìm nhanh ở header lọc cùng danh sách này; bộ lọc trạng thái bên cạnh giới hạn theo tình trạng đơn.</small></div><select id="status" class="form-select" aria-label="Lọc trạng thái"><option value="">Tất cả trạng thái</option><option value="pending">Chờ xử lý</option><option value="completed">Hoàn thành</option></select></div><div class="d-flex gap-2"><select id="limit" class="form-select" aria-label="Số bản ghi"><option>10</option><option>20</option><option>50</option></select><button class="btn btn-outline-primary" id="reload"><i class="bi bi-arrow-clockwise"></i> Tải lại</button><button class="btn btn-primary" id="add" ${storeId ? "" : "disabled"}><i class="bi bi-plus-lg"></i> Tạo đơn hàng</button></div></div><div id="order-list"></div></div></section>${footer()}</main></div>`;
  const searchHelp = document.querySelector("#list-filter-help");
  if (searchHelp) searchHelp.textContent = "Dùng ô tìm kiếm và bộ lọc trạng thái để thu hẹp danh sách.";

  const reload = document.querySelector("#reload");
  reload.className = "btn btn-sm btn-outline-primary reload-button";
  reload.innerHTML = '<i class="bi bi-arrow-clockwise"></i><span>Tải lại</span>';
  reload.disabled = !storeId;
  const reloadStatus = document.createElement("span");
  reloadStatus.id = "reload-status";
  reloadStatus.className = "reload-status";
  reloadStatus.setAttribute("role", "status");
  reloadStatus.setAttribute("aria-live", "polite");
  document.querySelector(".order-toolbar").after(reloadStatus);

  document.querySelector("#menu-toggle")?.addEventListener("click", () => {
    document.querySelector("#sidebar").classList.toggle("open");
    document.querySelector("#backdrop").classList.toggle("show");
  });
  document.querySelector("#store-select")?.addEventListener("change", (event) => {
    storeId = event.target.value;
    sessionStorage.setItem("smart_chain_store_id", storeId);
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
    status = event.target.value;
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
  document.querySelector("#add").onclick = showCreateOrderModal;
}

function render() {
  const count = document.querySelector("#order-count");
  if (count) count.textContent = String(orders.length);
  const filtered = orders.filter((order) => {
    const customerName = customers.find((customer) => String(customer.id) === String(order.customer_id))?.name || "";
    return (!status || order.status === status)
      && (!query || String(order.id).includes(query) || customerName.toLowerCase().includes(query));
  });
  const total = Math.ceil(filtered.length / limit) || 1;
  const rows = filtered.slice((page - 1) * limit, page * limit);
  const box = document.querySelector("#order-list");

  box.innerHTML = rows.length
    ? `<div class="table-responsive"><table class="table order-table align-middle"><caption class="visually-hidden">Danh sách đơn hàng</caption><thead><tr><th>Mã đơn</th><th>Khách hàng</th><th>Tổng tiền</th><th>Trạng thái</th><th>Người tạo</th><th>Thao tác</th></tr></thead><tbody>${rows.map((order) => {
      const creator = creators.find((item) => String(item.id) === String(order.created_by));
      const creatorRole = creator?.role === "admin" ? "Admin" : creator?.role === "staff" ? "Staff" : "Chưa xác định";
      const orderStatus = String(order.status || "").toLowerCase();
      const statusLabel = orderStatus === "pending" ? "Chờ xử lý" : orderStatus === "completed" ? "Hoàn thành" : order.status || "Không xác định";
      const completeButton = orderStatus === "pending"
        ? `<button class="btn btn-sm btn-primary complete-order" data-id="${order.id}">Hoàn thành</button>`
        : "";
      return `<tr><td><strong>#${order.id}</strong></td><td>${escapeHtml(customers.find((customer) => String(customer.id) === String(order.customer_id))?.name || `Khách hàng #${order.customer_id}`)}</td><td>${money(order.total_price)}</td><td><span class="status ${orderStatus === "pending" ? "status-pending" : ""}">${escapeHtml(statusLabel)}</span></td><td><span>${escapeHtml(creator?.username || `Người dùng #${order.created_by}`)}</span><small class="order-creator-role">${creatorRole}</small></td><td><div class="order-actions"><button class="btn btn-sm btn-outline-primary detail" data-id="${order.id}" aria-label="Xem chi tiết"><i class="bi bi-eye"></i> Xem</button>${completeButton}</div></td></tr>`;
    }).join("")}</tbody></table></div><div class="d-flex justify-content-between p-3 order-pagination"><small class="text-muted">Hiển thị ${(page - 1) * limit + 1}–${Math.min(page * limit, filtered.length)} trong ${filtered.length} đơn hàng</small><div class="pagination-actions"><button class="btn btn-sm btn-outline-secondary" id="prev" ${page === 1 ? "disabled" : ""}>Trang trước</button><button class="btn btn-sm btn-outline-secondary" id="next" ${page >= total ? "disabled" : ""}>Trang sau</button></div></div>`
    : `<div class="order-empty"><i class="bi bi-receipt fs-1 text-primary"></i><h2 class="h5 mt-3">${query || status ? "Không tìm thấy đơn hàng phù hợp" : "Chưa có đơn hàng"}</h2><p class="text-muted">${query || status ? "Hãy thử bộ lọc khác." : "Tạo đơn hàng đầu tiên cho cửa hàng."}</p></div>`;

  const orderTable = box.querySelector(".order-table");
  if (orderTable) {
    const headerRow = orderTable.querySelector("thead tr");
    const completedHeader = document.createElement("th");
    completedHeader.textContent = "Người hoàn thành";
    headerRow.insertBefore(completedHeader, headerRow.lastElementChild);
    orderTable.querySelectorAll("tbody tr").forEach((row, index) => {
      const order = rows[index];
      const creator = creators.find((item) => String(item.id) === String(order.created_by));
      const creatorCode = document.createElement("small");
      creatorCode.className = "order-identity-code";
      creatorCode.textContent = `Mã: ${creator?.employee_code || "Chưa xác định"}`;
      row.children[4].append(creatorCode);

      const completedById = order.completed_by;
      const completer = completedById == null
        ? null
        : creators.find((item) => String(item.id) === String(completedById));
      const completedCell = document.createElement("td");
      const completedName = document.createElement("span");
      completedName.textContent = completer?.username || (completedById == null ? "Chưa xác định" : `Người dùng #${completedById}`);
      const completedRole = document.createElement("small");
      completedRole.className = "order-creator-role";
      completedRole.textContent = completer?.role === "admin"
        ? "Admin"
        : completer?.role === "staff" ? "Staff" : completedById == null ? "Chưa ghi nhận" : "Không xác định";
      const completedCode = document.createElement("small");
      completedCode.className = "order-identity-code";
      completedCode.textContent = `Mã: ${completer?.employee_code || "Chưa xác định"}`;
      completedCell.append(completedName, completedRole, completedCode);
      row.insertBefore(completedCell, row.lastElementChild);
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
}

async function markOrderComplete(orderId, button) {
  if (!window.confirm(`Xác nhận chuyển đơn hàng #${orderId} sang Hoàn thành?`)) return;
  button.disabled = true;
  try {
    const result = await completeOrder(orderId);
    toast(result.order?.already_completed ? "Đơn hàng đã được hoàn thành trước đó." : "Đã hoàn thành đơn hàng.", "success");
    await load();
  } catch (error) {
    toast(error.response?.data?.error || "Không thể hoàn thành đơn hàng.", "danger");
    button.disabled = false;
  }
}

function addOrderItemRow(container, productId = "") {
  const row = document.createElement("div");
  row.className = "row g-2 align-items-end mb-2 order-item-row";
  row.innerHTML = `<div class="col-md-7"><label class="form-label">Sản phẩm</label><select class="form-select order-product" required><option value="">Chọn sản phẩm</option>${products.map((product) => `<option value="${product.id}" ${String(product.id) === String(productId) ? "selected" : ""}>${escapeHtml(product.name)} · ${money(product.price)}</option>`).join("")}</select></div><div class="col-md-3"><label class="form-label">Số lượng</label><input class="form-control order-quantity" type="number" min="1" step="1" value="1" required></div><div class="col-md-2"><button type="button" class="btn btn-outline-danger w-100 remove-order-item" aria-label="Xóa sản phẩm">Xóa</button></div>`;
  container.append(row);
  row.querySelector(".order-product").addEventListener("change", updateOrderEstimate);
  row.querySelector(".order-quantity").addEventListener("input", updateOrderEstimate);
  row.querySelector(".remove-order-item").addEventListener("click", () => {
    row.remove();
    updateOrderEstimate();
  });
  updateOrderEstimate();
}

function updateOrderEstimate() {
  const total = [...document.querySelectorAll(".order-item-row")].reduce((sum, row) => {
    const product = products.find((item) => String(item.id) === row.querySelector(".order-product").value);
    const quantity = Number(row.querySelector(".order-quantity").value);
    return sum + (product && Number.isFinite(quantity) && quantity > 0 ? Number(product.price) * quantity : 0);
  }, 0);
  const estimate = document.querySelector("#order-estimate");
  if (estimate) estimate.textContent = money(total);
}

function showCreateOrderModal() {
  if (!storeId) {
    toast("Vui lòng chọn cửa hàng trước khi tạo đơn hàng.", "warning");
    return true;
  }
  if (!customers.length || !products.length) {
    toast("Cửa hàng cần có ít nhất một khách hàng và một sản phẩm để tạo đơn hàng.", "warning");
    return;
  }

  document.body.insertAdjacentHTML("beforeend", `<div class="modal fade" id="create-order-modal" tabindex="-1"><div class="modal-dialog modal-lg"><div class="modal-content"><form id="create-order-form"><div class="modal-header"><h2 class="modal-title fs-5">Tạo đơn hàng</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Đóng"></button></div><div class="modal-body"><div id="order-form-error" class="text-danger small mb-2" role="alert"></div><label class="form-label" for="order-customer">Khách hàng *</label><select id="order-customer" class="form-select mb-3" required><option value="">Chọn khách hàng</option>${customers.map((customer) => `<option value="${customer.id}">${escapeHtml(customer.name)} · ${escapeHtml(customer.phone || "")}</option>`).join("")}</select><div class="d-flex justify-content-between align-items-center mb-2"><h3 class="h6 mb-0">Sản phẩm</h3><button type="button" class="btn btn-sm btn-outline-primary" id="add-order-item"><i class="bi bi-plus-lg"></i> Thêm sản phẩm</button></div><div id="order-items"></div><div class="text-end fw-semibold mt-3">Tạm tính: <span id="order-estimate">${money(0)}</span><div class="small text-muted fw-normal">Giá cuối cùng được tính lại từ dữ liệu sản phẩm trên máy chủ.</div></div></div><div class="modal-footer"><button type="button" class="btn btn-light" data-bs-dismiss="modal">Hủy</button><button class="btn btn-primary" id="save-order">Tạo đơn hàng</button></div></form></div></div></div>`);

  const element = document.querySelector("#create-order-modal");
  const modal = new bootstrap.Modal(element);
  const itemsContainer = element.querySelector("#order-items");
  modal.show();
  element.addEventListener("hidden.bs.modal", () => element.remove());
  addOrderItemRow(itemsContainer);
  element.querySelector("#add-order-item").onclick = () => addOrderItemRow(itemsContainer);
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
      await createOrder({ customer_id: customerId, items });
      modal.hide();
      toast("Tạo đơn hàng thành công.", "success");
      await load();
    } catch (requestError) {
      error.textContent = requestError.response?.data?.error || "Không thể tạo đơn hàng. Vui lòng kiểm tra kết nối và thử lại.";
      saveButton.disabled = false;
    }
  };
}

async function detail(id) {
  try {
    const result = await getOrderDetails(id);
    const items = result.items || [];
    document.body.insertAdjacentHTML("beforeend", `<div class="modal fade" id="order-modal" tabindex="-1"><div class="modal-dialog modal-lg"><div class="modal-content"><div class="modal-header"><h2 class="modal-title fs-5">Chi tiết đơn hàng #${result.order.id}</h2><button class="btn-close" data-bs-dismiss="modal" aria-label="Đóng"></button></div><div class="modal-body"><p>Khách hàng: <strong>${escapeHtml(customers.find((customer) => String(customer.id) === String(result.order.customer_id))?.name || `Khách hàng #${result.order.customer_id}`)}</strong></p><div class="table-responsive"><table class="table"><thead><tr><th>Sản phẩm</th><th>Đơn giá</th><th>Số lượng</th><th>Thành tiền</th></tr></thead><tbody>${items.map((item) => `<tr><td>${escapeHtml(products.find((product) => String(product.id) === String(item.product_id))?.name || `Sản phẩm #${item.product_id}`)}</td><td>${money(item.price)}</td><td>${item.quantity}</td><td>${money(Number(item.price) * Number(item.quantity))}</td></tr>`).join("")}</tbody></table></div><div class="text-end fw-bold">Tổng tiền: ${money(result.order.total_price)}</div></div></div></div></div>`);
    const element = document.querySelector("#order-modal");
    const modal = new bootstrap.Modal(element);
    modal.show();
    element.addEventListener("hidden.bs.modal", () => element.remove());
  } catch (error) {
    toast(error.response?.data?.error || "Không thể tải chi tiết đơn hàng.", "danger");
  }
}

async function load() {
  if (!storeId) {
    orders = [];
    customers = [];
    products = [];
    creators = [];
    render();
    return;
  }
  try {
    const [ordersResult, customersResult, productsResult, creatorsResult] = await Promise.allSettled([
      getOrders(storeId),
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
  storeId = user.role === "staff"
    ? user.store_id
    : sessionStorage.getItem("smart_chain_store_id") || "";
  layout();
  load();
}

init();
