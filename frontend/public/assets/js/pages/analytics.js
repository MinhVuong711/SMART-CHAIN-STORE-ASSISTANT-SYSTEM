import { getCurrentUser } from "../core/auth.js";
import { getStores } from "../services/store.service.js";
import * as api from "../services/analytics.service.js";
import { sidebar } from "../components/sidebar.js";
import { header } from "../components/header.js";
import { footer } from "../components/footer.js";
import { reloadWithFeedback } from "../components/reload-feedback.js";
import { money, integer } from "../core/formatters.js";

const app = document.querySelector("#app");
let user;
let stores = [];
let storeId;
let charts = {};
let limit = 5;
let loadVersion = 0;
let currentSummary = null;
let currentDailyRows = [];
let currentStoreName = "";
let refreshedAt = null;
let metricTrigger = null;
let selectedPeriod = "";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[char]));

function layout() {
  app.innerHTML = `<div class="app-shell">${sidebar(user)}<main class="main d-flex flex-column">${header(user, stores, storeId)}<section class="content flex-grow-1"><div class="analytics-hero mb-4"><div><nav aria-label="breadcrumb"><ol class="breadcrumb"><li class="breadcrumb-item"><a href="/">Trang chủ</a></li><li class="breadcrumb-item active" aria-current="page">Thống kê</li></ol></nav><h1 class="h3 mb-1">Thống kê kinh doanh</h1><p class="mb-0">Theo dõi doanh thu, đơn hàng và sản phẩm nổi bật của cửa hàng.</p></div><div class="analytics-toolbar"><label class="visually-hidden" for="top-limit">Số sản phẩm bán chạy</label><select id="top-limit" class="form-select form-select-sm" aria-label="Số sản phẩm bán chạy"><option value="5">Top 5 sản phẩm</option><option value="10">Top 10 sản phẩm</option></select><button class="btn btn-light btn-sm" id="reload"><i class="bi bi-arrow-clockwise"></i> Tải lại</button><span id="reload-status" class="reload-status" role="status" aria-live="polite"></span></div></div><div id="analytics-content"></div></section>${footer()}</main></div><dialog class="metric-dialog" id="metric-dialog" aria-labelledby="metric-dialog-title"><div class="metric-dialog-header"><div><span class="metric-dialog-eyebrow">Chi tiết thống kê</span><h2 id="metric-dialog-title"></h2></div><button type="button" class="btn-close" id="metric-dialog-close" aria-label="Đóng"></button></div><div class="metric-dialog-body" id="metric-dialog-body"></div></dialog>`;
  const intro = app.querySelector(".analytics-hero p");
  intro.textContent = "Bộ lọc thời gian áp dụng cho doanh thu, đơn hàng, sản phẩm và bảng xếp hạng. Thẻ Hôm nay luôn hiển thị dữ liệu trong ngày.";
  const toolbar = app.querySelector(".analytics-toolbar");
  const initialPeriod = selectedPeriod || currentMonth();
  const isAllTime = initialPeriod === "all";
  const [selectedYear, selectedMonthNumber] = (isAllTime ? currentMonth() : initialPeriod).split("-");
  const monthControl = document.createElement("div");
  monthControl.className = "analytics-period-control";
  const monthLabel = document.createElement("label");
  monthLabel.htmlFor = "report-month";
  monthLabel.textContent = "Thời gian";
  const monthInput = document.createElement("select");
  monthInput.id = "report-month";
  monthInput.className = "form-control form-control-sm";
  monthInput.setAttribute("aria-label", "Chọn khoảng thời gian áp dụng cho báo cáo");
  const allTimeOption = document.createElement("option");
  allTimeOption.value = "all";
  allTimeOption.textContent = "Tất cả thời gian";
  monthInput.append(allTimeOption);
  for (let month = 1; month <= 12; month += 1) {
    const option = document.createElement("option");
    option.value = String(month).padStart(2, "0");
    option.textContent = `Tháng ${month}`;
    monthInput.append(option);
  }
  monthInput.value = isAllTime ? "all" : selectedMonthNumber;
  monthControl.append(monthLabel, monthInput);

  const yearControl = document.createElement("div");
  yearControl.className = "analytics-period-control";
  const yearLabel = document.createElement("label");
  yearLabel.htmlFor = "report-year";
  yearLabel.textContent = "Năm";
  const yearInput = document.createElement("input");
  yearInput.id = "report-year";
  yearInput.type = "number";
  yearInput.min = "1000";
  yearInput.max = "9999";
  yearInput.step = "1";
  yearInput.required = true;
  yearInput.value = selectedYear;
  yearInput.className = "form-control form-control-sm";
  yearInput.setAttribute("aria-label", "Nhập năm áp dụng cho toàn bộ báo cáo");
  yearControl.hidden = isAllTime;
  yearControl.append(yearLabel, yearInput);
  toolbar.prepend(yearControl);
  toolbar.prepend(monthControl);
  const reload = document.querySelector("#reload");
  reload.className = "btn btn-sm btn-outline-primary reload-button";
  reload.innerHTML = '<i class="bi bi-arrow-clockwise"></i><span>Tải lại</span>';
  reload.disabled = !storeId;

  document.querySelector("#menu-toggle")?.addEventListener("click", () => {
    document.querySelector("#sidebar").classList.toggle("open");
    document.querySelector("#backdrop").classList.toggle("show");
  });
  document.querySelector("#reload").addEventListener("click", (event) => (
    reloadWithFeedback(event.currentTarget, load, "reload-status")
  ));
  document.querySelector("#top-limit").value = String(limit);
  document.querySelector("#top-limit").addEventListener("change", (event) => {
    limit = Number(event.target.value);
    load();
  });
  const updateReportMonth = () => {
    const period = reportPeriodFromControls();
    if (!period) return;
    selectedPeriod = period;
    yearControl.hidden = period === "all";
    load();
  };
  monthInput.addEventListener("change", updateReportMonth);
  yearInput.addEventListener("change", updateReportMonth);
  document.querySelector("#store-select")?.addEventListener("change", (event) => {
    storeId = event.target.value;
    if (storeId) sessionStorage.setItem("smart_chain_store_id", storeId);
    else sessionStorage.removeItem("smart_chain_store_id");
    load();
  });

  const dialog = document.querySelector("#metric-dialog");
  document.querySelector("#metric-dialog-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener("close", () => {
    if (metricTrigger?.isConnected) metricTrigger.focus();
    metricTrigger = null;
  });
  document.querySelector("#analytics-content").addEventListener("click", (event) => {
    const trigger = event.target instanceof Element ? event.target.closest(".metric-info") : null;
    if (!trigger || !dialog.isConnected) return;
    metricTrigger = trigger;
    renderMetricDetails(trigger.dataset.metric, trigger.dataset.title, trigger.dataset.value);
    dialog.showModal();
  });
}

