import { getCurrentUser } from "../core/auth.js";
import { getMyProfile, updateMyProfile } from "../services/auth.service.js";
import { getStores } from "../services/store.service.js";
import { sidebar } from "../components/sidebar.js";
import { header } from "../components/header.js";
import { footer } from "../components/footer.js";
import { toast } from "../components/toast.js";
import { getInitialStoreId, saveStoreContext } from "../utils/store-context.js";

const app = document.querySelector("#app");
let user;
let profile;
let stores = [];
let storeId = "";
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[char]));

function field(label, value) {
  return `<div class="profile-field"><span class="profile-field-label">${label}</span><strong class="profile-field-value">${escapeHtml(value || "Chưa cập nhật")}</strong></div>`;
}

function layout() {
  app.innerHTML = `<div class="app-shell">${sidebar(user)}<main class="main d-flex flex-column">${header(user, stores, storeId)}<section class="content flex-grow-1"><div class="profile-hero"><h1 class="h3 mb-1">Hồ sơ cá nhân</h1><p class="text-muted mb-0">Chỉ bạn có thể xem và xóa CCCD/CMND trong hồ sơ này.</p></div><div class="card profile-card"><div class="card-body" id="profile-content"><div class="text-muted">Đang tải hồ sơ...</div></div></div></section>${footer()}</main></div>`;
  document.querySelector("#menu-toggle")?.addEventListener("click", () => {
    document.querySelector("#sidebar").classList.toggle("open");
    document.querySelector("#backdrop").classList.toggle("show");
  });
  document.querySelector("#store-select")?.addEventListener("change", (event) => {
    storeId = event.target.value;
    saveStoreContext(storeId);
  });
}

async function load() {
  const content = document.querySelector("#profile-content");
  if (!content) return false;
  content.innerHTML = '<div class="text-muted">Đang tải hồ sơ...</div>';
  try {
    profile = await getMyProfile();
    const roleName = profile.role === "admin" ? "Admin" : profile.role === "manager" ? "Manager" : "Staff";
    content.innerHTML = `${field("Họ tên", profile.full_name || profile.username)}${field("Tên đăng nhập", profile.username)}${field("Vai trò", roleName)}${field("Chi nhánh", profile.store_id ? `Cửa hàng #${profile.store_id}` : "Toàn hệ thống")}${field("CCCD/CMND", profile.national_id)}<p class="profile-sensitive-note mb-0">CCCD được giải mã chỉ cho chủ hồ sơ; dữ liệu lưu trong cơ sở dữ liệu luôn được mã hóa.</p>${profile.has_national_id ? '<button type="button" class="btn btn-outline-danger" id="remove-national-id"><i class="bi bi-trash me-1"></i>Xóa CCCD đã lưu</button>' : '<span class="text-muted small">Hồ sơ chưa lưu CCCD/CMND.</span>'}`;
    content.querySelector("#remove-national-id")?.addEventListener("click", removeNationalId);
    return true;
  } catch (error) {
    console.error("Profile load failed:", error);
    content.innerHTML = '<div class="text-danger" role="alert">Không thể tải hồ sơ. Hãy kiểm tra kết nối rồi tải lại trang.</div>';
    return false;
  }
}

async function removeNationalId(event) {
  if (!window.confirm("Xóa CCCD/CMND đã lưu khỏi hồ sơ của bạn?")) return;
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await updateMyProfile({ national_id: null });
    toast("Đã xóa CCCD/CMND khỏi hồ sơ.", "success");
    await load();
  } catch (error) {
    toast(error.response?.data?.error || "Không thể xóa CCCD/CMND. Vui lòng thử lại.", "danger");
    button.disabled = false;
  }
}

async function init() {
  user = await getCurrentUser();
  if (!user) {
    location.replace("/login");
    return;
  }
  try {
    stores = await getStores(1, 100);
  } catch {
    stores = [];
  }
  storeId = getInitialStoreId(user, stores);
  layout();
  await load();
}

init();
