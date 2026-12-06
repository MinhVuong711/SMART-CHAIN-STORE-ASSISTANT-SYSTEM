import { getCurrentUser } from "../core/auth.js";
import { getStores } from "../services/store.service.js";
import { askQuestion } from "../services/ai.service.js";
import { sidebar } from "../components/sidebar.js";
import { header } from "../components/header.js";
import { footer } from "../components/footer.js";
import { toast } from "../components/toast.js";
import { getInitialStoreId, saveStoreContext } from "../utils/store-context.js";

const app = document.querySelector("#app");
const ALL_STORES = "all";
const suggestions = [
  "Cho tôi báo cáo tổng quan cửa hàng.",
  "Tổng doanh thu của cửa hàng là bao nhiêu?",
  "Doanh thu hôm nay thế nào?",
  "Sản phẩm nào đang bán chạy nhất?",
  "Cửa hàng có bao nhiêu đơn hàng đang chờ xử lý?",
  "Cửa hàng hiện có bao nhiêu khách hàng?",
];
let user;
let stores = [];
let storeId;
let activeRequest = null;
let messages = [];

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[char]));

const historyKey = () => `smart_chain_ai_history:${user?.id || "preview"}:${storeId}`;

function clearUserHistory() {
  const prefix = `smart_chain_ai_history:${user?.id || "preview"}:`;
  try {
    const keys = [];
    for (let index = 0; index < sessionStorage.length; index += 1) {
      const key = sessionStorage.key(index);
      if (key?.startsWith(prefix)) keys.push(key);
    }
    keys.forEach((key) => sessionStorage.removeItem(key));
  } catch {
    toast("Không thể xóa lịch sử trò chuyện đã lưu trong phiên này.", "warning");
  }
  messages = [];
}

function loadHistory() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(historyKey()) || "[]");
    messages = Array.isArray(saved) ? saved.slice(-50) : [];
  } catch {
    messages = [];
  }
}

function save() {
  try {
    sessionStorage.setItem(historyKey(), JSON.stringify(messages.slice(-50)));
  } catch {
    toast("Không thể lưu lịch sử trò chuyện trong phiên này.", "warning");
  }
}

function layout() {
  const store = stores.find((item) => String(item.id) === String(storeId));
  const scopeName = storeId === ALL_STORES ? "Toàn bộ chuỗi" : store?.name || "Chưa chọn cửa hàng";
  app.innerHTML = `<div class="app-shell">${sidebar(user)}<main class="main d-flex flex-column">${header(user, stores, storeId)}<section class="content flex-grow-1"><div class="ai-hero mb-4"><nav aria-label="breadcrumb"><ol class="breadcrumb"><li class="breadcrumb-item"><a href="/">Trang chủ</a></li><li class="breadcrumb-item active" aria-current="page">Trợ lý AI</li></ol></nav><div class="d-flex gap-3 align-items-center"><div class="stat-icon"><i class="bi bi-stars"></i></div><div><h1 class="h3 mb-1">Trợ lý AI</h1><p class="mb-2 text-muted">Hỏi nhanh về doanh thu, đơn hàng, sản phẩm và khách hàng của cửa hàng.</p><span class="badge text-bg-light border"><i class="bi bi-shield-check me-1"></i>${esc(scopeName)} · Dữ liệu cửa hàng thực tế</span></div></div></div><div class="ai-layout"><div id="ai-area"></div><aside class="ai-side"><h2><i class="bi bi-lightbulb me-2 text-warning"></i>Gợi ý câu hỏi</h2><p class="ai-side-description">Chọn một câu để đưa vào ô nhập. Câu trả lời sẽ xuất hiện riêng trong hội thoại.</p><div class="ai-scope"><i class="bi bi-shop me-2"></i>${esc(scopeName)} · Phạm vi dữ liệu</div><div class="ai-topics">${suggestions.map((question, index) => `<button type="button" data-q="${esc(question)}" ${storeId ? "" : "disabled"}><i class="bi bi-${["graph-up-arrow", "cash-coin", "calendar-check", "box-seam", "receipt", "people"][index]}"></i><span>${esc(question)}</span></button>`).join("")}</div></aside></div></section>${footer()}</main></div>`;
  if (user.role === "admin") {
    const allOption = document.createElement("option");
    allOption.value = ALL_STORES;
    allOption.textContent = "Tất cả chi nhánh";
    document.querySelector("#store-select")?.add(allOption, 0);
    const storeSelect = document.querySelector("#store-select");
    if (storeSelect) storeSelect.value = String(storeId || "");
  }
  document.querySelector("#menu-toggle")?.addEventListener("click", () => {
    document.querySelector("#sidebar").classList.toggle("open");
    document.querySelector("#backdrop").classList.toggle("show");
  });
  document.querySelector("#store-select")?.addEventListener("change", (event) => {
    cancelActiveRequest(true);
    storeId = event.target.value;
    saveStoreContext(storeId, ALL_STORES);
    loadHistory();
    layout();
    render();
  });
  document.querySelectorAll(".ai-topics [data-q]").forEach((button) => {
    button.addEventListener("click", () => {
      const input = document.querySelector("#question");
      if (!input) return;
      input.value = button.dataset.q;
      alignQuestionInput(input);
      input.focus();
    });
  });
}