function card(label, value, metric) {
  return `<div class="col-6 col-xl"><div class="analytics-card h-100"><div class="text-muted small">${label}</div><div class="d-flex justify-content-between align-items-end mt-2"><strong class="fs-4">${esc(value)}</strong><button type="button" class="metric-info" data-title="${esc(label)}" data-value="${esc(value)}" data-metric="${metric}" aria-label="Xem chi tiết ${esc(label)}" title="Xem chi tiết"><i class="bi bi-info-circle" aria-hidden="true"></i></button></div></div></div>`;
}

function formatDate(value) {
  if (!value) return "Chưa có dữ liệu";
  return new Date(`${value}T00:00:00`).toLocaleDateString("vi-VN");
}

function statusBreakdown() {
  const counts = currentSummary?.status_counts || {};
  const entries = Object.entries(counts);
  if (!entries.length) return [];
  const countFor = (names) => names.reduce((sum, name) => sum + Number(counts[name] || 0), 0);
  const completed = countFor(["completed", "complete", "fulfilled", "delivered"]);
  const cancelled = countFor(["cancelled", "canceled", "cancel", "void", "voided", "refunded", "returned"]);
  const other = Math.max(0, Number(currentSummary.total_orders || 0) - completed - cancelled);
  return [
    ["Hoàn tất", completed],
    ["Hủy / hoàn tiền", cancelled],
    ["Trạng thái khác", other],
  ];
}

