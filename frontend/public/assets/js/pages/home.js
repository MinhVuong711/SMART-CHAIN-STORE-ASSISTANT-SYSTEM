import { getCurrentUser, logout } from "../core/auth.js";
import { getStores } from "../services/store.service.js";
import * as analytics from "../services/analytics.service.js";
import { getRecentOrders } from "../services/order.service.js";
import { money, integer, date } from "../core/formatters.js";
import { sidebar } from "../components/sidebar.js";
import { header } from "../components/header.js";
import { footer } from "../components/footer.js";
import { toast } from "../components/toast.js";

const ALL_STORES = "all";
let chart;
const state = { user: null, stores: [], storeId: null };
const app = document.querySelector("#app");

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

  document.querySelector("#logout").onclick = logout;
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
    if (state.storeId === ALL_STORES) {
      sessionStorage.removeItem("smart_chain_store_id");
    } else {
      sessionStorage.setItem("smart_chain_store_id", state.storeId);
    }
    shell();
    load();
  });
}

function loading() {
  document.querySelector("#dashboard").innerHTML = `<div class="text-center py-5"><div class="spinner-border text-primary" role="status"></div><p class="text-muted mt-2">Đang tải dữ liệu...</p></div>`;
}

function aggregateBranchData(branchResults) {
  const summary = {
    total_revenue: 0,
    total_orders: 0,
    today_revenue: 0,
    today_orders: 0,
    total_products: 0,
  };
  const dailyByDate = new Map();
  const productsById = new Map();
  const orders = [];
  let hasFailures = false;

  for (const result of branchResults) {
    const [summaryResult, ordersResult] = result;

    if (summaryResult.status === "fulfilled") {
      const branchSummary = summaryResult.value;
      summary.total_revenue += Number(branchSummary.total_revenue) || 0;
      summary.total_orders += Number(branchSummary.total_orders) || 0;
      summary.today_revenue += Number(branchSummary.today_revenue) || 0;
      summary.today_orders += Number(branchSummary.today_orders) || 0;
      summary.total_products += Number(branchSummary.total_products) || 0;

      const dailyRows = branchSummary.cause_analysis_evidence?.daily_revenue || [];
      for (const row of dailyRows) {
        const key = String(row.date).slice(0, 10);
        const daily = dailyByDate.get(key) || { date: key, total_revenue: 0, total_orders: 0 };
        daily.total_revenue += Number(row.revenue) || 0;
        daily.total_orders += Number(row.order_count) || 0;
        dailyByDate.set(key, daily);
      }

      for (const product of branchSummary.top_products || []) {
        const key = String(product.product_id);
        const current = productsById.get(key) || {
          product_id: product.product_id,
          name: product.name,
          total_quantity: 0,
          total_revenue: 0,
        };
        current.total_quantity += Number(product.total_quantity) || 0;
        current.total_revenue += Number(product.total_revenue) || 0;
        productsById.set(key, current);
      }
    } else {
      hasFailures = true;
    }

    if (ordersResult.status === "fulfilled") {
      orders.push(...ordersResult.value);
    } else {
      hasFailures = true;
    }
  }

  return {
    summary,
    daily: [...dailyByDate.values()].sort((a, b) => b.date.localeCompare(a.date)),
    top: {
      top_products: [...productsById.values()]
        .sort((a, b) => b.total_quantity - a.total_quantity)
        .slice(0, 5),
    },
    orders: orders
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, 5),
    hasFailures,
  };
}

