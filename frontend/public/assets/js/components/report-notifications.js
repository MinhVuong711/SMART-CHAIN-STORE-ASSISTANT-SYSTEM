import {
  getDailyReportNotifications,
  markAllDailyReportNotificationsRead,
  markDailyReportNotificationRead,
} from "../services/daily-report.service.js";
import { onOrderDataChanged } from "../utils/order-data-change.js";

// Chuông thông báo cho Admin và quản lý:
// - Đơn ngoại lệ đang chờ duyệt (quản lý: cửa hàng mình; Admin: mọi cửa hàng).
// - Báo cáo chốt ca: Admin thấy phiếu cần duyệt và cửa hàng quá hạn chưa gửi phiếu (12:00 hôm sau);
//   quản lý thấy phiếu được duyệt / bị từ chối /
//   được đánh giá và lời nhắc các ngày chưa gửi phiếu.
// "Đã đọc" của thông báo phiếu lưu ở máy chủ; với đơn chờ duyệt, lời nhắc và phiếu chờ duyệt
// (là việc cần xử lý, không phải tin nhắn) trạng thái đã xem lưu theo tài khoản trên trình duyệt.
const POLL_MS = 15000;
let pollTimer = null;
let currentUser = null;
let storeNames = new Map();
let latest = null;
let loading = false;
let refreshing = null;

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[char]));

const money = (value) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(Number(value) || 0);

function dateLabel(value) {
  const [year, month, day] = String(value || "").slice(0, 10).split("-");
  return year && month && day ? `${day}/${month}/${year}` : "—";
}

function timeLabel(value) {
  const date = new Date(String(value || "").replace(" ", "T"));
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
}

const stars = (rating) => "★".repeat(Number(rating) || 0) + "☆".repeat(5 - (Number(rating) || 0));
const storeLabel = (storeId) => storeNames.get(String(storeId)) || `Cửa hàng #${storeId}`;

// ---- Trạng thái "đã xem" phía trình duyệt -------------------------------------------------
function seenKey() {
  return currentUser ? `smart_chain_bell_seen:${currentUser.id}` : null;
}

function readSeen() {
  const key = seenKey();
  const empty = { orders: [], reminders: [], reports: [], missing: [] };
  if (!key) return empty;
  try {
    const value = JSON.parse(window.localStorage.getItem(key) || "{}");
    const list = (name) => (Array.isArray(value[name]) ? value[name].map(String) : []);
    return { orders: list("orders"), reminders: list("reminders"), reports: list("reports"), missing: list("missing") };
  } catch {
    return empty;
  }
}

function writeSeen(seen) {
  const key = seenKey();
  if (!key) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(seen));
  } catch {
    // Trình duyệt chặn lưu trữ: chỉ mất trạng thái "đã xem", chức năng vẫn chạy.
  }
}

const orderKey = (order) => String(order.id);
const reminderKey = (entry) => `${entry.report_date}:${entry.status || "missing"}`;
const reportKey = (report) => `${report.id}:${report.submitted_at}`;
const missingKey = (entry) => `${entry.store_id}:${entry.report_date}`;
const missingReports = (data) => (data?.role === "admin" ? data.missing_reports?.items || [] : []);
const missingReportCount = (data) => (data?.role === "admin" ? Number(data.missing_reports?.count || 0) : 0);

function reminderList(data) {
  if (Array.isArray(data?.shift_reminders)) return data.shift_reminders;
  return data?.shift_reminder ? [data.shift_reminder] : [];
}

const pendingOrders = (data) => data?.pending_orders?.items || [];
const pendingOrderCount = (data) => Number(data?.pending_orders?.count || 0);

// Giữ danh sách đã xem gọn: chỉ các mục còn xuất hiện.
function pruneSeen(data) {
  const seen = readSeen();
  const orders = new Set(pendingOrders(data).map(orderKey));
  const reminders = new Set(reminderList(data).map(reminderKey));
  const reports = new Set(data?.role === "admin" ? (data.items || []).map(reportKey) : []);
  const missing = new Set(missingReports(data).map(missingKey));
  writeSeen({
    orders: seen.orders.filter((key) => orders.has(key)),
    reminders: seen.reminders.filter((key) => reminders.has(key)),
    reports: seen.reports.filter((key) => reports.has(key)),
    missing: seen.missing.filter((key) => missing.has(key)),
  });
}