function render() {
  const area = document.querySelector("#ai-area");
  if (!storeId || (storeId === ALL_STORES && !stores.length)) {
    area.innerHTML = `<div class="card ai-card p-5 text-center"><i class="bi bi-shop fs-1 text-muted"></i><h2 class="h5 mt-3">${user.role === "staff" ? "Tài khoản chưa được phân công cửa hàng" : "Hãy chọn một cửa hàng để bắt đầu hỏi Trợ lý AI."}</h2><p class="text-muted">${user.role === "staff" ? "Vui lòng liên hệ quản trị viên trước khi sử dụng Trợ lý AI." : "Bạn cần chọn cửa hàng cụ thể từ Header."}</p></div>`;
    return;
  }

  area.innerHTML = `<div class="card ai-card"><div class="ai-card-header"><div><strong>Smart Store Assistant</strong><div class="small text-muted">Trợ lý phân tích dữ liệu cửa hàng</div></div><button id="clear" class="btn btn-sm btn-outline-secondary ai-clear" ${messages.length && !activeRequest ? "" : "disabled"}><i class="bi bi-trash3 me-1"></i>Xóa cuộc trò chuyện</button></div><div class="ai-welcome ${messages.length ? "d-none" : ""}"><span class="ai-welcome-icon"><i class="bi bi-stars"></i></span><div><h2>Xin chào! Tôi là Trợ lý AI.</h2><p>Bạn có thể hỏi về doanh thu, đơn hàng, sản phẩm bán chạy, khách hàng hoặc báo cáo tổng quan.</p></div></div><div id="log" class="ai-log" role="log" aria-live="polite">${messages.length ? "" : '<div class="ai-empty-state"><i class="bi bi-chat-square-text"></i><span>Cuộc trò chuyện của bạn sẽ hiển thị tại đây.</span></div>'}</div><form id="form" class="ai-form"><label class="visually-hidden" for="question">Câu hỏi</label><textarea id="question" class="form-control mb-2" rows="1" placeholder="Nhập câu hỏi về hoạt động của cửa hàng..."></textarea><div class="ai-form-actions"><small class="text-muted">Enter để gửi · Alt + Enter để xuống dòng</small><div class="d-flex gap-2"><button type="button" class="btn btn-outline-danger" id="stop" hidden><i class="bi bi-stop-circle me-1"></i>Dừng phân tích</button><button class="btn btn-primary" id="send"><i class="bi bi-send me-1"></i> Gửi</button></div></div></form></div>`;
  if (messages.length) messages.forEach((message) => addBubble(message.role, message.content));

  document.querySelector("#form").addEventListener("submit", (event) => {
    event.preventDefault();
    send();
  });
  const questionInput = document.querySelector("#question");
  questionInput.addEventListener("input", () => alignQuestionInput(questionInput));
  questionInput.addEventListener("keydown", (event) => {
    if (
      event.key === "Enter"
      && event.altKey
      && !event.shiftKey
      && !event.ctrlKey
      && !event.metaKey
      && !event.isComposing
    ) {
      event.preventDefault();
      const input = event.currentTarget;
      input.setRangeText("\n", input.selectionStart, input.selectionEnd, "end");
      alignQuestionInput(input);
      return;
    }
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      send();
    }
  });
  document.querySelector("#clear").addEventListener("click", () => {
    if (!messages.length || activeRequest) return;
    if (!confirm("Bạn có chắc muốn xóa toàn bộ lịch sử hỏi đáp của cửa hàng này không?")) return;
    messages = [];
    save();
    render();
    toast("Đã xóa lịch sử cuộc trò chuyện.", "success");
  });
  document.querySelector("#stop").addEventListener("click", () => cancelActiveRequest(true));
}

