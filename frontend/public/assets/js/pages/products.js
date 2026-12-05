import { getCurrentUser } from "../core/auth.js";
import { getStores } from "../services/store.service.js";
import {
  createProduct,
  createCategory,
  deleteCategory,
  deleteProduct,
  getCategories,
  getProductById,
  getProducts,
  updateCategory,
  updateProduct,
} from "../services/product.service.js";
import { sidebar } from "../components/sidebar.js";
import { header } from "../components/header.js";
import { footer } from "../components/footer.js";
import { toast } from "../components/toast.js";
import { reloadWithFeedback } from "../components/reload-feedback.js";
import { money } from "../core/formatters.js";
import { getInitialStoreId, saveStoreContext } from "../utils/store-context.js";
import { addFilterClearButton, bindFilterClearButtons } from "../utils/filter-clear.js";
import { renderProductStockAlert } from "../utils/product-stock-alert.js";

let user;
let stores = [];
let products = [];
let categories = [];
let storeId;
let query = "";
let categoryFilter = "";
let sort = "new";
let page = 1;
const limit = 10;
const app = document.querySelector("#app");
const numberFormat = new Intl.NumberFormat("vi-VN");
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[char]));

function layout() {
  const store = stores.find((item) => String(item.id) === String(storeId));
  const canManage = ["admin", "manager"].includes(user.role);
  app.innerHTML = `<div class="app-shell">${sidebar(user)}<main class="main d-flex flex-column">${header(user, stores, storeId)}<section class="content flex-grow-1"><div class="products-hero mb-4"><div class="text-primary small fw-semibold">QUẢN LÝ DANH MỤC</div><h1 class="h3 mb-1">Quản lý sản phẩm</h1><p class="text-muted mb-0">${canManage ? "Quản lý danh sách sản phẩm theo cửa hàng được chọn." : "Xem sản phẩm và tồn kho tại cửa hàng được phân công."}</p><span class="badge text-bg-light border mt-3">${escapeHtml(store?.name || "Chưa chọn cửa hàng")} · <span id="product-count">${products.length}</span> sản phẩm</span></div><div class="card p-3"><div class="product-toolbar mb-3"><div class="product-filters"><div class="page-search"><input id="search" class="form-control" value="${escapeHtml(query)}" placeholder="Tìm theo tên sản phẩm..." aria-label="Lọc sản phẩm theo tên"></div><select id="category-filter" class="form-select" aria-label="Lọc theo danh mục"><option value="">Tất cả danh mục</option><option value="uncategorized">Chưa phân loại</option>${categories.map((category) => `<option value="${category.id}">${escapeHtml(category.name)}</option>`).join("")}</select><select id="sort" class="form-select" aria-label="Sắp xếp"><option value="new">Mới nhất</option><option value="az">Tên A-Z</option><option value="za">Tên Z-A</option><option value="low">Giá thấp đến cao</option><option value="high">Giá cao đến thấp</option></select></div><div class="product-toolbar-actions"><button class="btn btn-outline-primary" id="reload"><i class="bi bi-arrow-clockwise"></i> Tải lại</button>${user.role === "admin" ? '<button class="btn btn-outline-primary" id="manage-categories"><i class="bi bi-tags"></i> Danh mục</button>' : ""}${canManage ? `<button class="btn btn-primary" id="add" ${storeId ? "" : "disabled"}><i class="bi bi-plus-lg"></i> Thêm sản phẩm</button>` : ""}</div></div><div id="product-list"></div></div></section>${footer()}</main></div>`;
  const categorySelect = document.querySelector("#category-filter");
  categorySelect.options[0].value = "all";
  const categoryPlaceholder = document.createElement("option");
  categoryPlaceholder.value = "";
  categoryPlaceholder.textContent = "Danh mục";
  categoryPlaceholder.hidden = true;
  categoryPlaceholder.selected = true;
  categorySelect.prepend(categoryPlaceholder);
  addFilterClearButton(categorySelect, "product-category-filter", "danh mục");
  const sortSelect = document.querySelector("#sort");
  sortSelect.querySelector('option[value="new"]').remove();
  const sortPlaceholder = document.createElement("option");
  sortPlaceholder.value = "";
  sortPlaceholder.textContent = "Sắp xếp";
  sortPlaceholder.hidden = true;
  sortPlaceholder.selected = true;
  sortSelect.prepend(sortPlaceholder);
  sortSelect.value = sort === "new" ? "" : sort;
  addFilterClearButton(sortSelect, "product-sort-filter", "sắp xếp");
  document.querySelector("#list-filter-help")?.remove();
  document.querySelector("#search")?.removeAttribute("aria-describedby");
  const reload = document.querySelector("#reload");
  reload.className = "btn btn-sm btn-outline-primary reload-button";
  reload.innerHTML = '<i class="bi bi-arrow-clockwise"></i><span>Tải lại</span>';
  reload.disabled = !storeId;
  const reloadStatus = document.createElement("div");
  reloadStatus.id = "reload-status";
  reloadStatus.className = "reload-status mb-2";
  reloadStatus.setAttribute("role", "status");
  reloadStatus.setAttribute("aria-live", "polite");
  document.querySelector(".product-toolbar").after(reloadStatus);

  document.querySelector("#menu-toggle")?.addEventListener("click", () => {
    document.querySelector("#sidebar").classList.toggle("open");
    document.querySelector("#backdrop").classList.toggle("show");
  });
  document.querySelector("#store-select")?.addEventListener("change", (event) => {
    storeId = event.target.value;
    saveStoreContext(storeId);
    page = 1;
    layout();
    load();
  });
  document.querySelector("#search").oninput = (event) => {
    query = event.target.value.trim().toLowerCase();
    page = 1;
    render();
  };
  document.querySelector("#category-filter").value = categoryFilter;
  document.querySelector("#category-filter").onchange = (event) => {
    categoryFilter = event.target.value;
    page = 1;
    render();
  };
  document.querySelector("#sort").value = sort === "new" ? "" : sort;
  document.querySelector("#sort").onchange = (event) => {
    sort = event.target.value || "new";
    page = 1;
    render();
  };
  document.querySelector("#reload").onclick = (event) => reloadWithFeedback(event.currentTarget, load, "reload-status");
  document.querySelector("#add")?.addEventListener("click", () => showProductModal(null, "create"));
  document.querySelector("#manage-categories")?.addEventListener("click", showCategoryModal);
  bindFilterClearButtons();
}

