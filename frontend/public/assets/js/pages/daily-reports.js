import { getCurrentUser } from "../core/auth.js";
import { getStores } from "../services/store.service.js";
import { getStoreOrderCreators } from "../services/auth.service.js";
import {
  approveDailyReport,
  getDailyReport,
  getDailyReports,
  getManagerKpi,
  getManagerKpiHistory,
  notifyDailyReportChanged,
  previewDailyReport,
  rateDailyReport,
  rejectDailyReport,
  submitDailyReport,
} from "../services/daily-report.service.js";
import { sidebar } from "../components/sidebar.js";
import { header } from "../components/header.js";
import { footer } from "../components/footer.js";
import { toast } from "../components/toast.js";
import { reloadWithFeedback } from "../components/reload-feedback.js";
import { money } from "../core/formatters.js";
import { getInitialStoreId, saveStoreContext } from "../utils/store-context.js";
import { bindFilterClearButtons } from "../utils/filter-clear.js";
import {
  dateTimeLabel,
  deadlineLabel,
  defaultReportDate,
  excludedOrderIds,
  localDate,
  localMonth,
  monthLabel,
  ratingStars,
  reportDateLabel,
  reportStatus,
  shiftLabel,
} from "../utils/daily-report.js";

const ALL_STORES = "all-stores";
let user;
let stores = [];
let storeId = "";
let statusFilter = "";
let monthFilter = localMonth();
let reports = [];
let missing = [];
let missingCount = null;
let managerKpi = [];
let activeTab = "list";
let kpiMonth = localMonth();
let historyMonths = 6;
let kpiRequest = 0;
const peopleByStore = new Map();
const app = document.querySelector("#app");
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[char]));

const isAdmin = () => user.role === "admin";
const storeName = (id) => stores.find((store) => String(store.id) === String(id))?.name || `Cửa hàng #${id}`;

async function peopleOf(reportStoreId) {
  const key = String(reportStoreId);
  if (!peopleByStore.has(key)) {
    peopleByStore.set(key, getStoreOrderCreators(reportStoreId)
      .then((rows) => new Map(rows.map((person) => [String(person.id), person])))
      .catch(() => new Map()));
  }
  return peopleByStore.get(key);
}

function personLabel(people, personId, withRole = true) {
  if (personId === null || personId === undefined) return "Chưa xác định";
  const person = people.get(String(personId));
  if (!person) return `Người dùng #${personId}`;
  const name = person.full_name?.trim() || person.username;
  const role = { admin: "Admin", manager: "Quản lý", staff: "Nhân viên" }[person.role];
  return withRole && role ? `${name} · ${role}` : name;
}

function statusBadge(status) {
  const info = reportStatus(status);
  return `<span class="report-status ${info.className}">${escapeHtml(info.label)}</span>`;
}

function lateTag(report) {
  return report.late
    ? `<span class="report-tag report-tag-late" title="Gửi lần đầu lúc ${escapeHtml(dateTimeLabel(report.first_submitted_at))}, sau hạn ${escapeHtml(deadlineLabel(report.deadline))}">Gửi muộn</span>`
    : "";
}

function summaryCards(data) {
  const cards = [
    ["bag-check", "Đơn hoàn thành", Number(data.order_count || 0).toLocaleString("vi-VN")],
    ["cash-stack", "Doanh thu ca", money(data.total_revenue)],
    ["shield-exclamation", "Đơn ngoại lệ (cần duyệt)", Number(data.exception_count || 0).toLocaleString("vi-VN")],
    ["x-octagon", "Đơn hủy trong ca", Number(data.cancelled_count || 0).toLocaleString("vi-VN")],
    ["hourglass-split", "Đơn chưa hoàn thành", Number(data.open_count || 0).toLocaleString("vi-VN")],
  ];
  return `<div class="report-summary">${cards.map(([icon, label, value]) => `<div class="report-summary-card"><i class="bi bi-${icon}" aria-hidden="true"></i><span>${label}</span><strong>${value}</strong></div>`).join("")}</div>`;
}

function employeeTable(employees, people) {
  if (!employees.length) return "";
  return `<h3 class="report-section-title">Theo nhân viên được tính KPI</h3><div class="table-responsive"><table class="table report-table align-middle mb-0"><thead><tr><th>Nhân viên</th><th class="text-end">Số đơn</th><th class="text-end">Doanh thu</th><th class="text-end">Đơn tính KPI</th></tr></thead><tbody>${employees.map((employee) => `<tr><td>${escapeHtml(personLabel(people, employee.employee_id))}</td><td class="text-end">${employee.order_count}</td><td class="text-end">${money(employee.revenue)}</td><td class="text-end">${employee.kpi_orders}</td></tr>`).join("")}</tbody></table></div>`;
}

function ordersTable(items, people, { selectable = false } = {}) {
  if (!items.length) return '<div class="report-empty-inline">Không có đơn hoàn thành trong ca này.</div>';
  const kpiItems = items.filter((item) => !item.legacy_rule);
  const allChecked = kpiItems.every((item) => item.included);
  const typeTag = (item) => {
    if (item.legacy_rule) return '<span class="report-tag report-tag-legacy" title="Đơn tạo trước khi áp dụng quy trình chốt ca: KPI đã tính theo quy tắc cũ, phiếu chỉ ghi nhận doanh thu.">Tính theo quy tắc cũ</span>';
    return item.requires_approval ? '<span class="report-tag report-tag-exception">Ngoại lệ</span>' : '<span class="report-tag">Đơn thường</span>';
  };
  const employeeCell = (item) => {
    const credited = escapeHtml(personLabel(people, item.credited_to));
    const completedNote = item.completed_by !== null && item.completed_by !== undefined && String(item.completed_by) !== String(item.credited_to)
      ? `<div class="report-cell-sub">Hoàn thành: ${escapeHtml(personLabel(people, item.completed_by, false))}</div>`
      : "";
    return `${credited}${completedNote}`;
  };
  const checkCell = (item) => {
    const locked = item.legacy_rule;
    const disabled = !selectable || locked;
    const label = locked ? `Đơn #${item.order_id} tính KPI theo quy tắc cũ` : `Tính KPI cho đơn #${item.order_id}`;
    return `<input class="form-check-input report-order-check" type="checkbox" value="${item.order_id}" ${item.included ? "checked" : ""} ${disabled ? "disabled" : ""} ${locked ? 'data-legacy="1"' : ""} aria-label="${label}" ${locked ? 'title="Tính theo quy tắc cũ, không bỏ tick được"' : ""}>`;
  };
  return `<div class="report-orders-head"><h3 class="report-section-title mb-0">Danh sách đơn hàng trong ca</h3><span class="report-kpi-counter" id="report-kpi-counter"></span></div><div class="table-responsive report-orders-scroll"><table class="table report-table align-middle mb-0"><thead><tr><th class="report-check-col">${selectable && kpiItems.length ? `<input class="form-check-input" type="checkbox" id="report-check-all" ${allChecked ? "checked" : ""} aria-label="Tính KPI cho tất cả đơn">` : '<span class="visually-hidden">Tính KPI</span><i class="bi bi-check2-square" aria-hidden="true" title="Tính KPI"></i>'}</th><th>Mã đơn</th><th>Nhân viên tính KPI</th><th>Hoàn thành lúc</th><th class="text-end">Tổng tiền</th><th>Loại đơn</th></tr></thead><tbody>${items.map((item) => `<tr class="${item.legacy_rule ? "report-row-legacy" : item.included ? "" : "report-row-excluded"}"><td class="report-check-col">${checkCell(item)}</td><td><strong>#${item.order_id}</strong></td><td>${employeeCell(item)}</td><td>${escapeHtml(dateTimeLabel(item.completed_at))}</td><td class="text-end">${money(item.total_price)}</td><td>${typeTag(item)}</td></tr>`).join("")}</tbody></table></div>`;
}

