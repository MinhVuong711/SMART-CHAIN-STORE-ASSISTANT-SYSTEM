import { getCurrentUser } from "../core/auth.js";
import { getStores } from "../services/store.service.js";
import * as analytics from "../services/analytics.service.js";
import { getRecentOrders } from "../services/order.service.js";
import { getCustomerById } from "../services/customer.service.js";
import { money, integer, date } from "../core/formatters.js";
import { aggregateBranchData } from "../utils/dashboard-aggregation.js";
import { fetchRecentOrderCustomerDetails } from "../utils/recent-order-customers.js";
import { getInitialStoreId, saveStoreContext } from "../utils/store-context.js";
import { sidebar } from "../components/sidebar.js";
import { header } from "../components/header.js";
import { footer } from "../components/footer.js";
import { toast } from "../components/toast.js";
import { orderStatusClass, orderStatusLabel } from "../utils/order-status.js";

const ALL_STORES = "all";
let chart;
let dashboardLoadVersion = 0;
const state = { user: null, stores: [], storeId: null };
const app = document.querySelector("#app");
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[char]));

function shell() {
  app.innerHTML = `<div class="app-shell">${sidebar(state.user)}<main class="main">${header(state.user, state.stores, state.storeId)}<section class="content"><div id="dashboard"></div></section></main></div>`;

  const storeSelect = document.querySelector("#store-select");
  if (state.user?.role === "admin" && storeSelect) {
    const allOption = document.createElement("option");
    allOption.value = ALL_STORES;
    allOption.textContent = "Tất cả chi nhánh";
    storeSelect.add(allOption, 0);
    storeSelect.value = state.storeId;
  }

  document.querySelector("#menu-toggle")?.addEventListener("click", () => {
    document.querySelector("#sidebar").classList.toggle("open");
    document.querySelector("#backdrop").classList.toggle("show");
  });
  document.querySelector("#backdrop")?.addEventListener("click", () => {
    document.querySelector("#menu-toggle").click();
  });
  document.querySelectorAll("[data-coming]").forEach((element) => {
    element.onclick = () => {
      toast("Chức năng sẽ được phát triển ở giai đoạn tiếp theo", "secondary");
      return false;
    };
  });
  storeSelect?.addEventListener("change", (event) => {
    state.storeId = event.target.value;
    saveStoreContext(state.storeId, ALL_STORES);
    shell();
    load();
  });
}

function loading() {
  document.querySelector("#dashboard").innerHTML = `<div class="text-center py-5"><div class="spinner-border text-primary" role="status"></div><p class="text-muted mt-2">Đang tải dữ liệu...</p></div>`;
}

