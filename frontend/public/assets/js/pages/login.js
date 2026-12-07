import api from "../core/api-client.js";
import { getToken, saveSession, clearSession } from "../core/auth.js";
import { getLoginSupportEmail } from "../services/auth.service.js";

const root = document.querySelector("#login-app");

root.innerHTML = `<div class="login-page">
  <section class="login-brand" aria-label="Smart Chain Store">
    <div class="login-brand-header">
      <span class="login-brand-mark" aria-hidden="true"><i class="bi bi-shop"></i></span>
      <span class="login-brand-label">QUẢN LÝ CHUỖI BÁN LẺ</span>
    </div>
    <div class="login-brand-content">
      <div class="login-eyebrow login-eyebrow-mobile">QUẢN LÝ CHUỖI BÁN LẺ</div>
      <h1>Smart Chain Store <span class="login-brand-title-suffix">Assistant System</span></h1>
      <p>Hệ thống quản lý chuỗi cửa hàng bán lẻ thông minh tích hợp AI hỗ trợ quyết định.</p>
    </div>
    <div class="login-network" aria-hidden="true">
      <svg viewBox="0 0 760 430" role="presentation">
        <defs>
          <radialGradient id="network-core" cx="50%" cy="35%">
            <stop offset="0" stop-color="#e2f5ee"/>
            <stop offset=".58" stop-color="#5dc7a8"/>
            <stop offset="1" stop-color="#0e8178"/>
          </radialGradient>
          <filter id="network-glow" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="7" result="blur"/>
            <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
        </defs>
        <g class="network-links">
          <path d="M380 215 145 80M380 215 90 215M380 215 165 350M380 215 615 80M380 215 670 215M380 215 595 350"/>
          <path class="network-data-flow" d="M380 215 145 80M380 215 90 215M380 215 165 350M380 215 615 80M380 215 670 215M380 215 595 350"/>
        </g>
        <g class="network-branches">
          <g transform="translate(145 80)"><circle r="31"/><text y="-1">CỬA HÀNG</text><circle class="network-dot" cx="0" cy="14" r="3"/></g>
          <g transform="translate(90 215)"><circle r="31"/><text y="-1">CỬA HÀNG</text><circle class="network-dot" cx="0" cy="14" r="3"/></g>
          <g transform="translate(165 350)"><circle r="31"/><text y="-1">CỬA HÀNG</text><circle class="network-dot" cx="0" cy="14" r="3"/></g>
          <g transform="translate(615 80)"><circle r="31"/><text y="-1">CỬA HÀNG</text><circle class="network-dot" cx="0" cy="14" r="3"/></g>
          <g transform="translate(670 215)"><circle r="31"/><text y="-1">CỬA HÀNG</text><circle class="network-dot" cx="0" cy="14" r="3"/></g>
          <g transform="translate(595 350)"><circle r="31"/><text y="-1">CỬA HÀNG</text><circle class="network-dot" cx="0" cy="14" r="3"/></g>
        </g>
        <circle class="network-core-halo" cx="380" cy="215" r="62"/>
        <circle class="network-core" cx="380" cy="215" r="37"/>
        <text class="network-core-mark" x="380" y="224">✦</text>
        <text class="network-core-label" x="380" y="276">AI CORE</text>
      </svg>
    </div>
    <div class="login-feature-pills" aria-label="Các chức năng">
      <span><i></i> Quản lý nhiều cửa hàng</span>
      <span><i></i> Doanh thu và đơn hàng</span>
      <span><i></i> Hỏi đáp với trợ lý AI</span>
    </div>
  </section>
  <section class="login-form-side">
    <a class="login-help" href="#login-help-dialog" data-login-help aria-haspopup="dialog" aria-controls="login-help-dialog"><i class="bi bi-question-circle"></i> Trợ giúp</a>
    <div class="login-card">
      <div class="login-card-heading">
        <span class="login-card-kicker">SMART CHAIN STORE</span>
        <h2>Đăng nhập</h2>
        <p class="login-welcome">Chào mừng bạn quay trở lại</p>
      </div>
      <div class="login-role-switch" role="group" aria-label="Chọn vai trò tài khoản">
        <span class="login-role-indicator" aria-hidden="true"></span>
        <button type="button" class="is-active" data-login-role="admin" aria-pressed="true">Quản trị viên</button>
        <button type="button" data-login-role="manager" aria-pressed="false">Quản lý</button>
        <button type="button" data-login-role="staff" aria-pressed="false">Nhân viên</button>
      </div>
      <p class="login-role-hint">Chọn đúng vai trò của tài khoản để tiếp tục.</p>
      <form id="login-form" autocomplete="off" novalidate>
        <div class="login-field">
          <div class="login-input-wrap">
            <i class="bi bi-person" aria-hidden="true"></i>
            <label class="login-floating-label" for="username">Tên đăng nhập</label>
            <input id="username" class="form-control" name="username" type="text" autocomplete="off" placeholder=" " required>
          </div>
          <div class="invalid-feedback" id="username-error">Vui lòng nhập tên đăng nhập.</div>
        </div>
        <div class="login-field">
          <div class="login-input-wrap">
            <i class="bi bi-lock" aria-hidden="true"></i>
            <label class="login-floating-label" for="password">Mật khẩu</label>
            <input id="password" class="form-control" name="password" type="password" autocomplete="off" placeholder=" " required>
            <button type="button" id="toggle-password" aria-label="Hiện mật khẩu"><i class="bi bi-eye"></i></button>
          </div>
          <div class="invalid-feedback" id="password-error">Vui lòng nhập mật khẩu.</div>
        </div>
        <div id="form-error" class="login-error" role="alert" aria-live="polite"></div>
        <div class="login-options">
          <label class="login-remember"><input id="remember-me" type="checkbox" checked><span>Ghi nhớ đăng nhập</span></label>
          <a href="#login-help-dialog" data-login-help aria-haspopup="dialog" aria-controls="login-help-dialog">Quên mật khẩu?</a>
        </div>
        <button class="btn btn-primary login-submit" id="submit" type="submit">
          <span class="label">Đăng nhập</span>
          <span class="spinner-border spinner-border-sm d-none" aria-hidden="true"></span>
          <i class="bi bi-arrow-right login-submit-icon" aria-hidden="true"></i>
        </button>
      </form>
      <p class="login-account-note" id="login-help" tabindex="-1"><i class="bi bi-shield-check"></i><span>Tài khoản nhân viên được cấp bởi quản trị viên.</span></p>
    </div>
    <dialog class="login-help-dialog" id="login-help-dialog" aria-labelledby="login-help-title" aria-describedby="login-help-description">
      <div class="login-help-dialog-heading">
        <span class="login-help-dialog-icon" aria-hidden="true"><i class="bi bi-question-circle"></i></span>
        <h2 id="login-help-title">Trợ giúp đăng nhập</h2>
        <button type="button" class="login-help-dialog-close" data-login-help-close aria-label="Đóng"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
      </div>
      <div class="login-help-dialog-content">
        <p id="login-help-description">Để đăng nhập, bạn hãy:</p>
        <ol>
          <li>Chọn đúng vai trò của tài khoản: Quản trị viên, Quản lý hoặc Nhân viên.</li>
          <li>Nhập tên đăng nhập và mật khẩu do quản trị viên cấp.</li>
        </ol>
        <p class="login-help-dialog-note"><i class="bi bi-envelope-at" aria-hidden="true"></i><span>Có vấn đề gì? Liên hệ Quản trị viên qua email: <a class="login-support-email" id="login-support-email" aria-live="polite">Đang tải email…</a></span></p>
      </div>
      <div class="login-help-dialog-actions">
        <button type="button" class="btn btn-primary" data-login-help-close>Đã hiểu</button>
      </div>
    </dialog>
    <footer class="login-footer">
      <span>© 2026 Smart Chain Store Assistant System</span>
      <span class="login-system-status" id="system-status" aria-live="polite"><i></i><span>Đang kiểm tra hệ thống…</span></span>
    </footer>
  </section>
</div>`;