function syncCategoryFilterOptions() {
  const select = document.querySelector("#category-filter");
  if (!select) return;
  select.innerHTML = `<option value="" hidden>Danh mục</option><option value="all">Tất cả danh mục</option><option value="uncategorized">Chưa phân loại</option>${categories.map((category) => `<option value="${category.id}">${escapeHtml(category.name)}</option>`).join("")}`;
  select.value = categoryFilter;
}

function render() {
  syncCategoryFilterOptions();
  const count = document.querySelector("#product-count");
  if (count) count.textContent = String(products.length);
  const list = products
    .filter((product) => product.name?.toLowerCase().includes(query))
    .filter((product) => !categoryFilter || categoryFilter === "all"
      || (categoryFilter === "uncategorized"
        ? product.category_id == null
        : String(product.category_id) === categoryFilter))
    .sort((a, b) => {
      if (sort === "az") return a.name.localeCompare(b.name);
      if (sort === "za") return b.name.localeCompare(a.name);
      if (sort === "low") return Number(a.price) - Number(b.price);
      if (sort === "high") return Number(b.price) - Number(a.price);
      return Number(b.id) - Number(a.id);
    });
  const total = Math.ceil(list.length / limit) || 1;
  const rows = list.slice((page - 1) * limit, page * limit);
  const box = document.querySelector("#product-list");
  const hasActiveFilter = Boolean(query || (categoryFilter && categoryFilter !== "all"));

  box.innerHTML = rows.length
    ? `<div class="table-responsive"><table class="table product-table align-middle"><thead><tr><th>Sản phẩm</th><th>Danh mục</th><th>Tồn kho</th><th>Trạng thái</th><th>Giá bán</th><th>Mô tả</th><th class="text-end">Thao tác</th></tr></thead><tbody>${rows.map((product) => `<tr><td><div class="product-name-row"><strong>${escapeHtml(product.name)}</strong>${renderProductStockAlert(product)}</div><div class="small text-muted">Mã sản phẩm: #${product.id}</div></td><td>${escapeHtml(categories.find((category) => String(category.id) === String(product.category_id))?.name || "Chưa phân loại")}</td><td>${renderStock(product)}</td><td>${Number(product.is_active) === 0 ? '<span class="badge text-bg-secondary">Ngừng bán</span>' : '<span class="badge text-bg-success">Đang bán</span>'}</td><td>${money(product.price)}</td><td class="text-muted">${escapeHtml(product.description || "Chưa có mô tả")}</td><td class="text-end">${user.role === "staff" ? "" : `<button class="btn btn-sm btn-outline-primary view" data-id="${product.id}" aria-label="Xem sản phẩm"><i class="bi bi-eye"></i></button><button class="btn btn-sm btn-outline-secondary edit" data-id="${product.id}" aria-label="Sửa sản phẩm"><i class="bi bi-pencil"></i></button><button class="btn btn-sm btn-outline-danger remove" data-id="${product.id}" aria-label="Xóa sản phẩm"><i class="bi bi-trash"></i></button>`}<button class="btn btn-sm btn-outline-primary view ${user.role === "staff" ? "" : "d-none"}" data-id="${product.id}" aria-label="Xem sản phẩm"><i class="bi bi-eye"></i></button></td></tr>`).join("")}</tbody></table></div><div class="d-flex justify-content-between product-pagination"><small class="text-muted">Hiển thị ${(page - 1) * limit + 1}–${Math.min(page * limit, list.length)} trong ${list.length} sản phẩm</small><div class="pagination-actions"><button class="btn btn-sm btn-outline-secondary" id="prev" ${page === 1 ? "disabled" : ""}>Trang trước</button><button class="btn btn-sm btn-outline-secondary" id="next" ${page >= total ? "disabled" : ""}>Trang sau</button></div></div>`
    : `<div class="product-empty"><i class="bi bi-box-seam"></i><h2 class="h5 mt-3">${hasActiveFilter ? "Không tìm thấy sản phẩm phù hợp" : "Chưa có sản phẩm"}</h2><p class="text-muted">${hasActiveFilter ? "Hãy thử từ khóa hoặc bộ lọc danh mục khác." : "Thêm sản phẩm đầu tiên để bắt đầu quản lý."}</p></div>`;

  document.querySelector("#prev")?.addEventListener("click", () => {
    page -= 1;
    render();
  });
  document.querySelector("#next")?.addEventListener("click", () => {
    page += 1;
    render();
  });
  document.querySelectorAll(".view").forEach((button) => {
    button.onclick = () => openProduct(button.dataset.id, "view");
  });
  document.querySelectorAll(".edit").forEach((button) => {
    button.onclick = () => openProduct(button.dataset.id, "edit");
  });
  document.querySelectorAll(".remove").forEach((button) => {
    button.onclick = () => removeProduct(button.dataset.id);
  });
}