function bindOrderChecks(container, items) {
  const counter = container.querySelector("#report-kpi-counter");
  // Ô của đơn theo quy tắc cũ luôn khóa, không tham gia đếm/bỏ tick.
  const checks = [...container.querySelectorAll(".report-order-check:not([data-legacy])")];
  const checkAll = container.querySelector("#report-check-all");
  const legacyCount = items.filter((item) => item.legacy_rule).length;
  const update = () => {
    const checkedCount = checks.filter((check) => check.checked).length;
    if (counter) {
      counter.textContent = `Tính KPI: ${checkedCount}/${checks.length} đơn${legacyCount ? ` · ${legacyCount} đơn theo quy tắc cũ` : ""}`;
    }
    checks.forEach((check) => check.closest("tr").classList.toggle("report-row-excluded", !check.checked));
    if (checkAll) {
      checkAll.checked = checks.length > 0 && checkedCount === checks.length;
      checkAll.indeterminate = checkedCount > 0 && checkedCount < checks.length;
    }
  };
  checks.forEach((check) => check.addEventListener("change", update));
  checkAll?.addEventListener("change", () => {
    checks.forEach((check) => { if (!check.disabled) check.checked = checkAll.checked; });
    update();
  });
  update();
  return () => excludedOrderIds(items, checks.filter((check) => check.checked).map((check) => check.value));
}

function layout() {
  const headerStoreId = isAdmin() && (storeId === ALL_STORES || !storeId) ? getInitialStoreId(user, stores) : storeId;
  const description = isAdmin()
    ? "Duyệt phiếu tổng hợp đơn hàng và doanh thu ngày do quản lý chi nhánh gửi lúc chốt ca 17:00."
    : "Lập phiếu tổng hợp đơn hàng và doanh thu ngày lúc chốt ca 17:00, gửi Admin duyệt để tính KPI.";
  app.innerHTML = `<div class="app-shell">${sidebar(user)}<main class="main d-flex flex-column">${header(user, stores, headerStoreId)}<section class="content flex-grow-1"><div class="report-hero mb-4"><div class="text-primary small fw-semibold">BÁO CÁO CHỐT CA</div><h1 class="h3 mb-1">Báo cáo chốt ca</h1><p class="text-muted mb-2">${description}</p><div class="report-hero-summary"><div class="report-hero-badges"><span class="badge text-bg-light border"><i class="bi bi-clipboard-check me-1"></i><span id="report-count">0 phiếu</span></span><span class="badge report-kpi-chip" id="report-kpi-chip" hidden></span><button type="button" class="badge report-missing-chip" id="report-missing-chip" hidden></button></div><div class="report-page-actions"><div class="report-reload-action"><button class="btn btn-sm btn-outline-primary reload-button" id="report-reload"><i class="bi bi-arrow-clockwise"></i><span>Tải lại</span></button><span id="report-reload-status" class="reload-status" role="status" aria-live="polite"></span></div>${user.role === "manager" ? '<button class="btn btn-primary" id="report-create"><i class="bi bi-plus-lg"></i> Lập báo cáo ngày</button>' : ""}</div></div></div><div class="report-rule" role="note"><i class="bi bi-info-circle" aria-hidden="true"></i><span>Ca chốt lúc <strong>17:00</strong>: phiếu ngày D gồm các đơn hoàn thành từ 17:00 ngày D-1 đến trước 17:00 ngày D. Doanh thu được tính ngay khi đơn hoàn thành; <strong>Top nhân viên xuất sắc</strong> chỉ cộng các đơn nằm trong phiếu đã được Admin duyệt và còn được tick. Hạn gửi phiếu là <strong>12:00 hôm sau</strong>; phiếu gửi sau hạn bị gắn nhãn <strong>Gửi muộn</strong> và ngày đó không tính KPI quản lý.</span></div><div class="report-tabs" role="tablist" aria-label="Báo cáo chốt ca"><button type="button" class="report-tab" role="tab" id="report-tab-list" data-tab="list" aria-controls="report-panel-list"><i class="bi bi-clipboard-check" aria-hidden="true"></i>Phiếu báo cáo</button><button type="button" class="report-tab" role="tab" id="report-tab-kpi" data-tab="kpi" aria-controls="report-panel-kpi"><i class="bi bi-award" aria-hidden="true"></i>KPI quản lý</button></div><div class="card" id="report-panel-list" role="tabpanel" aria-labelledby="report-tab-list"><div class="report-toolbar"><div class="report-filter"><select id="report-status-filter" class="form-select" aria-label="Trạng thái báo cáo"><option value="" selected hidden>Trạng thái báo cáo</option><option value="submitted">Chờ Admin duyệt</option><option value="approved">Đã duyệt</option><option value="rejected">Bị từ chối</option><option value="missing">Chưa gửi</option></select><button type="button" class="report-filter-clear" data-clear-filter="report-status-filter" aria-label="Xóa lọc trạng thái" hidden>×</button></div><div class="report-month-filter"><label for="report-month-filter">Tháng</label><div class="report-filter"><input id="report-month-filter" type="month" class="form-control" value="${escapeHtml(monthFilter)}" max="${localMonth()}" aria-label="Tháng báo cáo"><button type="button" class="report-filter-clear" data-clear-filter="report-month-filter" aria-label="Xem mọi tháng" hidden>×</button></div></div></div><div id="report-list"></div></div><div class="card" id="report-panel-kpi" role="tabpanel" aria-labelledby="report-tab-kpi" hidden><div class="report-toolbar"><div class="report-month-filter"><label for="kpi-month">Tháng</label><input id="kpi-month" type="month" class="form-control" value="${escapeHtml(kpiMonth)}" max="${localMonth()}" aria-label="Tháng xem KPI quản lý"></div><div class="report-month-filter"><label for="kpi-history-range">Lịch sử</label><select id="kpi-history-range" class="form-select" aria-label="Số tháng lịch sử KPI"><option value="3">3 tháng</option><option value="6">6 tháng</option><option value="12">12 tháng</option></select></div></div><div id="report-kpi"></div></div></section>${footer()}</main></div>`;

  if (isAdmin()) {
    const headerSelect = document.querySelector("#store-select");
    if (headerSelect) {
      const option = document.createElement("option");
      option.value = ALL_STORES;
      option.textContent = "Tất cả cửa hàng";
      headerSelect.add(option, 0);
      headerSelect.value = storeId === ALL_STORES || !storeId ? ALL_STORES : storeId;
      headerSelect.addEventListener("change", (event) => {
        storeId = event.target.value;
        if (storeId !== ALL_STORES) saveStoreContext(storeId);
        load();
        if (activeTab === "kpi") loadKpi();
      });
    }
  }
  document.querySelector("#menu-toggle")?.addEventListener("click", () => {
    document.querySelector("#sidebar").classList.toggle("open");
    document.querySelector("#backdrop").classList.toggle("show");
  });
  const statusSelect = document.querySelector("#report-status-filter");
  statusSelect.value = statusFilter;
  statusSelect.addEventListener("change", (event) => {
    statusFilter = event.target.value;
    load();
  });
  const monthInput = document.querySelector("#report-month-filter");
  monthInput.addEventListener("change", (event) => {
    monthFilter = event.target.value;
    load();
  });
  document.querySelector("#report-reload").onclick = (event) => reloadWithFeedback(event.currentTarget, reloadActive, "report-reload-status");
  document.querySelectorAll(".report-tab").forEach((tab) => tab.addEventListener("click", () => switchTab(tab.dataset.tab)));
  document.querySelector("#report-missing-chip").addEventListener("click", () => {
    switchTab("list");
    statusSelect.value = "missing";
    statusSelect.dispatchEvent(new Event("change", { bubbles: true }));
  });
  const kpiMonthInput = document.querySelector("#kpi-month");
  kpiMonthInput.addEventListener("change", () => {
    if (!kpiMonthInput.value) kpiMonthInput.value = localMonth();
    kpiMonth = kpiMonthInput.value;
    loadKpi();
  });
  const rangeSelect = document.querySelector("#kpi-history-range");
  rangeSelect.value = String(historyMonths);
  rangeSelect.addEventListener("change", () => {
    historyMonths = Number(rangeSelect.value) || 6;
    loadKpi();
  });
  paintTabs();
  document.querySelector("#report-create")?.addEventListener("click", () => openCreateModal(defaultReportDate()));
  bindFilterClearButtons();
}