function render(data) {
  const isStaff = state.user?.role === "staff";
  const displayName = state.user?.full_name?.trim() || state.user?.username || "bạn";
  const summary = data.summary || {};
  const daily = Array.isArray(data.daily) ? data.daily : [];
  const top = data.top?.top_products || [];
  const orders = Array.isArray(data.orders) ? data.orders : [];
  const orderPlaceholder = data.ordersComplete ? "Chưa có đơn hàng nào." : "Không thể tải đầy đủ đơn hàng gần đây.";
  const scopeText = state.storeId === ALL_STORES ? "toàn bộ chi nhánh" : "chi nhánh đang chọn";
  const welcomeSummary = isStaff ? "" : `<div class="d-flex gap-4"><div><div class="small text-muted">Doanh thu hôm nay</div><div class="fw-bold">${money(summary.today_revenue)}</div></div><div><div class="small text-muted">Đơn hàng hôm nay</div><div class="fw-bold">${integer(summary.today_orders)}</div></div></div>`;
  const summaryCards = isStaff ? "" : `<div class="row g-3 mb-4">${[["Tổng doanh thu", summary.total_revenue, "cash-coin"], ["Tổng số đơn hàng", summary.total_orders, "receipt"], ["Doanh thu hôm nay", summary.today_revenue, "graph-up-arrow"], ["Đơn hàng hôm nay", summary.today_orders, "cart3"], ["Tổng số sản phẩm", summary.total_products, "box-seam"]].map((item) => `<div class="col-12 col-sm-6 col-xl"><div class="card p-3 h-100"><div class="d-flex justify-content-between"><div><div class="small text-muted mb-2">${item[0]}</div><div class="stat-value">${item[0].includes("doanh thu") ? money(item[1]) : integer(item[1])}</div></div><div class="stat-icon"><i class="bi bi-${item[2]}" aria-hidden="true"></i></div></div></div></div>`).join("")}</div>`;
  const summaryPanels = isStaff ? "" : `<div class="col-12 col-xl-8"><div class="card p-4 h-100"><div class="d-flex justify-content-between mb-3"><h3 class="h6 mb-0">Doanh thu theo ngày</h3><span class="text-muted small">7 ngày gần nhất</span></div><div class="chart-wrap"><canvas id="revenue-chart" aria-label="Biểu đồ doanh thu theo ngày"></canvas></div></div></div>`;
  const topPlaceholder = data.topProductsComplete ? "Chưa có dữ liệu sản phẩm bán chạy." : "Không thể tải dữ liệu sản phẩm bán chạy.";
  const topProductsPanel = `<div class="${isStaff ? "col-12" : "col-12 col-xl-4"}"><div class="card p-4 h-100"><h3 class="h6 mb-3">Top sản phẩm bán chạy</h3>${top.length ? `<div class="table-responsive"><table class="table align-middle mb-0"><tbody>${top.map((product, index) => `<tr${index < 3 ? ` class="top-product-rank top-product-rank-${index + 1}"` : ""}><td class="text-muted">${index + 1}</td><td class="fw-semibold">${escapeHtml(product.name || "Không có tên")}<div class="small text-muted">${integer(product.total_quantity)} sản phẩm</div></td><td class="text-end small">${money(product.total_revenue)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="empty">${topPlaceholder}</div>`}</div></div>`;
  const recentOrdersPanel = `<div class="${isStaff ? "col-12" : "col-12 col-xl-8"}"><div class="card p-4"><h3 class="h6 mb-3">Đơn hàng gần đây</h3>${orders.length ? `<div class="table-responsive"><table class="table align-middle mb-0"><thead><tr><th>Mã đơn</th><th>Khách hàng</th><th>Tổng tiền</th><th>Trạng thái</th><th>Ngày tạo</th></tr></thead><tbody>${orders.map((order) => {
    const customerId = order.customer_id == null ? "" : String(order.customer_id);
    const customerName = order.customer_name || `KH #${customerId || "—"}`;
    const vipHidden = String(order.customer_type || "").toLowerCase() === "vip" ? "" : "hidden";
    return `<tr><td class="fw-semibold">#${order.id}</td><td class="dashboard-recent-customer" data-customer-id="${escapeHtml(customerId)}"><div class="customer-name-row"><strong class="dashboard-recent-customer-name">${escapeHtml(customerName)}</strong><span class="customer-vip-badge" ${vipHidden}>VIP</span></div>${customerId ? `<div class="small text-muted">CusID: #${escapeHtml(customerId)}</div>` : ""}</td><td>${money(order.total_price)}</td><td><span class="status ${orderStatusClass(order.status)}">${escapeHtml(orderStatusLabel(order.status))}</span></td><td class="text-muted">${date(order.created_at)}</td></tr>`;
  }).join("")}</tbody></table></div>` : `<div class="empty">${orderPlaceholder}</div>`}</div></div>`;
  const aiPanel = isStaff ? "" : `<div class="col-12 col-xl-4"><div class="card p-4 h-100 d-flex flex-column"><div class="stat-icon mb-3"><i class="bi bi-stars"></i></div><h3 class="h6">Trợ lý AI</h3><p class="text-muted small flex-grow-1">Hỏi nhanh về doanh thu, đơn hàng, sản phẩm và khách hàng.</p><button class="btn btn-primary" id="ai-coming">Mở trợ lý AI</button></div></div>`;

  document.querySelector("#dashboard").innerHTML = `<div class="d-flex justify-content-between align-items-start mb-4"><div><h1 class="h3 mb-1">Trang chủ</h1><p class="text-muted mb-0">Theo dõi hoạt động ${scopeText} theo thời gian thực.</p></div><span class="badge rounded-pill text-bg-light border"><i class="bi bi-clock me-1"></i>Cập nhật vừa xong</span></div><div class="card welcome p-4 mb-4 position-relative"><div class="welcome-accent"></div><div class="position-relative"><p class="text-primary fw-semibold mb-2">BẢNG ĐIỀU KHIỂN</p><h2 class="h4">Xin chào, ${escapeHtml(displayName)}</h2><p class="text-muted mb-4">Đây là tình hình hoạt động ${scopeText} hôm nay.</p>${welcomeSummary}</div></div>${summaryCards}<div class="row g-4">${summaryPanels}${topProductsPanel}${recentOrdersPanel}${aiPanel}</div>`;

  document.querySelector("#ai-coming")?.addEventListener("click", () => {
    location.href = "/ai";
  });
  if (chart) chart.destroy();
  chart = null;
  const chartCanvas = document.querySelector("#revenue-chart");
  if (!isStaff && chartCanvas) chart = new Chart(chartCanvas, {
    type: "line",
    data: {
      labels: daily.map((row) => row.date),
      datasets: [{
        label: "Doanh thu",
        data: daily.map((row) => Number(row.total_revenue) || 0),
        borderColor: "#0e8178",
        backgroundColor: "#0e81781f",
        fill: true,
        tension: 0.35,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (context) => money(context.raw) } },
      },
      scales: {
        y: { ticks: { callback: (value) => money(value) } },
        x: { grid: { display: false } },
      },
    },
  });
}