function render(data) {
  const summary = data.summary || {};
  const daily = Array.isArray(data.daily) ? data.daily : [];
  const top = data.top?.top_products || [];
  const orders = Array.isArray(data.orders) ? data.orders : [];
  const scopeText = state.storeId === ALL_STORES ? "toàn bộ chi nhánh" : "chi nhánh đang chọn";

  document.querySelector("#dashboard").innerHTML = `<div class="d-flex justify-content-between align-items-start mb-4"><div><h1 class="h3 mb-1">Trang chủ</h1><p class="text-muted mb-0">Theo dõi hoạt động ${scopeText} theo thời gian thực.</p></div><span class="badge rounded-pill text-bg-light border"><i class="bi bi-clock me-1"></i>Cập nhật vừa xong</span></div><div class="card welcome p-4 mb-4 position-relative"><div class="welcome-accent"></div><div class="position-relative"><p class="text-primary fw-semibold mb-2">BẢNG ĐIỀU KHIỂN</p><h2 class="h4">Xin chào, ${state.user?.username || "bạn"}</h2><p class="text-muted mb-4">Đây là tình hình hoạt động ${scopeText} hôm nay.</p><div class="d-flex gap-4"><div><div class="small text-muted">Doanh thu hôm nay</div><div class="fw-bold">${money(summary.today_revenue)}</div></div><div><div class="small text-muted">Đơn hàng hôm nay</div><div class="fw-bold">${integer(summary.today_orders)}</div></div></div></div></div><div class="row g-3 mb-4">${[["Tổng doanh thu", summary.total_revenue, "cash-coin"], ["Tổng số đơn hàng", summary.total_orders, "receipt"], ["Doanh thu hôm nay", summary.today_revenue, "graph-up-arrow"], ["Đơn hàng hôm nay", summary.today_orders, "cart3"], ["Tổng số sản phẩm", summary.total_products, "box-seam"]].map((item) => `<div class="col-12 col-sm-6 col-xl"><div class="card p-3 h-100"><div class="d-flex justify-content-between"><div><div class="small text-muted mb-2">${item[0]}</div><div class="stat-value">${item[0].includes("doanh thu") ? money(item[1]) : integer(item[1])}</div></div><div class="stat-icon"><i class="bi bi-${item[2]}" aria-hidden="true"></i></div></div></div></div>`).join("")}</div><div class="row g-4"><div class="col-12 col-xl-8"><div class="card p-4 h-100"><div class="d-flex justify-content-between mb-3"><h3 class="h6 mb-0">Doanh thu theo ngày</h3><span class="text-muted small">7 ngày gần nhất</span></div><div class="chart-wrap"><canvas id="revenue-chart" aria-label="Biểu đồ doanh thu theo ngày"></canvas></div></div></div><div class="col-12 col-xl-4"><div class="card p-4 h-100"><h3 class="h6 mb-3">Top sản phẩm bán chạy</h3>${top.length ? `<div class="table-responsive"><table class="table align-middle mb-0"><tbody>${top.map((product, index) => `<tr><td class="text-muted">${index + 1}</td><td class="fw-semibold">${product.name || "Không có tên"}<div class="small text-muted">${integer(product.total_quantity)} sản phẩm</div></td><td class="text-end small">${money(product.total_revenue)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="empty">Chưa có dữ liệu sản phẩm bán chạy.</div>`}</div></div><div class="col-12 col-xl-8"><div class="card p-4"><h3 class="h6 mb-3">Đơn hàng gần đây</h3>${orders.length ? `<div class="table-responsive"><table class="table align-middle mb-0"><thead><tr><th>Mã đơn</th><th>Khách hàng</th><th>Tổng tiền</th><th>Trạng thái</th><th>Ngày tạo</th></tr></thead><tbody>${orders.map((order) => `<tr><td class="fw-semibold">#${order.id}</td><td>${order.customer_name || `KH #${order.customer_id ?? "—"}`}</td><td>${money(order.total_price)}</td><td><span class="status ${order.status === "completed" ? "completed" : ""}">${order.status || "—"}</span></td><td class="text-muted">${date(order.created_at)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="empty">Chưa có đơn hàng nào.</div>`}</div></div><div class="col-12 col-xl-4"><div class="card p-4 h-100 d-flex flex-column"><div class="stat-icon mb-3"><i class="bi bi-stars"></i></div><h3 class="h6">Trợ lý AI</h3><p class="text-muted small flex-grow-1">Hỏi nhanh về doanh thu, đơn hàng, sản phẩm và khách hàng.</p><button class="btn btn-primary" id="ai-coming">Mở trợ lý AI</button></div></div></div>`;

  document.querySelector("#ai-coming").onclick = () => {
    location.href = "/ai";
  };
  if (chart) chart.destroy();
  chart = new Chart(document.querySelector("#revenue-chart"), {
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

async function load() {
  loading();
  const storeIds = state.user?.role === "admin"
    ? (state.storeId === ALL_STORES ? state.stores.map((store) => store.id) : [state.storeId])
    : (state.user?.store_id ? [state.user.store_id] : []);

  if (!storeIds.length) {
    document.querySelector("#dashboard").innerHTML = `<div class="alert alert-info">${state.user?.role === "admin" ? "Chưa có cửa hàng để hiển thị dữ liệu." : "Tài khoản chưa được phân công cửa hàng."}</div>`;
    return;
  }

  const branchResults = await Promise.all(storeIds.map((storeId) => Promise.allSettled([
    analytics.getSummary(storeId),
    getRecentOrders(storeId, 5),
  ])));
  const data = aggregateBranchData(branchResults);
  render(data);
  if (data.hasFailures) {
    toast("Một số dữ liệu chưa tải được. Bạn có thể thử tải lại.", "warning");
  }
}

async function init() {
  state.user = await getCurrentUser();
  if (!state.user) {
    location.replace("/login");
    return;
  }

  try {
    state.stores = await getStores();
  } catch {
    state.stores = [];
  }

  state.storeId = state.user.role === "admin" ? ALL_STORES : state.user.store_id;
  shell();
  document.querySelector(".main")?.insertAdjacentHTML("beforeend", footer());
  load();
}

window.addEventListener("api:auth-error", () => {
  toast("Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.", "warning");
});
init();