function renderStock(product) {
  if (product.stock_quantity === null || product.stock_quantity === undefined) {
    return '<span class="badge text-bg-secondary">Chưa cập nhật tồn kho</span>';
  }
  const quantity = Number(product.stock_quantity);
  if (!Number.isInteger(quantity) || quantity < 0) {
    return '<span class="badge text-bg-secondary">Chưa có dữ liệu</span>';
  }
  const capacity = product.stock_capacity === null || product.stock_capacity === undefined
    ? null
    : Number(product.stock_capacity);
  const amount = `${numberFormat.format(quantity)}${Number.isInteger(capacity) && capacity >= 0 ? `/${numberFormat.format(capacity)}` : ""}`;
  return quantity > 0
    ? `<span class="badge text-bg-success">Còn hàng · ${amount}</span>`
    : `<span class="badge text-bg-danger">Hết hàng · ${amount}</span>`;
}

function showCategoryModal() {
  document.body.insertAdjacentHTML("beforeend", `<div class="modal fade" id="category-modal" tabindex="-1" aria-labelledby="category-modal-title"><div class="modal-dialog"><div class="modal-content"><div class="modal-header"><h2 class="modal-title fs-5" id="category-modal-title">Quản lý danh mục sản phẩm</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Đóng"></button></div><div class="modal-body"><div id="category-error" class="text-danger small mb-2" role="alert"></div><form id="category-create-form" class="input-group mb-3"><input id="new-category-name" class="form-control" maxlength="100" placeholder="Tên danh mục mới" aria-label="Tên danh mục mới" required><button class="btn btn-primary" type="submit">Thêm</button></form><div id="category-list"></div></div><div class="modal-footer"><button type="button" class="btn btn-light" data-bs-dismiss="modal">Đóng</button></div></div></div></div>`);
  const element = document.querySelector("#category-modal");
  const modal = new bootstrap.Modal(element);
  const errorBox = element.querySelector("#category-error");
  const list = element.querySelector("#category-list");
  const renderCategories = () => {
    list.innerHTML = categories.length
      ? categories.map((category) => `<div class="input-group mb-2"><input class="form-control" data-category-name="${category.id}" maxlength="100" value="${escapeHtml(category.name)}" aria-label="Tên danh mục ${escapeHtml(category.name)}"><button class="btn btn-outline-primary" type="button" data-category-action="save" data-category-id="${category.id}">Lưu</button><button class="btn btn-outline-danger" type="button" data-category-action="delete" data-category-id="${category.id}">Xóa</button></div>`).join("")
      : '<p class="text-muted mb-0">Chưa có danh mục nào.</p>';
  };
  renderCategories();
  modal.show();
  element.addEventListener("hidden.bs.modal", () => element.remove());

  element.querySelector("#category-create-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const nameInput = element.querySelector("#new-category-name");
    try {
      await createCategory({ name: nameInput.value.trim() });
      categories = await getCategories();
      nameInput.value = "";
      errorBox.textContent = "";
      renderCategories();
      render();
      toast("Thêm danh mục thành công.", "success");
    } catch (error) {
      errorBox.textContent = error.response?.data?.error || "Không thể thêm danh mục.";
    }
  });

  list.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-category-action]");
    if (!button) return;
    const categoryId = button.dataset.categoryId;
    try {
      if (button.dataset.categoryAction === "delete") {
        const category = categories.find((item) => String(item.id) === categoryId);
        if (!confirm(`Xóa danh mục “${category?.name || ""}”? Không thể xóa nếu còn sản phẩm sử dụng danh mục này.`)) return;
        await deleteCategory(categoryId);
        toast("Xóa danh mục thành công.", "success");
      } else {
        const name = list.querySelector(`[data-category-name="${categoryId}"]`).value.trim();
        await updateCategory(categoryId, { name });
        toast("Cập nhật danh mục thành công.", "success");
      }
      categories = await getCategories();
      errorBox.textContent = "";
      renderCategories();
      render();
    } catch (error) {
      errorBox.textContent = error.response?.data?.error || "Không thể cập nhật danh mục.";
    }
  });
}