function compareWithYesterday(current, previous, kind) {
  if (previous === 0) {
    return current === 0
      ? "Không phát sinh hôm nay và hôm qua."
      : `Hôm nay phát sinh ${kind === "money" ? money(current) : integer(current)}; hôm qua không có dữ liệu.`;
  }
  const delta = current - previous;
  const percent = (delta / previous) * 100;
  const absolute = kind === "money" ? money(Math.abs(delta)) : integer(Math.abs(delta));
  return `${delta >= 0 ? "Tăng" : "Giảm"} ${Math.abs(percent).toFixed(1)}% (${absolute}) so với hôm qua.`;
}

function trendMarkup(kind) {
  const rows = currentDailyRows.slice(-7);
  if (!rows.length) return '<div class="metric-trend-empty">Chưa có dữ liệu theo ngày để so sánh.</div>';
  const values = rows.map((row) => Number(kind === "money" ? row.revenue : row.order_count) || 0);
  const max = Math.max(...values, 1);
  return `<div class="metric-trend-list">${rows.map((row, index) => {
    const width = Math.max(values[index] ? 5 : 0, (values[index] / max) * 100);
    const value = kind === "money" ? money(values[index]) : integer(values[index]);
    return `<div class="metric-trend-row"><span>${formatDate(row.date)}</span><div class="metric-trend-track"><i style="width:${width}%"></i></div><strong>${esc(value)}</strong></div>`;
  }).join("")}</div>`;
}

function renderMetricDetails(metric, title, displayValue) {
  const body = document.querySelector("#metric-dialog-body");
  if (!currentSummary) {
    body.innerHTML = `<div class="metric-detail-value">${esc(displayValue)}</div><p class="metric-detail-scope">Phạm vi: ${esc(currentStoreName || "Cửa hàng đang chọn")}</p><p>Không tải được dữ liệu chi tiết. Hãy tải lại trang thống kê.</p>`;
    document.querySelector("#metric-dialog-title").textContent = title;
    return;
  }

  const totalOrders = Number(currentSummary.total_orders) || 0;
  const totalRevenue = Number(currentSummary.total_revenue) || 0;
  const firstDate = formatDate(currentSummary.first_order_date);
  const latestDate = formatDate(currentSummary.latest_data_date);
  const latestText = currentSummary.latest_data_date
    ? `${latestDate}: ${integer(currentSummary.latest_data_orders)} đơn, ${money(currentSummary.latest_data_revenue)}`
    : "Chưa ghi nhận đơn hàng nào.";
  const breakdown = statusBreakdown();
  let rows = [];
  let formula = "";
  let trend = "";

  if (metric === "revenue") {
    rows = [
      ...breakdown,
      ["Trung bình mỗi đơn", money(totalOrders ? totalRevenue / totalOrders : 0)],
      ["Khoảng dữ liệu", currentSummary.first_order_date ? `${firstDate} – ${latestDate}` : "Chưa có dữ liệu"],
    ];
    const periodLabel = selectedPeriod === "all" ? "toàn bộ thời gian" : "tháng báo cáo";
    formula = `Cộng total_price của các đơn được tạo trong ${periodLabel} tại cửa hàng đang chọn. Cách tính chưa loại trừ đơn hủy hoặc hoàn tiền.`;
    trend = `<section class="metric-trend"><h3>Doanh thu, 7 ngày có dữ liệu gần nhất</h3>${trendMarkup("money")}</section>`;
  } else if (metric === "orders") {
    rows = [
      ...breakdown,
      ["Trung bình đơn mỗi ngày", integer(currentSummary.period_days ? totalOrders / currentSummary.period_days : 0)],
      ["Khoảng dữ liệu", currentSummary.first_order_date ? `${firstDate} – ${latestDate}` : "Chưa có dữ liệu"],
    ];
    const periodLabel = selectedPeriod === "all" ? "toàn bộ thời gian" : "tháng báo cáo";
    formula = `Đếm các đơn được tạo trong ${periodLabel} tại cửa hàng đang chọn, không lọc theo trạng thái.`;
    trend = `<section class="metric-trend"><h3>Số đơn, 7 ngày có dữ liệu gần nhất</h3>${trendMarkup("orders")}</section>`;
  } else if (metric === "today-revenue" || metric === "today-orders") {
    const isRevenue = metric === "today-revenue";
    const current = Number(isRevenue ? currentSummary.today_revenue : currentSummary.today_orders) || 0;
    const previous = Number(isRevenue ? currentSummary.yesterday_revenue : currentSummary.yesterday_orders) || 0;
    rows = [
      ["So với hôm qua", compareWithYesterday(current, previous, isRevenue ? "money" : "orders")],
      ["Dữ liệu gần nhất", latestText],
      ["Cập nhật lúc", refreshedAt || "Chưa xác định"],
    ];
    formula = isRevenue
      ? "Cộng total_price của đơn được tạo trong ngày hiện tại theo múi giờ báo cáo; mọi trạng thái đơn đều được tính."
      : "Đếm đơn được tạo trong ngày hiện tại theo múi giờ báo cáo.";
    if (current === 0) {
      rows.unshift(["Hôm nay", `Chưa có ${isRevenue ? "doanh thu" : "đơn hàng"} nào.`]);
    }
  } else {
    rows = [
      ["Đang bán", integer(currentSummary.products_active)],
      ["Ngừng bán", integer(currentSummary.products_inactive)],
      ["Đã có đơn", integer(currentSummary.products_with_orders)],
      ["Chưa có đơn nào", integer(currentSummary.products_without_orders)],
    ];
    formula = "Đếm sản phẩm theo trạng thái kinh doanh; sản phẩm chưa có đơn là sản phẩm chưa xuất hiện trong chi tiết đơn hàng.";
  }

  const rowMarkup = rows.map(([label, value]) => `<div class="metric-detail-row"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`).join("");
  body.innerHTML = `<div class="metric-detail-value">${esc(displayValue)}</div><p class="metric-detail-scope"><i class="bi bi-shop me-1"></i>Phạm vi: ${esc(currentStoreName || "Cửa hàng đang chọn")}</p><div class="metric-detail-grid">${rowMarkup}</div>${trend}<section class="metric-detail-formula"><h3>Cách tính</h3><p>${esc(formula)}</p></section>`;
  document.querySelector("#metric-dialog-title").textContent = title;
}

