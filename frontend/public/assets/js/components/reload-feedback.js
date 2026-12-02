function findCurrentButton(id, originalButton) {
  return originalButton.isConnected ? originalButton : document.getElementById(id);
}

export async function reloadWithFeedback(button, refresh, statusId) {
  if (!button || button.dataset.reloading === "true") return false;

  const buttonId = button.id;
  const idleMarkup = button.innerHTML;
  const status = document.getElementById(statusId);
  button.dataset.reloading = "true";
  button.disabled = true;
  button.setAttribute("aria-busy", "true");
  button.innerHTML = '<span class="spinner-border spinner-border-sm" aria-hidden="true"></span><span>Đang tải...</span>';
  if (status) status.textContent = "Đang tải dữ liệu...";

  let succeeded = false;
  try {
    succeeded = (await refresh()) !== false;
  } catch (error) {
    console.error("Reload action failed:", error);
  }

  const currentButton = findCurrentButton(buttonId, button);
  if (status) {
    status.textContent = succeeded
      ? `Đã cập nhật lúc ${new Date().toLocaleTimeString("vi-VN")}`
      : "Tải dữ liệu thất bại. Hãy thử lại.";
  }
  if (currentButton) {
    currentButton.disabled = true;
    currentButton.dataset.reloading = "true";
    currentButton.setAttribute("aria-busy", "true");
    currentButton.innerHTML = succeeded
      ? '<i class="bi bi-check2" aria-hidden="true"></i><span>Đã cập nhật</span>'
      : '<i class="bi bi-exclamation-circle" aria-hidden="true"></i><span>Thử lại</span>';
    currentButton.classList.toggle("reload-button-error", !succeeded);
  }

  await new Promise((resolve) => window.setTimeout(resolve, succeeded ? 1000 : 1400));
  const finalButton = findCurrentButton(buttonId, button);
  if (finalButton) {
    finalButton.innerHTML = idleMarkup;
    finalButton.disabled = false;
    delete finalButton.dataset.reloading;
    finalButton.removeAttribute("aria-busy");
    finalButton.classList.remove("reload-button-error");
  }
  return succeeded;
}