async function renderKpiChip() {
  const chip = document.querySelector("#report-kpi-chip");
  const missingChip = document.querySelector("#report-missing-chip");
  const period = monthFilter ? `tháng ${monthLabel(monthFilter)}` : "mọi tháng";
  if (missingChip) {
    const showMissing = statusFilter !== "missing" && Number(missingCount) > 0;
    missingChip.hidden = !showMissing;
    if (showMissing) {
      missingChip.innerHTML = `<i class="bi bi-exclamation-triangle me-1" aria-hidden="true"></i>${missingCount} ngày chưa gửi phiếu (${period})`;
      missingChip.title = "Xem các ngày chưa gửi phiếu";
    }
  }
  if (!chip) return;
  if (statusFilter === "missing") {
    chip.hidden = true;
    return;
  }
  if (isAdmin() && (storeId === ALL_STORES || !storeId)) {
    const approved = reports.filter((report) => report.kpi_counted).length;
    chip.innerHTML = `<i class="bi bi-award me-1"></i>${approved} phiếu đã duyệt (${period})`;
    chip.hidden = false;
    return;
  }
  const reportStoreId = isAdmin() ? storeId : user.store_id;
  const people = await peopleOf(reportStoreId);
  const parts = managerKpi.map((entry) => `${escapeHtml(personLabel(people, entry.manager_id, false))}: ${entry.kpi_days} ngày${entry.late_days ? ` (${entry.late_days} phiếu muộn)` : ""}`);
  chip.innerHTML = `<i class="bi bi-award me-1"></i>KPI quản lý (${period}): ${parts.length ? parts.join(" · ") : "chưa có ngày được tính"}`;
  chip.hidden = false;
}

function shiftOfDate(reportDate) {
  const date = new Date(`${reportDate}T00:00:00`);
  date.setDate(date.getDate() - 1);
  return shiftLabel(`${localDate(date)} 17:00:00`, `${reportDate} 17:00:00`);
}

function renderMissing(list) {
  const showStore = isAdmin() && (storeId === ALL_STORES || !storeId);
  if (!missing.length) {
    list.innerHTML = `<div class="report-empty"><i class="bi bi-check2-all"></i><h2 class="h5 mt-3">Không có ngày nào chưa gửi phiếu</h2><p class="text-muted mb-0">Mọi ngày đã chốt ca trong phạm vi đang xem đều đã có phiếu.</p></div>`;
    return;
  }
  const truncated = Number(missingCount) > missing.length ? `<span> Hiển thị ${missing.length}/${missingCount} ngày gần nhất.</span>` : "";
  list.innerHTML = `<div class="report-missing-note" role="note"><i class="bi bi-exclamation-triangle" aria-hidden="true"></i><span>Các ngày đã chốt ca 17:00 nhưng cửa hàng chưa gửi phiếu. Hạn gửi là 12:00 hôm sau; gửi sau hạn vẫn được nhận nhưng phiếu bị gắn nhãn <strong>Gửi muộn</strong> và không tính KPI quản lý.${truncated}</span></div><div class="table-responsive"><table class="table report-table report-list-table align-middle mb-0"><caption class="visually-hidden">Danh sách ngày chưa gửi báo cáo chốt ca</caption><thead><tr>${showStore ? "<th>Cửa hàng</th>" : ""}<th>Ngày báo cáo</th><th>Ca</th><th>Hạn gửi</th><th>Tình trạng</th>${user.role === "manager" ? '<th class="text-end">Thao tác</th>' : ""}</tr></thead><tbody>${missing.map((entry) => `<tr>${showStore ? `<td>${escapeHtml(entry.store_name || storeName(entry.store_id))}</td>` : ""}<td><strong>${reportDateLabel(entry.report_date)}</strong></td><td class="text-nowrap">${escapeHtml(shiftOfDate(entry.report_date))}</td><td class="text-nowrap">${escapeHtml(deadlineLabel(entry.deadline))}</td><td>${entry.overdue ? '<span class="report-status report-status-missing">Quá hạn, chưa gửi</span>' : '<span class="report-status report-status-submitted">Còn hạn gửi</span>'}</td>${user.role === "manager" ? `<td class="text-end"><button class="btn btn-sm btn-primary report-create-missing" data-date="${entry.report_date}"><i class="bi bi-clipboard-plus"></i> Lập báo cáo</button></td>` : ""}</tr>`).join("")}</tbody></table></div>`;
  list.querySelectorAll(".report-create-missing").forEach((button) => {
    button.onclick = () => openCreateModal(button.dataset.date);
  });
}