function shell() {
  return `<div class="row g-3 mb-4" id="summary"></div><div class="row g-4 mb-4"><div class="col-lg-6"><section class="card employee-performance-card h-100"><div class="employee-performance-header"><div><h2 class="h5 mb-1">Nhân viên tiêu biểu</h2><p class="text-muted mb-0">Nhân viên có nhiều đơn hoàn thành nhất trong tháng đã chọn.</p></div></div><div id="employee-performance" aria-live="polite"></div></section></div><div class="col-lg-6"><section class="card customer-ranking-card h-100"><div class="customer-ranking-header"><div><h2 class="h5 mb-1">Top 3 khách hàng</h2><p class="text-muted mb-0">Xếp theo tổng giá trị đơn hoàn thành trong tháng đã chọn.</p></div></div><div id="top-customers" aria-live="polite"></div></section></div></div><div class="row g-4"><div class="col-lg-8"><div class="card p-3"><h2 class="h5">Doanh thu theo ngày</h2><div class="analytics-chart" id="revenue-box"><canvas id="revenue-chart"></canvas></div></div></div><div class="col-lg-4"><div class="card p-3"><h2 class="h5">Đơn hàng theo ngày</h2><div class="analytics-chart" id="orders-box"><canvas id="orders-chart"></canvas></div></div></div><div class="col-lg-5"><div class="card p-3"><h2 class="h5">Sản phẩm bán chạy</h2><div class="analytics-chart" id="top-box"><canvas id="top-chart"></canvas></div></div></div><div class="col-lg-7"><div class="card p-3"><h2 class="h5">Chi tiết sản phẩm bán chạy</h2><div id="top-table"></div></div></div></div>`;
}

function state(id, message, kind = "empty") {
  const element = document.querySelector(`#${id}`);
  if (element) {
    element.innerHTML = `<div class="analytics-${kind}">${kind === "error" ? '<i class="bi bi-exclamation-triangle"></i> ' : ""}${message}</div>`;
  }
}

function draw(name, canvas, type, data, options = {}) {
  charts[name]?.destroy();
  const element = document.querySelector(`#${canvas}`);
  if (!element) return;
  charts[name] = new Chart(element, {
    type,
    data,
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      ...options,
    },
  });
}