function showProductModal(product, mode) {
  const isView = mode === "view";
  const title = mode === "create" ? "Thêm sản phẩm" : mode === "edit" ? "Cập nhật sản phẩm" : "Chi tiết sản phẩm";
  document.body.insertAdjacentHTML("beforeend", `<div class="modal fade" id="product-modal" tabindex="-1"><div class="modal-dialog"><div class="modal-content"><form id="product-form"><div class="modal-header"><h2 class="modal-title fs-5">${title}</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Đóng"></button></div><div class="modal-body"><div id="product-form-error" class="text-danger small mb-2" role="alert"></div>${product ? `<div class="small text-muted mb-3">Mã sản phẩm: ${product.id}</div>` : ""}<label class="form-label" for="product-name">Tên sản phẩm *</label><input id="product-name" class="form-control mb-3" maxlength="255" value="${escapeHtml(product?.name)}" required ${isView ? "disabled" : ""}><label class="form-label" for="product-price">Giá bán *</label><input id="product-price" class="form-control mb-3" type="number" min="0.01" step="0.01" value="${escapeHtml(product?.price)}" required ${isView ? "disabled" : ""}><label class="form-label" for="product-category">Danh mục</label><select id="product-category" class="form-select mb-3" ${isView ? "disabled" : ""}><option value="">Chưa phân loại</option>${categories.map((category) => `<option value="${category.id}" ${String(product?.category_id ?? "") === String(category.id) ? "selected" : ""}>${escapeHtml(category.name)}</option>`).join("")}</select><div class="row g-3 mb-3"><div class="col-sm-6"><label class="form-label" for="product-stock">Tồn kho hiện tại</label><input id="product-stock" class="form-control" type="number" min="0" step="1" value="${escapeHtml(product ? product.stock_quantity ?? "" : 0)}" placeholder="${product && product.stock_quantity == null ? "Chưa cập nhật" : ""}" ${!product || product.stock_quantity != null ? "required" : ""} ${isView ? "disabled" : ""}></div><div class="col-sm-6"><label class="form-label" for="product-capacity">Sức chứa tối đa (không bắt buộc)</label><input id="product-capacity" class="form-control" type="number" min="0" step="1" value="${escapeHtml(product?.stock_capacity ?? "")}" ${isView ? "disabled" : ""}></div></div><label class="form-label" for="product-active">Trạng thái kinh doanh</label><select id="product-active" class="form-select mb-3" ${isView ? "disabled" : ""}><option value="true" ${product?.is_active === undefined || Number(product.is_active) === 1 ? "selected" : ""}>Đang bán</option><option value="false" ${Number(product?.is_active) === 0 ? "selected" : ""}>Ngừng bán</option></select><label class="form-label" for="product-description">Mô tả</label><textarea id="product-description" class="form-control" rows="3" ${isView ? "disabled" : ""}>${escapeHtml(product?.description)}</textarea></div><div class="modal-footer"><button type="button" class="btn btn-light" data-bs-dismiss="modal">Đóng</button>${isView ? "" : `<button class="btn btn-primary" id="save-product">${mode === "create" ? "Tạo sản phẩm" : "Lưu thay đổi"}</button>`}</div></form></div></div></div>`);

  const element = document.querySelector("#product-modal");
  const modal = new bootstrap.Modal(element);
  modal.show();
  element.addEventListener("hidden.bs.modal", () => element.remove());
  if (isView) return;

  const stockInput = element.querySelector("#product-stock");
  const capacityInput = element.querySelector("#product-capacity");
  const saveButton = element.querySelector("#save-product");
  let saving = false;
  const stockWarning = document.createElement("div");
  stockWarning.className = "text-danger small mb-3";
  stockWarning.setAttribute("role", "alert");
  stockWarning.setAttribute("aria-live", "polite");
  stockWarning.hidden = true;
  element.querySelector(".modal-body > .row.g-3.mb-3").after(stockWarning);

  const updateStockWarning = () => {
    const stockValue = stockInput.value.trim();
    const capacityValue = capacityInput.value.trim();
    const exceedsCapacity = stockValue !== ""
      && capacityValue !== ""
      && Number(stockValue) > Number(capacityValue);
    stockWarning.hidden = !exceedsCapacity;
    stockWarning.textContent = exceedsCapacity
      ? "Tồn kho không được vượt quá sức chứa tối đa."
      : "";
    saveButton.disabled = exceedsCapacity || saving;
    return exceedsCapacity;
  };

  stockInput.addEventListener("input", updateStockWarning);
  capacityInput.addEventListener("input", updateStockWarning);
  updateStockWarning();

  element.querySelector("#product-form").onsubmit = async (event) => {
    event.preventDefault();
    const name = element.querySelector("#product-name").value.trim();
    const price = Number(element.querySelector("#product-price").value);
    const stockValue = stockInput.value.trim();
    const stockQuantity = stockValue === "" ? undefined : Number(stockValue);
    const capacityValue = capacityInput.value;
    const stockCapacity = capacityValue === "" ? null : Number(capacityValue);
    const isActive = element.querySelector("#product-active").value === "true";
    const categoryValue = element.querySelector("#product-category").value;
    const description = element.querySelector("#product-description").value.trim();
    const error = element.querySelector("#product-form-error");

    if (!name) {
      error.textContent = "Vui lòng nhập tên sản phẩm.";
      return true;
    }
    if (!Number.isFinite(price) || price <= 0) {
      error.textContent = "Giá bán phải lớn hơn 0.";
      return;
    }
    if ((stockQuantity !== undefined && (!Number.isInteger(stockQuantity) || stockQuantity < 0))
      || (stockCapacity !== null && (!Number.isInteger(stockCapacity) || stockCapacity < 0))) {
      error.textContent = "Số lượng tồn kho và sức chứa phải là số nguyên không âm.";
      return;
    }

    if (updateStockWarning()) return;

    saving = true;
    saveButton.disabled = true;
    error.textContent = "";
    try {
      const payload = {
        name,
        price,
        description: description || null,
        stock_capacity: stockCapacity,
        is_active: isActive,
        category_id: categoryValue ? Number(categoryValue) : null,
      };
      if (stockQuantity !== undefined) payload.stock_quantity = stockQuantity;
      if (mode === "create") {
        await createProduct(storeId, payload);
      } else {
        await updateProduct(storeId, product.id, payload);
      }
      modal.hide();
      toast(mode === "create" ? "Thêm sản phẩm thành công." : "Cập nhật sản phẩm thành công.", "success");
      await load();
    } catch (requestError) {
      error.textContent = requestError.response?.data?.error || "Không thể lưu sản phẩm. Vui lòng kiểm tra kết nối và thử lại.";
      saving = false;
      updateStockWarning();
    }
  };
}

