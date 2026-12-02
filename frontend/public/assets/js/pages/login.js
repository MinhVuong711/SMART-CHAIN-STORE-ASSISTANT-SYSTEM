import api from "../core/api-client.js";
import { getToken, saveSession, clearSession } from "../core/auth.js";

const root = document.querySelector("#login-app");

root.innerHTML = `<div class="login-page">
  <section class="login-brand" aria-label="Smart Chain Store">
    <div class="login-brand-header">
      <span class="login-brand-mark" aria-hidden="true"><i class="bi bi-shop"></i></span>
      <strong>Assistant System</strong>
    </div>
    <div class="login-brand-content">
      <div class="login-eyebrow">QUẢN LÝ CHUỖI BÁN LẺ</div>
      <h1>Smart Chain <span>Store</span></h1>
      <p>Hệ thống quản lý chuỗi cửa hàng bán lẻ thông minh tích hợp AI hỗ trợ quyết định.</p>
      <ul class="login-features">
        <li><span class="login-feature-icon"><i class="bi bi-shop"></i></span><span>Quản lý nhiều cửa hàng</span></li>
        <li><span class="login-feature-icon"><i class="bi bi-bar-chart-line"></i></span><span>Theo dõi doanh thu và đơn hàng</span></li>
        <li><span class="login-feature-icon"><i class="bi bi-stars"></i></span><span>Hỏi đáp dữ liệu với trợ lý AI</span></li>
      </ul>
    </div>
    <div class="login-watermark" aria-hidden="true"><i class="bi bi-shop-window"></i></div>
    <div class="login-feature-pills" aria-label="Các chức năng">
      <span>Cửa hàng</span><span>Sản phẩm</span><span>Khách hàng</span><span>Đơn hàng</span><span>Thống kê</span><span>Trợ lý AI</span>
    </div>
  </section>
  <section class="login-form-side">
    <a class="login-help" href="#login-help"><i class="bi bi-question-circle"></i> Trợ giúp</a>
    <div class="login-card">
      <h2>Đăng nhập</h2>
      <p class="login-welcome">Chào mừng bạn quay trở lại</p>
      <form id="login-form" novalidate>
        <div class="login-field">
          <label for="username">Tên đăng nhập</label>
          <div class="login-input-wrap">
            <i class="bi bi-person" aria-hidden="true"></i>
            <input id="username" name="username" type="text" autocomplete="username" placeholder="Nhập tên đăng nhập" required>
          </div>
          <div class="invalid-feedback" id="username-error">Vui lòng nhập tên đăng nhập.</div>
        </div>
        <div class="login-field">
          <label for="password">Mật khẩu</label>
          <div class="login-input-wrap">
            <i class="bi bi-lock" aria-hidden="true"></i>
            <input id="password" name="password" type="password" autocomplete="current-password" placeholder="Nhập mật khẩu" required>
            <button type="button" id="toggle-password" aria-label="Hiện mật khẩu"><i class="bi bi-eye"></i></button>
          </div>
          <div class="invalid-feedback" id="password-error">Vui lòng nhập mật khẩu.</div>
        </div>
        <div id="form-error" class="login-error" role="alert" aria-live="polite"></div>
        <div class="login-options">
          <label class="login-remember"><input id="remember-me" type="checkbox" checked><span>Ghi nhớ đăng nhập</span></label>
          <a href="#login-help">Quên mật khẩu?</a>
        </div>
        <button class="btn btn-primary login-submit" id="submit" type="submit">
          <span class="label">Đăng nhập</span>
          <span class="spinner-border spinner-border-sm d-none" aria-hidden="true"></span>
          <i class="bi bi-arrow-right" aria-hidden="true"></i>
        </button>
      </form>
      <p class="login-account-note" id="login-help" tabindex="-1"><i class="bi bi-shield-check"></i><span>Tài khoản nhân viên được cấp bởi quản trị viên.</span></p>
    </div>
    <footer class="login-footer">
      <span>© 2026 Smart Chain Store Assistant System</span>
      <span class="login-system-status" id="system-status" aria-live="polite"><i></i><span>Đang kiểm tra hệ thống…</span></span>
    </footer>
  </section>
</div>`;

async function verify() {
  if (!getToken()) return;
  try {
    await api.get("/auth/me");
    location.replace("/");
  } catch {
    clearSession();
  }
}

async function checkGateway() {
  const status = document.querySelector("#system-status");
  try {
    await api.get("/health", { timeout: 3500 });
    status.classList.add("online");
    status.querySelector("span").textContent = "Hệ thống hoạt động bình thường";
  } catch {
    status.classList.remove("online");
    status.querySelector("span").textContent = "Chưa kết nối được máy chủ";
  }
}

document.querySelector("#toggle-password").onclick = () => {
  const password = document.querySelector("#password");
  const show = password.type === "password";
  password.type = show ? "text" : "password";
  document.querySelector("#toggle-password").setAttribute("aria-label", show ? "Ẩn mật khẩu" : "Hiện mật khẩu");
  document.querySelector("#toggle-password i").className = `bi bi-eye${show ? "-slash" : ""}`;
};

document.querySelector("#login-form").onsubmit = async (event) => {
  event.preventDefault();
  const username = document.querySelector("#username");
  const password = document.querySelector("#password");
  const error = document.querySelector("#form-error");
  username.value = username.value.trim();
  username.classList.toggle("is-invalid", !username.value);
  password.classList.toggle("is-invalid", !password.value);
  username.closest(".login-field").classList.toggle("has-error", !username.value);
  password.closest(".login-field").classList.toggle("has-error", !password.value);
  error.textContent = "";

  if (!username.value || !password.value) {
    if (!username.value) username.focus();
    else password.focus();
    return;
  }

  const submit = document.querySelector("#submit");
  submit.disabled = true;
  username.disabled = password.disabled = true;
  submit.querySelector(".label").textContent = "Đang đăng nhập...";
  submit.querySelector(".spinner-border").classList.remove("d-none");
  submit.querySelector(".bi-arrow-right").classList.add("d-none");

  try {
    const { data } = await api.post("/auth/login", {
      username: username.value,
      password: password.value,
    });
    if (typeof data.token !== "string" || !data.token) throw new Error("INVALID_LOGIN_RESPONSE");
    const me = await api.get("/auth/me", {
      headers: { Authorization: `Bearer ${data.token}` },
    });
    saveSession(data.token, me.data.user, username.value, document.querySelector("#remember-me").checked);
    location.replace("/");
  } catch (requestError) {
    clearSession();
    error.textContent = requestError.response?.status === 401
      ? "Tên đăng nhập hoặc mật khẩu không đúng."
      : requestError.response
        ? "Đăng nhập không thành công. Vui lòng thử lại."
        : "Không thể kết nối đến hệ thống. Vui lòng kiểm tra API Gateway.";
    password.value = "";
    password.focus();
  } finally {
    submit.disabled = false;
    username.disabled = password.disabled = false;
    submit.querySelector(".label").textContent = "Đăng nhập";
    submit.querySelector(".spinner-border").classList.add("d-none");
    submit.querySelector(".bi-arrow-right").classList.remove("d-none");
  }
};

verify();
checkGateway();