function render() {
  const count = document.querySelector("#report-count");
  if (count) {
    count.textContent = statusFilter === "missing"
      ? `${Number(missingCount ?? missing.length)} ngày chưa gửi`
      : `${reports.length} phiếu`;
  }
  const list = document.querySelector("#report-list");
  if (!list) return;
  if (statusFilter === "missing") {
    renderMissing(list);
    return;
  }
  if (!reports.length) {
    const filtered = statusFilter || monthFilter;
    list.innerHTML = `<div class="report-empty"><i class="bi bi-clipboard-data"></i><h2 class="h5 mt-3">${filtered ? "Không có báo cáo phù hợp" : "Chưa có báo cáo chốt ca"}</h2><p class="text-muted mb-0">${user.role === "manager" ? "Sau 17:00 mỗi ngày, bấm “Lập báo cáo ngày” để gửi Admin duyệt." : "Báo cáo do quản lý chi nhánh gửi sẽ hiển thị tại đây."}</p></div>`;
    return;
  }
  const showStore = isAdmin() && (storeId === ALL_STORES || !storeId);
  const kpiCell = (report) => {
    const tag = report.kpi_counted ? '<span class="report-tag report-tag-kpi">Đã tính</span>' : '<span class="report-tag">Chưa tính</span>';
    return report.kpi_counted && report.late ? `${tag}<small class="report-kpi-note">Không tính KPI quản lý</small>` : tag;
  };
  list.innerHTML = `<div class="table-responsive"><table class="table report-table report-list-table align-middle mb-0"><caption class="visually-hidden">Danh sách báo cáo chốt ca</caption><thead><tr>${showStore ? "<th>Cửa hàng</th>" : ""}<th>Ngày báo cáo</th><th>Ca</th><th class="text-end">Đơn hoàn thành</th><th class="text-end">Doanh thu ca</th><th class="text-end">Ngoại lệ</th><th>Trạng thái</th><th>Đánh giá</th><th>KPI</th><th class="text-end">Thao tác</th></tr></thead><tbody>${reports.map((report) => `<tr>${showStore ? `<td>${escapeHtml(storeName(report.store_id))}</td>` : ""}<td><strong>${reportDateLabel(report.report_date)}</strong><small class="d-block text-muted">Gửi ${escapeHtml(dateTimeLabel(report.submitted_at))}</small></td><td class="text-nowrap">${escapeHtml(shiftLabel(report.period_start, report.period_end))}</td><td class="text-end">${report.order_count}</td><td class="text-end">${money(report.total_revenue)}</td><td class="text-end">${report.exception_count}</td><td><div class="report-status-stack">${statusBadge(report.status)}${lateTag(report)}</div></td><td>${report.rating ? `<span class="report-stars" title="${report.rating}/5 sao">${ratingStars(report.rating)}</span>` : '<span class="text-muted small">—</span>'}</td><td>${kpiCell(report)}</td><td class="text-end text-nowrap"><button class="btn btn-sm btn-outline-primary report-view" data-id="${report.id}"><i class="bi bi-eye"></i> Xem</button>${user.role === "manager" && report.status === "rejected" ? `<button class="btn btn-sm btn-primary ms-1 report-resubmit" data-date="${report.report_date}">Gửi lại</button>` : ""}</td></tr>`).join("")}</tbody></table></div>`;
  list.querySelectorAll(".report-view").forEach((button) => {
    button.onclick = () => openDetail(button.dataset.id);
  });
  list.querySelectorAll(".report-resubmit").forEach((button) => {
    button.onclick = () => openCreateModal(button.dataset.date);
  });
}

async function load() {
  const list = document.querySelector("#report-list");
  if (list) list.innerHTML = '<div class="report-empty"><span class="spinner-border spinner-border-sm text-primary" aria-hidden="true"></span><p class="text-muted mt-2 mb-0">Đang tải báo cáo...</p></div>';
  try {
    const result = await getDailyReports({
      storeId: isAdmin() ? (storeId === ALL_STORES ? "" : storeId) : user.store_id,
      status: statusFilter,
      month: monthFilter,
    });
    reports = result.reports || [];
    missing = result.missing || [];
    missingCount = result.missing_count ?? null;
    managerKpi = result.manager_kpi || [];
    render();
    renderKpiChip();
    return true;
  } catch (error) {
    reports = [];
    missing = [];
    if (list) {
      list.innerHTML = `<div class="report-empty"><i class="bi bi-exclamation-circle"></i><h2 class="h5 mt-3">Không thể tải báo cáo chốt ca</h2><p class="text-muted">${escapeHtml(error.response?.data?.error || "Vui lòng kiểm tra API Gateway và các service.")}</p><button class="btn btn-primary" id="report-retry">Thử lại</button></div>`;
      document.querySelector("#report-retry").onclick = () => load();
    }
    return false;
  }
}