async function hydrateRecentOrderCustomers(orders, requestVersion) {
  const { customers, failures } = await fetchRecentOrderCustomerDetails(orders, getCustomerById);
  if (requestVersion !== dashboardLoadVersion) return;

  failures.forEach(({ customerId, reason }) => {
    console.warn(`Could not load customer ${customerId} for recent orders:`, reason);
  });

  document.querySelectorAll(".dashboard-recent-customer").forEach((cell) => {
    const customer = customers.get(cell.dataset.customerId);
    if (!customer) return;
    if (customer.name) cell.querySelector(".dashboard-recent-customer-name").textContent = customer.name;
    if (customer.customerType === "vip") cell.querySelector(".customer-vip-badge").hidden = false;
  });
}

async function load() {
  const requestVersion = ++dashboardLoadVersion;
  loading();
  const includeSummary = state.user?.role !== "staff";
  const storeIds = state.user?.role === "admin"
    ? (state.storeId === ALL_STORES ? state.stores.map((store) => store.id) : [state.storeId])
    : (state.user?.store_id ? [state.user.store_id] : []);

  if (!storeIds.length) {
    document.querySelector("#dashboard").innerHTML = `<div class="alert alert-info">${state.user?.role === "admin" ? "Chưa có cửa hàng để hiển thị dữ liệu." : "Tài khoản chưa được phân công cửa hàng."}</div>`;
    return;
  }

  const branchResults = [];
  for (let offset = 0; offset < storeIds.length; offset += 3) {
    const batch = await Promise.all(storeIds.slice(offset, offset + 3).map(async (storeId) => {
      const requests = includeSummary
        ? [analytics.getSummary(storeId), getRecentOrders(storeId, 5)]
        : [analytics.getTopProducts(storeId, 5), getRecentOrders(storeId, 5)];
      const results = await Promise.allSettled(requests);
      const summaryResult = includeSummary ? results[0] : null;
      const topProductsResult = includeSummary ? null : results[0];
      const ordersResult = results[1];
      return { storeId, summaryResult, topProductsResult, ordersResult };
    }));
    branchResults.push(...batch);
  }
  const data = aggregateBranchData(branchResults, { includeSummary });
  render(data);
  hydrateRecentOrderCustomers(data.orders, requestVersion)
    .catch((error) => console.error("Could not update recent order customer names:", error));
  if (data.failedStoreIds.length) {
    const names = data.failedStoreIds.map((storeId) =>
      state.stores.find((store) => Number(store.id) === Number(storeId))?.name || `chi nhánh ${storeId}`);
    const status = !includeSummary || data.summaryComplete
      ? "danh sách đơn hàng có thể chưa đầy đủ."
      : "các tổng hợp đã được ẩn để tránh hiển thị sai.";
    toast(`Không tải đủ dữ liệu từ ${names.join(", ")}; ${status}`, "warning");
  }
  if (data.topProductsFailedStoreIds.length) {
    const names = data.topProductsFailedStoreIds.map((storeId) =>
      state.stores.find((store) => Number(store.id) === Number(storeId))?.name || `chi nhánh ${storeId}`);
    toast(`Không thể tải top sản phẩm bán chạy từ ${names.join(", ")}.`, "warning");
  }
}

async function init() {
  state.user = await getCurrentUser();
  if (!state.user) {
    location.replace("/login");
    return;
  }

  try {
    state.stores = await getStores(1, 100, state.user);
  } catch {
    state.stores = [];
  }

  state.storeId = getInitialStoreId(state.user, state.stores, ALL_STORES);
  shell();
  document.querySelector(".main")?.insertAdjacentHTML("beforeend", footer());
  load();
}

window.addEventListener("api:auth-error", () => {
  toast("Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.", "warning");
});
init();