function dailyRows(payload) {
  const rows = payload?.daily || payload?.data || payload || [];
  return Array.isArray(rows)
    ? [...rows].sort((a, b) => String(a.date || a.day).localeCompare(String(b.date || b.day)))
    : [];
}

function drawDaily(rows) {
  if (!rows.length) {
    state("revenue-box", "Chưa có dữ liệu doanh thu");
    state("orders-box", "Chưa có dữ liệu đơn hàng");
    return;
  }
  const labels = rows.map((row) => row.date || row.day);
  const revenue = rows.map((row) => Number(row.revenue || row.total_revenue || 0));
  const orders = rows.map((row) => Number(row.orders || row.order_count || row.total_orders || 0));
  draw("revenue", "revenue-chart", "line", {
    labels,
    datasets: [{ label: "Doanh thu", data: revenue, borderColor: "#0e8178", backgroundColor: "rgba(14,129,120,.12)", fill: true, tension: .35 }],
  }, { scales: { y: { ticks: { callback: (value) => money(value) } } } });
  draw("orders", "orders-chart", "bar", {
    labels,
    datasets: [{ label: "Đơn hàng", data: orders, backgroundColor: "#f2a63b", borderRadius: 5 }],
  });
}

function topRows(payload) {
  if (Array.isArray(payload)) return payload;
  for (const key of ["top_products", "products", "items", "data"]) {
    if (Array.isArray(payload?.[key])) return payload[key];
  }
  return [];
}

function drawTop(rows) {
  if (!rows.length) {
    state("top-box", "Chưa có dữ liệu sản phẩm");
    document.querySelector("#top-table").innerHTML = '<div class="analytics-empty">Chưa có sản phẩm bán chạy.</div>';
    return;
  }
  const labels = rows.map((item) => item.name || item.product_name || `Sản phẩm #${item.product_id}`);
  const quantities = rows.map((item) => Number(item.total_quantity || item.quantity || item.qty || 0));
  draw("top", "top-chart", "bar", {
    labels,
    datasets: [{ data: quantities, backgroundColor: "#63aaa0", borderRadius: 5 }],
  }, {
    indexAxis: "y",
    scales: {
      y: {
        ticks: {
          callback(value) {
            const label = this.getLabelForValue(value);
            return label.length > 27 ? `${label.slice(0, 26)}…` : label;
          },
        },
      },
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          title: (items) => labels[items[0]?.dataIndex] || "",
        },
      },
    },
  });
  document.querySelector("#top-table").innerHTML = `<div class="table-responsive"><table class="table table-sm"><thead><tr><th>#</th><th>Sản phẩm</th><th class="text-end">Số lượng</th><th class="text-end">Doanh thu</th></tr></thead><tbody>${rows.map((item, index) => `<tr><td>${index + 1}</td><td>${esc(labels[index])}</td><td class="text-end">${integer(quantities[index])}</td><td class="text-end">${money(item.revenue || item.total_revenue || 0)}</td></tr>`).join("")}</tbody></table></div>`;
}

function updateReloadStatus(message) {
  const status = document.querySelector("#reload-status");
  if (status) status.textContent = message;
}

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function reportPeriodFromControls() {
  const monthInput = document.querySelector("#report-month");
  const yearInput = document.querySelector("#report-year");
  if (!monthInput || !yearInput) return selectedPeriod || currentMonth();
  if (monthInput.value === "all") return "all";
  if (!yearInput.checkValidity()) {
    updateReloadStatus("Nhập năm hợp lệ, từ 1000 đến 9999.");
    return "";
  }
  return `${yearInput.value}-${monthInput.value}`;
}