const loginPage = document.querySelector(".login-page");
const loginCard = document.querySelector(".login-card");
const loginHelpDialog = document.querySelector("#login-help-dialog");
const loginSupportEmail = document.querySelector("#login-support-email");

getLoginSupportEmail()
  .then((email) => {
    const normalizedEmail = typeof email === "string" ? email.trim() : "";
    const emailParts = normalizedEmail.split("@");
    const localPart = emailParts[0] || "";
    const domain = emailParts[1] || "";
    const isValidEmail = emailParts.length === 2
      && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(localPart)
      && /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/.test(domain);
    if (!isValidEmail) {
      loginSupportEmail.textContent = "chưa được cập nhật";
      loginSupportEmail.classList.add("is-unavailable");
      loginSupportEmail.setAttribute("aria-label", "Email quản trị viên chưa được cập nhật");
      return;
    }
    loginSupportEmail.href = `mailto:${encodeURIComponent(localPart)}@${domain}`;
    loginSupportEmail.textContent = normalizedEmail;
  })
  .catch((error) => {
    console.error("Unable to load login support email:", error);
    loginSupportEmail.textContent = "không tải được email";
    loginSupportEmail.classList.add("is-unavailable");
    loginSupportEmail.setAttribute("aria-label", "Không tải được email hỗ trợ");
  });