async function openProduct(id, mode) {
  try {
    const product = await getProductById(storeId, id);
    showProductModal(product, mode);
  } catch (error) {
    toast(error.response?.data?.error || "Không thể tải thông tin sản phẩm.", "danger");
  }
}

async function removeProduct(id) {
  const product = products.find((item) => String(item.id) === String(id));
  if (!confirm(`Bạn có chắc muốn xóa sản phẩm “${product?.name || id}” không?`)) return;
  try {
    await deleteProduct(storeId, id);
    toast("Xóa sản phẩm thành công.", "success");
    await load();
  } catch (error) {
    toast(error.response?.data?.error || "Không thể xóa sản phẩm. Vui lòng thử lại.", "danger");
  }
}

async function load() {
  if (!storeId) {
    products = [];
    render();
    return;
  }
  try {
    const [productResult, categoryResult] = await Promise.allSettled([
      getProducts(storeId),
      getCategories(),
    ]);
    if (productResult.status === "rejected") throw productResult.reason;
    products = productResult.value;
    if (categoryResult.status === "fulfilled") {
      categories = categoryResult.value;
      if (categoryFilter && categoryFilter !== "uncategorized"
        && !categories.some((category) => String(category.id) === categoryFilter)) {
        categoryFilter = "";
      }
    } else {
      categories = [];
      console.error("Product categories could not be loaded:", categoryResult.reason);
      toast("Không thể tải danh mục sản phẩm.", "danger");
    }
    render();
    return true;
  } catch (error) {
    products = [];
    document.querySelector("#product-list").innerHTML = `<div class="product-empty"><h2 class="h5">Không thể tải danh sách sản phẩm</h2><p class="text-muted">${escapeHtml(error.response?.data?.error || "Vui lòng kiểm tra API Gateway và thử lại.")}</p><button class="btn btn-primary" id="retry-products">Thử lại</button></div>`;
    document.querySelector("#retry-products").onclick = (event) => reloadWithFeedback(event.currentTarget, load, "reload-status");
    return false;
  }
}

async function init() {
  user = await getCurrentUser();
  if (!user && location.search.includes("preview=1")) {
    user = { role: "admin", username: "Bản xem trước" };
  }
  if (!user) {
    location.replace("/login");
    return;
  }
  try {
    stores = await getStores(1, 100);
  } catch {
    stores = [];
  }
  storeId = user.role !== "admin"
    ? user.store_id
    : getInitialStoreId(user, stores);
  layout();
  load();
}

init();