function renderEmployeePerformance(data) {
  const container = document.querySelector("#employee-performance");
  if (!container) return;
  const employees = Array.isArray(data.employees) ? data.employees : [];
  if (!employees.length) {
    const periodLabel = selectedPeriod === "all" ? "toàn bộ thời gian" : "khoảng thời gian đã chọn";
    container.innerHTML = `<div class="employee-performance-empty">Chưa có đơn hoàn thành được ghi nhận cho nhân viên trong ${periodLabel}.</div>`;
  } else {
    const leadingCount = Number(employees[0].completed_orders) || 0;
    const leaders = employees.filter((employee) => Number(employee.completed_orders) === leadingCount);
    container.innerHTML = `<div class="employee-winner-list">${leaders.map((employee) => `<article class="employee-winner"><span class="employee-winner-badge"><i class="bi bi-trophy-fill" aria-hidden="true"></i> Nhân viên dẫn đầu</span><h3>${esc(employee.name || "Chưa xác định")}</h3><code>${esc(employee.employee_code || `#${employee.employee_id}`)}</code><strong class="employee-winner-count">${integer(employee.completed_orders)} đơn hoàn thành</strong><p>Cảm ơn bạn đã nỗ lực mỗi ngày — thành tích xuất sắc, hãy tiếp tục phát huy nhé!</p></article>`).join("")}</div>`;
  }
  if (Number(data.unmatched_completions) > 0) {
    container.insertAdjacentHTML("beforeend", `<p class="employee-performance-note mb-0" role="status">${integer(data.unmatched_completions)} lượt hoàn thành chưa đối chiếu được hồ sơ nhân viên.</p>`);
  }
}