function unseenCounts(data) {
  if (!data) return { total: 0 };
  const seen = readSeen();
  const seenOrders = new Set(seen.orders);
  // Đơn chờ duyệt ngoài 10 đơn mới nhất luôn tính là chưa xem.
  const listedUnseen = pendingOrders(data).filter((order) => !seenOrders.has(orderKey(order))).length;
  const orders = listedUnseen + Math.max(0, pendingOrderCount(data) - pendingOrders(data).length);
  const reminders = reminderList(data).filter((entry) => !seen.reminders.includes(reminderKey(entry))).length;
  const reports = data.role === "admin"
    ? Math.max(0, Number(data.unread_count || 0) - (data.items || []).filter((report) => seen.reports.includes(reportKey(report))).length)
    : 0;
  const notifications = data.role === "admin" ? 0 : Number(data.unread_count || 0);
  // Ngày chưa gửi ngoài 20 mục mới nhất luôn tính là chưa xem.
  const listedMissing = missingReports(data);
  const missing = listedMissing.filter((entry) => !seen.missing.includes(missingKey(entry))).length
    + Math.max(0, missingReportCount(data) - listedMissing.length);
  return { total: orders + reminders + reports + notifications + missing };
}

function markItemSeen(kind, key) {
  const seen = readSeen();
  if (!seen[kind].includes(key)) seen[kind].push(key);
  writeSeen(seen);
}

async function markEverythingRead() {
  if (!latest) return;
  writeSeen({
    orders: pendingOrders(latest).map(orderKey),
    reminders: reminderList(latest).map(reminderKey),
    reports: latest.role === "admin" ? (latest.items || []).map(reportKey) : [],
    missing: missingReports(latest).map(missingKey),
  });
  if (latest.role !== "admin" && Number(latest.unread_count || 0) > 0) {
    await markAllDailyReportNotificationsRead();
  }
}

// ---- Giao diện -----------------------------------------------------------------------------
export function reportBellMarkup(user) {
  if (!["admin", "manager"].includes(user?.role)) return "";
  return `<div class="report-bell" id="report-bell"><button type="button" class="report-bell-button" id="report-bell-button" aria-haspopup="true" aria-expanded="false" aria-label="Thông báo" title="Thông báo"><i class="bi bi-bell" aria-hidden="true"></i><span class="report-bell-badge" id="report-bell-badge" hidden>0</span></button><div class="report-bell-panel" id="report-bell-panel" role="dialog" aria-label="Thông báo" hidden></div></div>`;
}

function renderBadge() {
  const badge = document.getElementById("report-bell-badge");
  if (!badge) return;
  const count = unseenCounts(latest).total;
  badge.hidden = count === 0;
  badge.textContent = count > 99 ? "99+" : String(count);
  document.getElementById("report-bell-button")?.setAttribute("aria-label", count ? `Thông báo (${count} chưa đọc)` : "Thông báo");
}

function sectionTitle(title, extra = "") {
  return `<div class="report-bell-section"><span>${title}</span>${extra}</div>`;
}

function pendingOrderItems(data) {
  const total = pendingOrderCount(data);
  if (!total) return "";
  const seen = new Set(readSeen().orders);
  const isAdmin = data.role === "admin";
  const listed = pendingOrders(data);
  const rows = listed.map((order) => {
    const unread = !seen.has(orderKey(order));
    const href = `/orders?status=pending_approval${isAdmin ? `&store_id=${order.store_id}` : ""}`;
    return `<a class="report-bell-item ${unread ? "unread" : ""}" href="${href}" data-seen-kind="orders" data-seen-key="${escapeHtml(orderKey(order))}"><span class="report-bell-icon order"><i class="bi bi-hourglass-split" aria-hidden="true"></i></span><span class="report-bell-copy"><strong>Đơn #${order.id} chờ duyệt · ${escapeHtml(money(order.total_price))}</strong><small>${isAdmin ? `${escapeHtml(storeLabel(order.store_id))} · ` : ""}Tạo lúc ${escapeHtml(timeLabel(order.created_at))}</small></span></a>`;
  }).join("");
  const more = total > listed.length
    ? `<a class="report-bell-more" href="/orders?status=pending_approval">+${total - listed.length} đơn chờ duyệt khác</a>`
    : "";
  return `${sectionTitle(`Đơn chờ duyệt <b class="report-bell-count">${total}</b>`, '<a class="report-bell-section-link" href="/orders?status=pending_approval">Xem tất cả</a>')}${rows}${more}`;
}

function adminReportItems(data) {
  const seen = readSeen().reports;
  const rows = (data.items || []).map((report) => {
    const unread = !seen.includes(reportKey(report));
    return `<a class="report-bell-item ${unread ? "unread" : ""}" href="/daily-reports?report=${report.id}" data-seen-kind="reports" data-seen-key="${escapeHtml(reportKey(report))}"><span class="report-bell-icon pending"><i class="bi bi-clipboard-check" aria-hidden="true"></i></span><span class="report-bell-copy"><strong>${escapeHtml(storeLabel(report.store_id))} gửi báo cáo ngày ${dateLabel(report.report_date)}</strong><small>${report.order_count} đơn · ${money(report.total_revenue)} · gửi lúc ${escapeHtml(timeLabel(report.submitted_at))}</small></span></a>`;
  }).join("");
  return `${sectionTitle("Báo cáo chốt ca cần duyệt")}${rows || '<div class="report-bell-empty">Không có báo cáo nào chờ duyệt.</div>'}`;
}