document.querySelectorAll("[data-login-help]").forEach((trigger) => {
  trigger.addEventListener("click", (event) => {
    event.preventDefault();
    loginHelpDialog.showModal();
  });
});

document.querySelectorAll("[data-login-help-close]").forEach((button) => {
  button.addEventListener("click", () => loginHelpDialog.close());
});

loginHelpDialog.addEventListener("click", (event) => {
  if (event.target === loginHelpDialog) loginHelpDialog.close();
});

loginHelpDialog.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    loginHelpDialog.close();
  }
});

if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
  loginPage.addEventListener("pointermove", (event) => {
    loginPage.style.setProperty("--pointer-x", `${event.clientX}px`);
    loginPage.style.setProperty("--pointer-y", `${event.clientY}px`);
  });
}

const roleSwitch = document.querySelector(".login-role-switch");
let selectedRole = roleSwitch.querySelector("[aria-pressed='true']").dataset.loginRole;

document.querySelectorAll("[data-login-role]").forEach((button) => {
  button.addEventListener("click", () => {
    selectedRole = button.dataset.loginRole;
    roleSwitch.classList.toggle("is-manager", selectedRole === "manager");
    roleSwitch.classList.toggle("is-staff", selectedRole === "staff");
    document.querySelectorAll("[data-login-role]").forEach((option) => {
      const selected = option === button;
      option.classList.toggle("is-active", selected);
      option.setAttribute("aria-pressed", String(selected));
    });
  });
});

function syncFloatingLabel(input) {
  input.closest(".login-input-wrap").classList.toggle("has-value", Boolean(input.value));
}

["#username", "#password"].forEach((selector) => {
  const input = document.querySelector(selector);
  input.addEventListener("input", () => syncFloatingLabel(input));
  input.addEventListener("change", () => syncFloatingLabel(input));
  syncFloatingLabel(input);
});

function shakeLoginCard() {
  loginCard.classList.remove("is-shaking");
  void loginCard.offsetWidth;
  loginCard.classList.add("is-shaking");
}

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
    shakeLoginCard();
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
    const actualRole = me.data.user?.role;
    if (actualRole !== selectedRole) {
      error.textContent = "Tên đăng nhập hoặc mật khẩu không đúng.";
      password.value = "";
      syncFloatingLabel(password);
      password.focus();
      shakeLoginCard();
      return;
    }
    saveSession(data.token, me.data.user, username.value, document.querySelector("#remember-me").checked);
    submit.classList.add("is-success");
    submit.querySelector(".label").textContent = "Đăng nhập thành công";
    submit.querySelector(".login-submit-icon").className = "bi bi-check2 login-submit-icon";
    await new Promise((resolve) => window.setTimeout(resolve, 350));
    location.replace("/");
  } catch (requestError) {
    clearSession();
    error.textContent = requestError.response?.status === 401
      ? "Tên đăng nhập hoặc mật khẩu không đúng."
      : requestError.response
        ? "Đăng nhập không thành công. Vui lòng thử lại."
        : "Không thể kết nối đến hệ thống. Vui lòng kiểm tra API Gateway.";
    password.value = "";
    syncFloatingLabel(password);
    password.focus();
    shakeLoginCard();
  } finally {
    submit.disabled = false;
    username.disabled = password.disabled = false;
    submit.classList.remove("is-success");
    submit.querySelector(".label").textContent = "Đăng nhập";
    submit.querySelector(".spinner-border").classList.add("d-none");
    submit.querySelector(".login-submit-icon").className = "bi bi-arrow-right login-submit-icon";
  }
};

verify();
checkGateway();