function renderTopCustomers(data) {
  const ranking = document.querySelector("#top-customers");
  if (!ranking) return;
  const customers = Array.isArray(data.top_customers) ? data.top_customers : [];
  if (!customers.length) {
    const periodLabel = selectedPeriod === "all" ? "toàn bộ thời gian" : "khoảng thời gian đã chọn";
    ranking.innerHTML = `<div class="customer-ranking-empty">Chưa có đơn hoàn thành trong ${periodLabel}.</div>`;
    return;
  }
  const medals = [
    { icon: "bi-award-fill", className: "gold", label: "Hạng 1" },
    { icon: "bi-award-fill", className: "silver", label: "Hạng 2" },
    { icon: "bi-award-fill", className: "bronze", label: "Hạng 3" },
  ];
  ranking.innerHTML = `<ol class="customer-ranking-list">${customers.slice(0, 3).map((customer, index) => {
    const medal = medals[index];
    return `<li class="customer-ranking-item"><span class="customer-medal ${medal.className}" aria-label="${medal.label}"><i class="bi ${medal.icon}" aria-hidden="true"></i></span><div class="customer-ranking-identity"><strong>${esc(customer.name || `Khách hàng #${customer.customer_id}`)}</strong><small>Mã khách hàng: #${esc(customer.customer_id)}</small><small>${integer(customer.completed_orders)} đơn hoàn thành</small></div><strong class="customer-ranking-total">${money(customer.total_spent)}</strong></li>`;
  }).join("")}</ol>`;
}

async function load() {
  const version = ++loadVersion;
  const box = document.querySelector("#analytics-content");
  const reload = document.querySelector("#reload");
  if (!box) return false;
  if (reload) reload.disabled = true;
  updateReloadStatus("Đang cập nhật...");
  const period = reportPeriodFromControls();
  if (!period) {
    if (reload) reload.disabled = !storeId;
    return false;
  }
  selectedPeriod = period;
  const month = period === "all" ? undefined : period;

  if (!storeId) {
    currentSummary = null;
    currentDailyRows = [];
    currentStoreName = "";
    box.innerHTML = '<div class="card p-5 text-center"><i class="bi bi-shop fs-1 text-muted"></i><h2 class="h5 mt-3">Chưa chọn cửa hàng</h2><p class="text-muted">Vui lòng chọn một cửa hàng để xem thống kê.</p></div>';
    updateReloadStatus("Chọn cửa hàng để tải thống kê.");
    if (reload) reload.disabled = true;
    return false;
  }

  box.innerHTML = shell();
  const monthInput = document.querySelector("#report-month");
  monthInput.value = period === "all" ? "all" : month.slice(5, 7);
  const yearInput = document.querySelector("#report-year");
  yearInput.closest(".analytics-period-control").hidden = period === "all";
  if (month) yearInput.value = month.slice(0, 4);
  const periodDescription = period === "all" ? "trong toàn bộ thời gian" : "trong tháng đã chọn";
  document.querySelector(".employee-performance-header p").textContent =
    `Nhân viên có nhiều đơn hoàn thành nhất ${periodDescription}.`;
  document.querySelector(".customer-ranking-header p").textContent =
    `Xếp theo tổng giá trị đơn hoàn thành ${periodDescription}.`;
  document.querySelector("#summary").innerHTML = '<div class="col-12"><div class="text-center p-4"><span class="spinner-border text-primary" role="status"><span class="visually-hidden">Đang tải thống kê</span></span></div></div>';
  document.querySelector("#employee-performance").innerHTML = '<div class="employee-performance-empty">Đang tải thống kê nhân viên...</div>';
  document.querySelector("#top-customers").innerHTML = '<div class="customer-ranking-empty">Đang tải thống kê khách hàng...</div>';

  try {
    const results = await Promise.allSettled([
      api.getSummary(storeId, month),
      api.getTopProducts(storeId, limit, month),
      api.getEmployeePerformance(storeId, month),
      api.getTopCustomers(storeId, month),
    ]);
    if (version !== loadVersion) return false;

    const scope = stores.find((store) => String(store.id) === String(storeId))?.name || `Cửa hàng #${storeId}`;
    const summaryResult = results[0];
    const summary = summaryResult.status === "fulfilled" ? summaryResult.value : {};
    const dailyData = summaryResult.status === "fulfilled" ? dailyRows(summary.daily_revenue) : [];
    currentSummary = summaryResult.status === "fulfilled" ? summary : null;
    currentDailyRows = dailyData;
    currentStoreName = scope;
    refreshedAt = new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
    const summaryItems = [
      ["Doanh thu", summaryResult.status === "fulfilled" ? money(summary.total_revenue ?? summary.revenue ?? 0) : "Không tải được", "revenue"],
      ["Đơn hàng", summaryResult.status === "fulfilled" ? integer(summary.total_orders ?? summary.orders ?? 0) : "Không tải được", "orders"],
      ["Doanh thu hôm nay", summaryResult.status === "fulfilled" ? money(summary.today_revenue ?? 0) : "Không tải được", "today-revenue"],
      ["Đơn hôm nay", summaryResult.status === "fulfilled" ? integer(summary.today_orders ?? 0) : "Không tải được", "today-orders"],
      ["Sản phẩm", summaryResult.status === "fulfilled" ? integer(summary.total_products ?? 0) : "Không tải được", "products"],
    ];
    document.querySelector("#summary").innerHTML = summaryItems.map((item) => card(...item)).join("");
    summaryResult.status === "fulfilled"
      ? drawDaily(dailyData)
      : state("revenue-box", "Không thể tải doanh thu", "error");
    results[1].status === "fulfilled"
      ? drawTop(topRows(results[1].value).slice(0, limit))
      : state("top-box", "Không thể tải sản phẩm bán chạy", "error");
    results[2].status === "fulfilled"
      ? renderEmployeePerformance(results[2].value)
      : (document.querySelector("#employee-performance").innerHTML = '<div class="employee-performance-error" role="alert">Không thể tải xếp hạng nhân viên. Hãy thử tải lại.</div>');
    results[3].status === "fulfilled"
      ? renderTopCustomers(results[3].value)
      : (document.querySelector("#top-customers").innerHTML = '<div class="customer-ranking-error" role="alert">Không thể tải xếp hạng khách hàng. Hãy thử tải lại.</div>');

    const failed = results.some((result) => result.status === "rejected");
    updateReloadStatus(failed ? "Có mục chưa tải được. Hãy thử tải lại." : `Đã cập nhật lúc ${refreshedAt}`);
    return !failed;
  } catch (error) {
    console.error("Analytics update failed:", error);
    if (version === loadVersion) updateReloadStatus("Không thể hoàn tất cập nhật. Vui lòng thử lại.");
    return false;
  } finally {
    if (version === loadVersion && reload) reload.disabled = !storeId;
  }
}

async function init() {
  user = await getCurrentUser();
  if (!user) {
    location.replace("/login");
    return;
  }
  if (location.search.includes("preview=1")) {
    stores = [];
    storeId = null;
    layout();
    load();
    return;
  }
  try {
    stores = await getStores(1, 100);
  } catch {
    stores = [];
  }
  storeId = user.role === "staff"
    ? user.store_id
    : sessionStorage.getItem("smart_chain_store_id") || stores[0]?.id;
  layout();
  load();
}

init();