function deadlineLabel(value) {
  const [datePart, timePart = ""] = String(value || "").split(" ");
  return `${timePart.slice(0, 5)} ${dateLabel(datePart).slice(0, 5)}`;
}

function adminMissingItems(data) {
  const total = missingReportCount(data);
  if (!total) return "";
  const seen = readSeen().missing;
  const listed = missingReports(data);
  const rows = listed.map((entry) => {
    const unread = !seen.includes(missingKey(entry));
    const name = entry.store_name || storeLabel(entry.store_id);
    return `<a class="report-bell-item reminder ${unread ? "unread" : ""}" href="/daily-reports?status=missing&store_id=${entry.store_id}" data-seen-kind="missing" data-seen-key="${escapeHtml(missingKey(entry))}"><span class="report-bell-icon missing"><i class="bi bi-exclamation-triangle" aria-hidden="true"></i></span><span class="report-bell-copy"><strong>${escapeHtml(name)} chưa gửi báo cáo ngày ${dateLabel(entry.report_date)}</strong><small>Quá hạn gửi ${escapeHtml(deadlineLabel(entry.deadline))}</small></span></a>`;
  }).join("");
  const more = total > listed.length
    ? `<a class="report-bell-more" href="/daily-reports?status=missing">+${total - listed.length} ngày chưa gửi khác</a>`
    : "";
  return `${sectionTitle(`Cửa hàng chưa gửi báo cáo <b class="report-bell-count missing">${total}</b>`, '<a class="report-bell-section-link" href="/daily-reports?status=missing">Xem tất cả</a>')}${rows}${more}`;
}

function managerReportItems(data) {
  const seenReminders = readSeen().reminders;
  const reminders = reminderList(data).map((entry) => {
    const unread = !seenReminders.includes(reminderKey(entry));
    return `<a class="report-bell-item reminder ${unread ? "unread" : ""}" href="/daily-reports?date=${escapeHtml(entry.report_date)}" data-seen-kind="reminders" data-seen-key="${escapeHtml(reminderKey(entry))}"><span class="report-bell-icon reminder"><i class="bi bi-alarm" aria-hidden="true"></i></span><span class="report-bell-copy"><strong>${entry.status === "rejected" ? `Báo cáo ngày ${dateLabel(entry.report_date)} bị từ chối — hãy gửi lại` : `Chưa gửi báo cáo chốt ca ngày ${dateLabel(entry.report_date)}`}</strong><small>${entry.deadline ? (entry.overdue ? `Đã quá hạn ${escapeHtml(deadlineLabel(entry.deadline))} · gửi bây giờ sẽ bị gắn “Gửi muộn”` : `Hạn gửi ${escapeHtml(deadlineLabel(entry.deadline))} · bấm để lập báo cáo`) : "Đã qua 17:00 · bấm để lập báo cáo"}</small></span></a>`;
  }).join("");
  const items = (data.items || []).map((item) => {
    const title = item.event === "approved"
      ? `Báo cáo ngày ${dateLabel(item.report_date)} đã được Admin duyệt`
      : item.event === "rejected"
        ? `Báo cáo ngày ${dateLabel(item.report_date)} bị Admin từ chối`
        : `Báo cáo ngày ${dateLabel(item.report_date)} được Admin đánh giá ${stars(item.rating)}`;
    const detail = item.event === "rejected"
      ? `Lý do: ${item.reject_reason || "—"}`
      : item.event === "rated" && item.rating_comment
        ? `Nhận xét: ${item.rating_comment}`
        : item.event === "approved" ? "KPI ngày này đã được tính." : "";
    const icon = item.event === "approved" ? "check2-circle" : item.event === "rejected" ? "x-circle" : "star-fill";
    return `<a class="report-bell-item ${item.is_read ? "" : "unread"}" href="/daily-reports?report=${item.report_id}" data-notification-id="${item.is_read ? "" : item.id}"><span class="report-bell-icon ${item.event}"><i class="bi bi-${icon}" aria-hidden="true"></i></span><span class="report-bell-copy"><strong>${escapeHtml(title)}</strong>${detail ? `<small>${escapeHtml(detail)}</small>` : ""}<small class="report-bell-time">${escapeHtml(timeLabel(item.created_at))}</small></span></a>`;
  }).join("");
  return `${sectionTitle("Báo cáo chốt ca")}${reminders + items || '<div class="report-bell-empty">Chưa có thông báo báo cáo nào.</div>'}`;
}