// ---------- Tab: Phiếu báo cáo / KPI quản lý ----------
function paintTabs() {
  document.querySelectorAll(".report-tab").forEach((tab) => {
    const active = tab.dataset.tab === activeTab;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  const listPanel = document.querySelector("#report-panel-list");
  const kpiPanel = document.querySelector("#report-panel-kpi");
  if (listPanel) listPanel.hidden = activeTab !== "list";
  if (kpiPanel) kpiPanel.hidden = activeTab !== "kpi";
}

function switchTab(tab) {
  if (tab === activeTab) return;
  activeTab = tab;
  paintTabs();
  if (tab === "kpi") loadKpi();
}

function reloadActive() {
  return activeTab === "kpi" ? loadKpi() : load();
}

const RATE_TH = '<th class="text-end" title="= Ngày tính KPI ÷ Ngày phải nộp × 100%">Tỉ lệ nộp đúng hạn &amp; được duyệt</th>';
const numberText = (value) => Number(value || 0).toLocaleString("vi-VN");
const rateText = (value) => (value === null || value === undefined ? "—" : `${String(value).replace(".", ",")}%`);
const ratingText = (value) => (value ? `${String(value).replace(".", ",")}/5` : "—");

async function peopleFor(storeIds) {
  const maps = await Promise.all([...new Set(storeIds.map(String))].map((id) => peopleOf(id)));
  const merged = new Map();
  maps.forEach((people) => people.forEach((person, key) => merged.set(key, person)));
  return merged;
}

async function loadKpi() {
  const box = document.querySelector("#report-kpi");
  if (!box) return false;
  const thisRequest = ++kpiRequest;
  box.innerHTML = '<div class="report-empty"><span class="spinner-border spinner-border-sm text-primary" aria-hidden="true"></span><p class="text-muted mt-2 mb-0">Đang tổng hợp KPI quản lý...</p></div>';
  const scope = isAdmin() ? (storeId === ALL_STORES ? "" : storeId) : user.store_id;
  try {
    const [current, history] = await Promise.all([
      getManagerKpi({ storeId: scope, month: kpiMonth }),
      getManagerKpiHistory({ storeId: scope, months: historyMonths, toMonth: kpiMonth }),
    ]);
    if (thisRequest !== kpiRequest) return true;
    const storeIds = [
      ...current.stores.map((store) => store.store_id),
      ...history.months.flatMap((month) => month.managers.flatMap((manager) => manager.store_ids)),
    ];
    const people = await peopleFor(storeIds);
    if (thisRequest !== kpiRequest) return true;
    renderKpi(box, current, history, people);
    return true;
  } catch (error) {
    if (thisRequest !== kpiRequest) return true;
    box.innerHTML = `<div class="report-empty"><i class="bi bi-exclamation-circle"></i><h2 class="h5 mt-3">Không thể tải KPI quản lý</h2><p class="text-muted">${escapeHtml(error.response?.data?.error || "Vui lòng kiểm tra API Gateway và các service.")}</p><button class="btn btn-primary" id="kpi-retry">Thử lại</button></div>`;
    box.querySelector("#kpi-retry").onclick = () => loadKpi();
    return false;
  }
}

function renderKpi(box, current, history, people) {
  const totals = current.totals;
  const allStores = isAdmin() && (storeId === ALL_STORES || !storeId);
  const name = (managerId) => escapeHtml(personLabel(people, managerId, false));
  const cards = [
    ["calendar-check", "Ngày phải nộp phiếu", numberText(totals.required_days), "Ngày đã chốt ca 17:00"],
    ["send-check", "Phiếu đã gửi", numberText(totals.submitted_days), `${numberText(totals.on_time_days)} đúng hạn · ${numberText(totals.late_days)} gửi muộn`],
    ["exclamation-triangle", "Ngày chưa gửi", numberText(totals.missing_days), `${numberText(totals.overdue_missing_days)} ngày đã quá hạn`],
    ["check2-circle", "Phiếu đã duyệt", numberText(totals.approved_days), `${numberText(totals.pending_days)} chờ duyệt · ${numberText(totals.rejected_days)} bị từ chối`],
    ["award", "Ngày tính KPI quản lý", numberText(totals.kpi_days), `Đạt ${rateText(totals.kpi_rate)} số ngày phải nộp`],
    ["star", "Đánh giá trung bình", ratingText(totals.average_rating), `${numberText(totals.rated_days)} phiếu được đánh giá`],
  ];
  const cardsHtml = `<div class="report-summary report-kpi-summary">${cards.map(([icon, label, value, sub]) => `<div class="report-summary-card"><i class="bi bi-${icon}" aria-hidden="true"></i><span>${label}</span><strong>${value}</strong><small>${escapeHtml(sub)}</small></div>`).join("")}</div>`;

  const managerRows = current.stores
    .flatMap((store) => store.managers.map((manager) => ({ ...manager, store })))
    .sort((a, b) => b.kpi_days - a.kpi_days || b.on_time_days - a.on_time_days || a.manager_id - b.manager_id);
  const managerTable = managerRows.length
    ? `<div class="table-responsive"><table class="table report-table align-middle mb-0"><caption class="visually-hidden">KPI quản lý tháng ${monthLabel(current.month)}</caption><thead><tr><th>Quản lý</th>${allStores ? "<th>Cửa hàng</th>" : ""}<th class="text-end">Phiếu đã gửi</th><th class="text-end">Đúng hạn</th><th class="text-end">Gửi muộn</th><th class="text-end">Đã duyệt</th><th class="text-end">Ngày tính KPI</th>${RATE_TH}<th class="text-end">Đánh giá TB</th></tr></thead><tbody>${managerRows.map((row) => `<tr><td><strong>${name(row.manager_id)}</strong></td>${allStores ? `<td>${escapeHtml(row.store.store_name || storeName(row.store.store_id))}</td>` : ""}<td class="text-end">${row.submitted_days}</td><td class="text-end">${row.on_time_days}</td><td class="text-end ${row.late_days ? "report-cell-warn" : ""}">${row.late_days}</td><td class="text-end">${row.approved_days}</td><td class="text-end"><span class="report-kpi-value">${row.kpi_days}</span></td><td class="text-end" title="${row.kpi_days}/${row.required_days} ngày phải nộp">${rateText(row.kpi_rate)}</td><td class="text-end">${ratingText(row.average_rating)}</td></tr>`).join("")}</tbody></table></div>`
    : '<div class="report-empty-inline">Chưa có phiếu nào được gửi trong tháng này.</div>';

  const storeTable = allStores && current.stores.length > 1
    ? `<h3 class="report-section-title">Theo cửa hàng</h3><div class="table-responsive"><table class="table report-table align-middle mb-0"><caption class="visually-hidden">Tình hình nộp phiếu theo cửa hàng</caption><thead><tr><th>Cửa hàng</th><th class="text-end">Ngày phải nộp</th><th class="text-end">Đã gửi</th><th class="text-end">Gửi muộn</th><th class="text-end">Chưa gửi</th><th class="text-end">Đã duyệt</th><th class="text-end">Ngày tính KPI</th><th class="text-end" title="= Ngày tính KPI ÷ Ngày phải nộp × 100%">Tỉ lệ nộp đúng hạn &amp; được duyệt</th></tr></thead><tbody>${current.stores.map((store) => `<tr><td><strong>${escapeHtml(store.store_name || storeName(store.store_id))}</strong></td><td class="text-end">${store.required_days}</td><td class="text-end">${store.submitted_days}</td><td class="text-end ${store.late_days ? "report-cell-warn" : ""}">${store.late_days}</td><td class="text-end ${store.missing_days ? "report-cell-danger" : ""}">${store.missing_days}</td><td class="text-end">${store.approved_days}</td><td class="text-end"><span class="report-kpi-value">${store.kpi_days}</span></td><td class="text-end">${rateText(store.kpi_rate)}</td></tr>`).join("")}</tbody></table></div>`
    : "";

  const historyRows = history.months;
  const historyTable = historyRows.length
    ? `<div class="table-responsive"><table class="table report-table align-middle mb-0"><caption class="visually-hidden">Lịch sử KPI quản lý theo tháng</caption><thead><tr><th>Tháng</th><th class="text-end">Ngày phải nộp</th><th class="text-end">Đã gửi</th><th class="text-end">Gửi muộn</th><th class="text-end">Chưa gửi</th><th class="text-end">Đã duyệt</th><th class="text-end">Ngày tính KPI</th><th class="text-end" title="= Ngày tính KPI ÷ Ngày phải nộp × 100%">Tỉ lệ nộp đúng hạn &amp; được duyệt</th><th class="text-end">Đánh giá TB</th><th>KPI từng quản lý</th></tr></thead><tbody>${historyRows.map((row) => `<tr class="${row.month === current.month ? "report-row-current" : ""}"><td><strong>${monthLabel(row.month)}</strong></td><td class="text-end">${row.required_days}</td><td class="text-end">${row.submitted_days}</td><td class="text-end ${row.late_days ? "report-cell-warn" : ""}">${row.late_days}</td><td class="text-end ${row.missing_days ? "report-cell-danger" : ""}">${row.missing_days}</td><td class="text-end">${row.approved_days}</td><td class="text-end"><span class="report-kpi-value">${row.kpi_days}</span></td><td class="text-end">${rateText(row.kpi_rate)}</td><td class="text-end">${ratingText(row.average_rating)}</td><td class="report-history-managers">${row.managers.length ? row.managers.map((manager) => `<span>${name(manager.manager_id)}: <b>${manager.kpi_days}/${manager.required_days}</b> ngày (${rateText(manager.kpi_rate)})${manager.late_days ? ` · ${manager.late_days} muộn` : ""}</span>`).join("") : '<span class="text-muted">—</span>'}</td></tr>`).join("")}</tbody></table></div>`
    : '<div class="report-empty-inline">Chưa có dữ liệu KPI trong khoảng thời gian này.</div>';

  box.innerHTML = `<div class="report-kpi-body"><div class="report-kpi-rule" role="note"><i class="bi bi-info-circle" aria-hidden="true"></i><span><strong>Ngày tính KPI quản lý</strong> = ngày có phiếu được Admin duyệt và gửi lần đầu trước <strong>${escapeHtml(current.rule?.deadline_time || "12:00")} hôm sau</strong>. Phiếu gửi muộn vẫn được duyệt và vẫn tính KPI nhân viên.</span></div><h3 class="report-section-title">Tháng ${monthLabel(current.month)}</h3>${cardsHtml}<h3 class="report-section-title">KPI theo quản lý</h3>${managerTable}${storeTable}<h3 class="report-section-title">Lịch sử KPI theo tháng <small class="text-muted fw-normal">(${historyMonths} tháng đến ${monthLabel(kpiMonth)})</small></h3>${historyTable}</div>`;
}

function openModal(id, title, size = "modal-xl") {
  document.getElementById(id)?.remove();
  document.body.insertAdjacentHTML("beforeend", `<div class="modal fade report-modal" id="${id}" tabindex="-1" aria-labelledby="${id}-title"><div class="modal-dialog ${size} modal-dialog-scrollable"><div class="modal-content"><div class="modal-header"><h2 class="modal-title fs-5" id="${id}-title">${title}</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Đóng"></button></div><div class="modal-body"></div><div class="modal-footer"></div></div></div></div>`);
  const element = document.getElementById(id);
  const modal = new bootstrap.Modal(element);
  element.addEventListener("hidden.bs.modal", () => element.remove());
  modal.show();
  return { element, modal };
}

// ---------- Quản lý: lập và gửi phiếu ----------
function openCreateModal(initialDate) {
  const { element, modal } = openModal("report-create-modal", '<i class="bi bi-clipboard-plus me-2 text-primary" aria-hidden="true"></i>Lập báo cáo chốt ca');
  const body = element.querySelector(".modal-body");
  const footerBox = element.querySelector(".modal-footer");
  body.innerHTML = `<div class="report-create-date"><div><label class="form-label" for="report-date">Ngày báo cáo</label><input id="report-date" type="date" class="form-control" value="${escapeHtml(initialDate)}" max="${localDate()}"></div><div class="report-create-shift" id="report-create-shift"></div></div><div id="report-preview"></div>`;
  footerBox.innerHTML = '<button type="button" class="btn btn-light" data-bs-dismiss="modal">Hủy</button><button type="button" class="btn btn-primary" id="report-submit" disabled><i class="bi bi-send me-1"></i>Gửi Admin duyệt</button>';
  const dateInput = body.querySelector("#report-date");
  const submit = footerBox.querySelector("#report-submit");
  let current = null;
  let requestId = 0;

  const loadPreview = async () => {
    const thisRequest = ++requestId;
    const box = body.querySelector("#report-preview");
    submit.disabled = true;
    box.innerHTML = '<div class="report-empty-inline"><span class="spinner-border spinner-border-sm text-primary" aria-hidden="true"></span> Đang tổng hợp đơn hàng của ca...</div>';
    try {
      const preview = await previewDailyReport(dateInput.value);
      if (thisRequest !== requestId) return;
      current = preview;
      const people = await peopleOf(preview.store_id);
      body.querySelector("#report-create-shift").innerHTML = `<span class="text-muted small">Ca</span><strong>${escapeHtml(shiftLabel(preview.period_start, preview.period_end))}</strong>`;
      const notices = [];
      if (preview.existing?.status === "rejected") {
        notices.push(`<div class="alert alert-danger py-2"><strong>Admin đã từ chối phiếu này.</strong> Lý do: ${escapeHtml(preview.existing.reject_reason || "—")}. Kiểm tra lại và gửi lại phiếu.</div>`);
      }
      if (preview.block_reason) notices.push(`<div class="alert alert-warning py-2"><i class="bi bi-exclamation-triangle me-1"></i>${escapeHtml(preview.block_reason)}</div>`);
      if (preview.can_submit && preview.deadline) {
        notices.push(preview.late
          ? `<div class="alert alert-warning py-2"><i class="bi bi-clock-history me-1"></i><strong>${preview.existing ? "Phiếu này đã gửi lần đầu sau hạn" : "Đã quá hạn gửi phiếu"} (${escapeHtml(deadlineLabel(preview.deadline))}).</strong> Phiếu vẫn được nhận nhưng bị gắn nhãn “Gửi muộn” và ngày này không tính KPI quản lý; KPI nhân viên vẫn tính khi Admin duyệt.</div>`
          : `<div class="alert alert-light border py-2 small"><i class="bi bi-clock me-1"></i>Hạn gửi phiếu: <strong>${escapeHtml(deadlineLabel(preview.deadline))}</strong>. Gửi sau hạn, phiếu bị gắn nhãn “Gửi muộn” và ngày này không tính KPI quản lý.</div>`);
      }
      if (preview.open_count) notices.push(`<div class="alert alert-light border py-2 small"><i class="bi bi-hourglass-split me-1"></i>Còn ${preview.open_count} đơn chưa hoàn thành; các đơn này sẽ vào ca hoàn thành sau.</div>`);
      box.innerHTML = `${notices.join("")}${summaryCards(preview)}${employeeTable(preview.employees, people)}${ordersTable(preview.items, people)}<div class="report-note-field"><label class="form-label" for="report-note">Tình trạng báo cáo <span class="text-danger">*</span></label><textarea id="report-note" class="form-control" rows="3" maxlength="2000" placeholder="Ví dụ: Ca ổn định, đã đối chiếu tiền mặt khớp doanh thu; 1 đơn ngoại lệ đã được duyệt bằng PIN..." ${preview.can_submit ? "" : "disabled"}></textarea><div class="d-flex justify-content-between"><span class="form-text">Ghi rõ đối chiếu tiền, sự cố, đơn ngoại lệ (nếu có).</span><span class="form-text" id="report-note-count">0/2000</span></div><div id="report-submit-error" class="text-danger small mt-1" role="alert"></div></div>`;
      bindOrderChecks(box, preview.items);
      const note = box.querySelector("#report-note");
      note.addEventListener("input", () => {
        box.querySelector("#report-note-count").textContent = `${note.value.length}/2000`;
        submit.disabled = !preview.can_submit || !note.value.trim();
      });
      submit.disabled = true;
    } catch (error) {
      if (thisRequest !== requestId) return;
      current = null;
      box.innerHTML = `<div class="alert alert-danger">${escapeHtml(error.response?.data?.error || "Không thể tổng hợp báo cáo chốt ca.")}</div>`;
    }
  };

  dateInput.addEventListener("change", () => {
    if (dateInput.value) loadPreview();
  });
  submit.addEventListener("click", async () => {
    const note = body.querySelector("#report-note");
    const errorBox = body.querySelector("#report-submit-error");
    if (!current?.can_submit) return;
    if (!note.value.trim()) {
      errorBox.textContent = "Vui lòng nhập tình trạng báo cáo.";
      return;
    }
    const lateNote = current.late ? "\n\nPhiếu gửi sau hạn sẽ bị gắn nhãn “Gửi muộn” và ngày này không tính KPI quản lý." : "";
    if (!window.confirm(`Gửi báo cáo chốt ca ngày ${reportDateLabel(current.report_date)} cho Admin duyệt?${lateNote}`)) return;
    submit.disabled = true;
    try {
      const report = await submitDailyReport(current.report_date, note.value.trim());
      modal.hide();
      toast(`Đã gửi báo cáo ngày ${reportDateLabel(report.report_date)} cho Admin duyệt.`, "success");
      notifyDailyReportChanged();
      await load();
    } catch (error) {
      errorBox.textContent = error.response?.data?.error || "Không thể gửi báo cáo.";
      submit.disabled = false;
    }
  });
  loadPreview();
}

// ---------- Xem chi tiết; Admin duyệt / đánh giá / từ chối ----------
async function openDetail(reportId) {
  let report;
  try {
    report = await getDailyReport(reportId);
  } catch (error) {
    toast(error.response?.data?.error || "Không thể tải báo cáo chốt ca.", "danger");
    return;
  }
  const { element, modal } = openModal("report-detail-modal", "Báo cáo chốt ca");
  await renderDetail(element, modal, report);
}

async function renderDetail(element, modal, report) {
  const people = await peopleOf(report.store_id);
  const canReview = isAdmin() && report.status === "submitted";
  const canRate = isAdmin() && ["submitted", "approved"].includes(report.status);
  element.querySelector(".modal-title").innerHTML = `Báo cáo chốt ca ngày ${reportDateLabel(report.report_date)} ${statusBadge(report.status)}`;
  const body = element.querySelector(".modal-body");
  const footerBox = element.querySelector(".modal-footer");
  const reviewInfo = report.status === "approved"
    ? `<div class="alert alert-success py-2"><i class="bi bi-check2-circle me-1"></i>Admin ${escapeHtml(personLabel(people, report.reviewed_by, false))} đã duyệt lúc ${escapeHtml(dateTimeLabel(report.reviewed_at))}. KPI nhân viên đã được tính (${report.kpi_order_count}/${report.order_count} đơn)${report.late ? "; phiếu gửi muộn nên ngày này <strong>không tính KPI quản lý</strong>" : " và ngày này được tính KPI cho quản lý lập phiếu"}.</div>`
    : report.status === "rejected"
      ? `<div class="alert alert-danger py-2"><strong>Bị từ chối lúc ${escapeHtml(dateTimeLabel(report.reviewed_at))}.</strong> Lý do: ${escapeHtml(report.reject_reason || "—")}</div>`
      : `<div class="alert alert-light border py-2 small"><i class="bi bi-hourglass me-1"></i>Đang chờ Admin duyệt. KPI chưa được tính; doanh thu các đơn đã hoàn thành vẫn được thống kê bình thường.</div>`;
  const lateInfo = report.late && report.status !== "approved"
    ? `<div class="alert alert-warning py-2"><i class="bi bi-clock-history me-1"></i><strong>Phiếu gửi muộn:</strong> gửi lần đầu lúc ${escapeHtml(dateTimeLabel(report.first_submitted_at))}, sau hạn ${escapeHtml(deadlineLabel(report.deadline))}. ${isAdmin() ? "Duyệt vẫn tính KPI nhân viên; ngày này không tính KPI quản lý." : "Ngày này không tính KPI quản lý."}</div>`
    : "";
  const ratingInfo = report.rating
    ? `<div class="report-rating-view"><span class="report-stars">${ratingStars(report.rating)}</span><span>Admin đánh giá ${report.rating}/5${report.rated_at ? ` · ${escapeHtml(dateTimeLabel(report.rated_at))}` : ""}</span>${report.rating_comment ? `<p class="mb-0">“${escapeHtml(report.rating_comment)}”</p>` : ""}</div>`
    : "";
  body.innerHTML = `<div class="report-detail-meta"><div><span>Cửa hàng</span><strong>${escapeHtml(storeName(report.store_id))}</strong></div><div><span>Ca</span><strong>${escapeHtml(shiftLabel(report.period_start, report.period_end))}</strong></div><div><span>Người lập</span><strong>${escapeHtml(personLabel(people, report.submitted_by, false))}</strong></div><div><span>Gửi lúc</span><strong>${escapeHtml(dateTimeLabel(report.submitted_at))}</strong>${report.first_submitted_at && report.first_submitted_at !== report.submitted_at ? `<small>Lần đầu: ${escapeHtml(dateTimeLabel(report.first_submitted_at))}</small>` : ""}</div><div><span>Hạn gửi</span><strong>${escapeHtml(deadlineLabel(report.deadline))} ${report.late ? lateTag(report) : '<span class="report-tag report-tag-ontime">Đúng hạn</span>'}</strong></div></div>${reviewInfo}${lateInfo}${ratingInfo}${summaryCards(report)}<div class="report-manager-note"><h3 class="report-section-title">Tình trạng báo cáo của quản lý</h3><p class="mb-0">${escapeHtml(report.manager_note)}</p></div>${employeeTable(report.employees, people)}${canReview ? '<p class="report-check-hint"><i class="bi bi-info-circle me-1"></i>Mọi đơn được tick sẵn. Bỏ tick đơn không được tính KPI cho nhân viên; doanh thu vẫn tính bình thường. KPI ghi cho nhân viên bán (người tạo đơn); đơn do quản lý tạo thì ghi cho người hoàn thành.</p>' : ""}${ordersTable(report.items, people, { selectable: canReview })}${canRate ? `<div class="report-rate-panel" id="report-rate-panel" hidden><h3 class="report-section-title">Đánh giá báo cáo (không bắt buộc)</h3><div class="report-star-picker" role="radiogroup" aria-label="Số sao">${[1, 2, 3, 4, 5].map((value) => `<button type="button" class="report-star" data-value="${value}" role="radio" aria-checked="${Number(report.rating) === value}" aria-label="${value} sao">★</button>`).join("")}</div><textarea id="report-rate-comment" class="form-control mt-2" rows="2" maxlength="500" placeholder="Nhận xét cho quản lý (không bắt buộc)">${escapeHtml(report.rating_comment || "")}</textarea><div class="d-flex justify-content-end gap-2 mt-2"><button type="button" class="btn btn-sm btn-light" id="report-rate-cancel">Hủy</button><button type="button" class="btn btn-sm btn-primary" id="report-rate-save">Lưu đánh giá</button></div><div id="report-rate-error" class="text-danger small" role="alert"></div></div>` : ""}<dialog class="report-reject-dialog" id="report-reject-dialog" aria-labelledby="report-reject-title"><form method="dialog" id="report-reject-form"><h3 id="report-reject-title">Lý do từ chối</h3><textarea id="report-reject-reason" class="form-control" rows="3" maxlength="500" placeholder="Nhập lý do để quản lý chỉnh sửa và gửi lại" required></textarea><div id="report-reject-error" class="text-danger small mt-1" role="alert"></div><div class="d-flex justify-content-end gap-2 mt-3"><button type="button" class="btn btn-sm btn-light" id="report-reject-cancel">Hủy</button><button type="submit" class="btn btn-sm btn-danger" id="report-reject-confirm">Xác nhận từ chối</button></div></form></dialog>`;

  const getExcluded = bindOrderChecks(body, report.items);
  const footerButtons = ['<button type="button" class="btn btn-light" data-bs-dismiss="modal">Đóng</button>'];
  if (canReview) footerButtons.push('<button type="button" class="btn btn-outline-danger" id="report-reject"><i class="bi bi-x-circle me-1"></i>Từ chối</button>');
  if (canRate) footerButtons.push(`<button type="button" class="btn btn-outline-warning" id="report-rate"><i class="bi bi-star me-1"></i>${report.rating ? "Sửa đánh giá" : "Đánh giá"}</button>`);
  if (canReview) footerButtons.push('<button type="button" class="btn btn-primary" id="report-approve"><i class="bi bi-check2-circle me-1"></i>Duyệt báo cáo</button>');
  if (user.role === "manager" && report.status === "rejected") footerButtons.push('<button type="button" class="btn btn-primary" id="report-resubmit-detail"><i class="bi bi-arrow-repeat me-1"></i>Gửi lại báo cáo</button>');
  footerBox.innerHTML = footerButtons.join("");

  const afterChange = async (updated, message) => {
    toast(message, "success");
    notifyDailyReportChanged();
    load();
    await renderDetail(element, modal, updated);
  };

  footerBox.querySelector("#report-approve")?.addEventListener("click", async (event) => {
    const excluded = getExcluded();
    const question = excluded.length
      ? `Duyệt báo cáo và bỏ tính KPI ${excluded.length} đơn (${excluded.map((id) => `#${id}`).join(", ")})?`
      : "Duyệt báo cáo và tính KPI cho tất cả đơn trong phiếu?";
    const lateNote = report.late ? "\n\nPhiếu gửi muộn: ngày này không tính KPI quản lý." : "";
    if (!window.confirm(question + lateNote)) return;
    event.currentTarget.disabled = true;
    try {
      await afterChange(await approveDailyReport(report.id, excluded), "Đã duyệt báo cáo chốt ca.");
    } catch (error) {
      toast(error.response?.data?.error || "Không thể duyệt báo cáo.", "danger");
      event.currentTarget.disabled = false;
    }
  });

  const dialog = body.querySelector("#report-reject-dialog");
  footerBox.querySelector("#report-reject")?.addEventListener("click", () => {
    dialog.showModal();
    body.querySelector("#report-reject-reason").focus();
  });
  body.querySelector("#report-reject-cancel").addEventListener("click", () => dialog.close());
  body.querySelector("#report-reject-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const reason = body.querySelector("#report-reject-reason").value.trim();
    const errorBox = body.querySelector("#report-reject-error");
    if (!reason) {
      errorBox.textContent = "Vui lòng nhập lý do từ chối.";
      return;
    }
    const confirmButton = body.querySelector("#report-reject-confirm");
    confirmButton.disabled = true;
    try {
      const updated = await rejectDailyReport(report.id, reason);
      dialog.close();
      await afterChange(updated, "Đã từ chối báo cáo và gửi lý do cho quản lý.");
    } catch (error) {
      errorBox.textContent = error.response?.data?.error || "Không thể từ chối báo cáo.";
      confirmButton.disabled = false;
    }
  });

  const ratePanel = body.querySelector("#report-rate-panel");
  if (ratePanel) {
    let selected = Number(report.rating) || 0;
    const paint = () => ratePanel.querySelectorAll(".report-star").forEach((star) => {
      const value = Number(star.dataset.value);
      star.classList.toggle("active", value <= selected);
      star.setAttribute("aria-checked", String(value === selected));
    });
    paint();
    ratePanel.querySelectorAll(".report-star").forEach((star) => star.addEventListener("click", () => {
      selected = Number(star.dataset.value);
      paint();
    }));
    footerBox.querySelector("#report-rate").addEventListener("click", () => {
      ratePanel.hidden = !ratePanel.hidden;
      if (!ratePanel.hidden) ratePanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    ratePanel.querySelector("#report-rate-cancel").addEventListener("click", () => { ratePanel.hidden = true; });
    ratePanel.querySelector("#report-rate-save").addEventListener("click", async (event) => {
      const errorBox = ratePanel.querySelector("#report-rate-error");
      if (!selected) {
        errorBox.textContent = "Chọn số sao đánh giá.";
        return;
      }
      event.currentTarget.disabled = true;
      try {
        const updated = await rateDailyReport(report.id, selected, ratePanel.querySelector("#report-rate-comment").value.trim());
        await afterChange(updated, "Đã lưu đánh giá; quản lý sẽ nhận được thông báo.");
      } catch (error) {
        errorBox.textContent = error.response?.data?.error || "Không thể lưu đánh giá.";
        event.currentTarget.disabled = false;
      }
    });
  }

  footerBox.querySelector("#report-resubmit-detail")?.addEventListener("click", () => {
    modal.hide();
    element.addEventListener("hidden.bs.modal", () => openCreateModal(report.report_date), { once: true });
  });
}

async function init() {
  user = await getCurrentUser();
  if (!user) {
    location.replace("/login");
    return;
  }
  if (!["admin", "manager"].includes(user.role)) {
    location.replace("/");
    return;
  }
  try {
    stores = await getStores(1, 100);
  } catch {
    stores = [];
  }
  storeId = isAdmin() ? ALL_STORES : String(user.store_id || "");
  const params = new URLSearchParams(location.search);
  // Liên kết từ chuông: ?status=missing[&store_id=] mở danh sách ngày chưa gửi (mọi tháng); ?tab=kpi mở KPI quản lý.
  const statusParam = params.get("status");
  if (["submitted", "approved", "rejected", "missing"].includes(statusParam)) {
    statusFilter = statusParam;
    if (statusParam === "missing") monthFilter = "";
  }
  const storeParam = params.get("store_id");
  if (isAdmin() && storeParam && stores.some((store) => String(store.id) === storeParam)) {
    storeId = storeParam;
    saveStoreContext(storeId);
  }
  if (params.get("tab") === "kpi") activeTab = "kpi";
  layout();
  await load();
  if (activeTab === "kpi") loadKpi();

  const reportParam = params.get("report");
  const dateParam = params.get("date");
  if ([...params.keys()].length) history.replaceState(null, "", location.pathname);
  if (reportParam) openDetail(reportParam);
  else if (dateParam && user.role === "manager" && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) openCreateModal(dateParam);
}

init();