function alignQuestionInput(input) {
  const hasLineBreak = input.value.includes("\n");
  input.classList.toggle("ai-question-multiline", hasLineBreak);
  input.rows = hasLineBreak ? Math.max(2, input.value.split("\n").length) : 1;
  input.style.height = "";
  if (!hasLineBreak && input.scrollHeight <= input.clientHeight + 1) return;

  input.classList.add("ai-question-multiline");
  input.style.height = "auto";
  input.style.height = `${input.scrollHeight}px`;
}

function addBubble(role, text) {
  const log = document.querySelector("#log");
  if (!log) return;
  log.querySelector(".ai-empty-state")?.remove();
  document.querySelector(".ai-welcome")?.classList.add("d-none");
  const element = document.createElement("div");
  element.className = `ai-message ${role === "user" ? "ai-user" : "ai-assistant"}`;
  element.textContent = text;
  log.append(element);
  element.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function send() {
  const input = document.querySelector("#question");
  const question = input?.value.trim();
  if (!question) {
    toast("Vui lòng nhập câu hỏi.", "warning");
    return;
  }

  if (activeRequest) cancelActiveRequest(true);
  const request = {
    controller: new AbortController(),
    historyKey: historyKey(),
    typing: null,
  };
  activeRequest = request;
  const requestStoreId = storeId;
  input.value = "";
  alignQuestionInput(input);
  addBubble("user", question);
  messages.push({ role: "user", content: question, created_at: new Date().toISOString() });
  save();
  const stopButton = document.querySelector("#stop");
  if (stopButton) stopButton.hidden = false;
  const clearButton = document.querySelector("#clear");
  if (clearButton) clearButton.disabled = true;

  request.typing = document.createElement("div");
  request.typing.className = "ai-message ai-assistant typing";
  request.typing.textContent = "Trợ lý đang phân tích dữ liệu...";
  document.querySelector("#log")?.append(request.typing);

  try {
    const response = await askQuestion(question, requestStoreId, {
      timeout: 90000,
      signal: request.controller.signal,
      conversationHistory: messages.slice(0, -1).slice(-20),
      ...(requestStoreId === ALL_STORES ? { storeIds: stores.map((store) => Number(store.id)) } : {}),
    });
    if (activeRequest !== request || historyKey() !== request.historyKey) return;
    request.typing.remove();
    const answer = typeof response?.answer === "string" && response.answer.trim()
      ? response.answer
      : "Trợ lý không trả về câu trả lời hợp lệ. Vui lòng thử lại.";
    addBubble("assistant", answer);
    messages.push({ role: "assistant", content: answer, created_at: new Date().toISOString() });
    save();
  } catch (error) {
    if (activeRequest !== request || historyKey() !== request.historyKey) return;
    request.typing.remove();
    if (request.controller.signal.aborted) return;
    const status = error.response?.status;
    const message = status === 403
      ? "Bạn không có quyền hỏi dữ liệu của cửa hàng này."
      : status === 401
        ? "Phiên đăng nhập đã hết hạn."
        : status === 500
          ? "Trợ lý AI chưa thể xử lý câu hỏi. Vui lòng thử lại."
          : "Không thể kết nối đến hệ thống. Vui lòng thử lại.";
    addBubble("assistant", message);
  } finally {
    if (activeRequest !== request) return;
    activeRequest = null;
    const currentStopButton = document.querySelector("#stop");
    if (currentStopButton) currentStopButton.hidden = true;
    const currentClearButton = document.querySelector("#clear");
    if (currentClearButton) currentClearButton.disabled = !messages.length;
    document.querySelector("#question")?.focus();
  }
}

function cancelActiveRequest(announce) {
  const request = activeRequest;
  if (!request) return false;
  activeRequest = null;
  request.controller.abort();
  request.typing?.remove();

  if (announce && historyKey() === request.historyKey) {
    const message = "Đã dừng phân tích câu hỏi này. Bạn có thể hỏi câu khác.";
    addBubble("assistant", message);
    messages.push({ role: "assistant", content: message, created_at: new Date().toISOString() });
    save();
  }

  const stopButton = document.querySelector("#stop");
  if (stopButton) stopButton.hidden = true;
  const clearButton = document.querySelector("#clear");
  if (clearButton) clearButton.disabled = !messages.length;
  document.querySelector("#question")?.focus();
  return true;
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
    stores = location.search.includes("preview=1") ? [] : await getStores(1, 100);
  } catch {
    stores = [];
  }
  storeId = getInitialStoreId(user, stores, ALL_STORES);
  clearUserHistory();
  layout();
  render();
}

init();