function renderPanel() {
  const panel = document.getElementById("report-bell-panel");
  if (!panel) return;
  if (!latest) {
    panel.innerHTML = `<div class="report-bell-empty">${loading ? "Đang tải thông báo..." : "Không thể tải thông báo."}</div>`;
    return;
  }
  const isAdmin = latest.role === "admin";
  const unread = unseenCounts(latest).total;
  panel.innerHTML = `<div class="report-bell-header"><strong>Thông báo${unread ? ` <span class="report-bell-header-count">${unread} chưa đọc</span>` : ""}</strong>${unread ? '<button type="button" class="report-bell-read-all" id="report-bell-read-all"><i class="bi bi-check2-all me-1" aria-hidden="true"></i>Đánh dấu tất cả đã đọc</button>' : ""}</div><div class="report-bell-list">${pendingOrderItems(latest)}${isAdmin ? adminMissingItems(latest) + adminReportItems(latest) : managerReportItems(latest)}</div><a class="report-bell-footer" href="/daily-reports">Xem tất cả báo cáo chốt ca</a>`;
  panel.querySelector("#report-bell-read-all")?.addEventListener("click", async (event) => {
    event.preventDefault();
    try {
      await markEverythingRead();
    } catch {
      // Lỗi máy chủ: vẫn làm mới để hiển thị đúng trạng thái hiện tại.
    }
    renderBadge();
    renderPanel();
    await refreshReportBell();
  });
  panel.querySelectorAll("[data-seen-kind]").forEach((link) => {
    link.addEventListener("click", () => markItemSeen(link.dataset.seenKind, link.dataset.seenKey));
  });
  panel.querySelectorAll("[data-notification-id]").forEach((link) => {
    if (!link.dataset.notificationId) return;
    link.addEventListener("click", async (event) => {
      event.preventDefault();
      try {
        await markDailyReportNotificationRead(link.dataset.notificationId);
      } finally {
        location.href = link.getAttribute("href");
      }
    });
  });
}

export function refreshReportBell() {
  if (!document.getElementById("report-bell")) return Promise.resolve();
  // Gộp các yêu cầu làm mới dồn dập (nhiều sự kiện cùng lúc) thành một lần gọi API.
  if (refreshing) return refreshing;
  loading = true;
  refreshing = (async () => {
    try {
      latest = await getDailyReportNotifications();
      pruneSeen(latest);
    } catch {
      // Không làm hỏng header nếu dịch vụ tạm thời không phản hồi.
    } finally {
      loading = false;
    }
    renderBadge();
    if (!document.getElementById("report-bell-panel")?.hidden) renderPanel();
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

function closePanel() {
  const panel = document.getElementById("report-bell-panel");
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  document.getElementById("report-bell-button")?.setAttribute("aria-expanded", "false");
}

document.addEventListener("click", (event) => {
  const bell = document.getElementById("report-bell");
  if (!bell) return;
  const path = typeof event.composedPath === "function" ? event.composedPath() : [];
  const button = document.getElementById("report-bell-button");
  if (path.includes(button) || (event.target instanceof Element && event.target.closest("#report-bell-button"))) {
    const panel = document.getElementById("report-bell-panel");
    const opening = panel.hidden;
    panel.hidden = !opening;
    button.setAttribute("aria-expanded", String(opening));
    if (opening) {
      renderPanel();
      refreshReportBell();
    }
    return;
  }
  if (!path.includes(bell)) closePanel();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closePanel();
});

// Làm mới ngay khi có thay đổi: thao tác đơn/phiếu ở tab này, ở tab khác, hoặc khi quay lại tab.
window.addEventListener("daily-report:changed", () => refreshReportBell());
window.addEventListener("orders:changed", () => refreshReportBell());
onOrderDataChanged(() => refreshReportBell());
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && currentUser) refreshReportBell();
});
window.addEventListener("storage", (event) => {
  if (currentUser && event.key === seenKey()) {
    renderBadge();
    if (!document.getElementById("report-bell-panel")?.hidden) renderPanel();
  }
});

// Gọi sau mỗi lần header được vẽ lại; chỉ giữ một vòng làm mới định kỳ.
export function initReportBell(user, stores = []) {
  if (!["admin", "manager"].includes(user?.role)) return;
  currentUser = user;
  storeNames = new Map(stores.map((store) => [String(store.id), store.name]));
  renderBadge();
  refreshReportBell();
  if (!pollTimer) {
    pollTimer = window.setInterval(() => {
      if (currentUser && document.visibilityState !== "hidden") refreshReportBell();
    }, POLL_MS);
  }
}
