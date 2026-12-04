export function toast(text, type = "info") {
  const element = document.createElement("div");
  element.className = `toast show align-items-center text-bg-${type} border-0`;
  element.setAttribute("role", "status");
  element.innerHTML = `<div class="d-flex"><div class="toast-body">${text}</div><button class="btn-close btn-close-white me-2 m-auto" aria-label="Đóng"></button></div>`;
  let container = document.querySelector("#toast-container");
  if (!container) {
    container = document.createElement("div");
    container.id = "toast-container";
    container.className = "toast-container position-fixed bottom-0 end-0 p-3";
    document.body.append(container);
  }
  container.append(element);
  element.querySelector("button").onclick = () => element.remove();
  setTimeout(() => element.remove(), 4000);
}
