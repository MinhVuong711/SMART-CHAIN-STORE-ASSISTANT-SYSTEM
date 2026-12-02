import {getCurrentUser} from "../core/auth.js";import {getStores} from "../services/store.service.js";import * as svc from "../services/customer.service.js";import {sidebar} from "../components/sidebar.js";import {header} from "../components/header.js";import {footer} from "../components/footer.js";import {toast} from "../components/toast.js";import {reloadWithFeedback} from "../components/reload-feedback.js";
let user,stores=[],customers=[],storeId="",query="",page=1,limit=10;const app=document.querySelector("#app");const esc=x=>String(x??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));
function layout() {
  const store = stores.find((item) => String(item.id) === String(storeId));
  app.innerHTML = `<div class="app-shell">${sidebar(user)}<main class="main d-flex flex-column">${header(user, stores, storeId)}<section class="content flex-grow-1"><div class="customer-hero mb-4"><div class="text-primary small fw-semibold">QUẢN LÝ KHÁCH HÀNG</div><h1 class="h3 mb-1">Quản lý khách hàng</h1><p class="text-muted mb-2">Quản lý thông tin khách hàng theo từng cửa hàng trong hệ thống.</p><span class="badge text-bg-light border"><i class="bi bi-people me-1"></i>${store?.name || "Tất cả cửa hàng"} · <span id="customer-count">${customers.length}</span> khách hàng</span></div><div class="card"><div class="customer-toolbar"><div class="d-flex gap-2 flex-wrap"><div class="page-search"><input id="search" class="form-control" value="${esc(query)}" placeholder="Tìm tên, số điện thoại hoặc email..." aria-label="Lọc khách hàng theo tên, số điện thoại hoặc email" aria-describedby="list-filter-help"><small class="filter-help" id="list-filter-help">Trên desktop, ô tìm nhanh ở header đồng bộ từ khóa; chọn cửa hàng để giới hạn dữ liệu theo chi nhánh.</small></div>${user.role === "admin" ? `<select id="customer-store" class="form-select" aria-label="Lọc cửa hàng"><option value="">Tất cả cửa hàng</option>${stores.map((item) => `<option value="${item.id}" ${String(item.id) === String(storeId) ? "selected" : ""}>${esc(item.name)}</option>`).join("")}</select>` : ""}</div><div class="d-flex gap-2"><select id="limit" class="form-select" aria-label="Số bản ghi"><option>10</option><option>20</option><option>50</option></select><button class="btn btn-outline-primary" id="reload"><i class="bi bi-arrow-clockwise"></i> Tải lại</button><button class="btn btn-primary" id="add"><i class="bi bi-plus-lg"></i> Thêm khách hàng</button></div></div><div id="customer-list"></div></div></section>${footer()}</main></div>`;

  const searchInput = document.querySelector("#search");
  searchInput.placeholder = "Tìm mã khách hàng (ID), tên, số điện thoại hoặc email...";
  searchInput.setAttribute("aria-label", "Lọc khách hàng theo mã, tên, số điện thoại hoặc email");
  const searchHelp = document.querySelector("#list-filter-help");
  if (searchHelp) searchHelp.textContent = "Có thể tìm khách hàng theo mã ID, tên, số điện thoại hoặc email.";
  const reload = document.querySelector("#reload");
  reload.className = "btn btn-sm btn-outline-primary reload-button";
  reload.innerHTML = '<i class="bi bi-arrow-clockwise"></i><span>Tải lại</span>';
  const reloadStatus = document.createElement("span");
  reloadStatus.id = "reload-status";
  reloadStatus.className = "reload-status";
  reloadStatus.setAttribute("role", "status");
  reloadStatus.setAttribute("aria-live", "polite");
  document.querySelector(".customer-toolbar").after(reloadStatus);

  document.querySelector("#menu-toggle")?.addEventListener("click", () => {
    document.querySelector("#sidebar").classList.toggle("open");
    document.querySelector("#backdrop").classList.toggle("show");
  });

  const changeStore = (nextStoreId) => {
    storeId = nextStoreId;
    page = 1;
    if (storeId) sessionStorage.setItem("smart_chain_store_id", storeId);
    else sessionStorage.removeItem("smart_chain_store_id");
    layout();
    load();
  };
  document.querySelector("#store-select")?.addEventListener("change", (event) => changeStore(event.target.value));
  document.querySelector("#customer-store")?.addEventListener("change", (event) => changeStore(event.target.value));
  document.querySelector("#search").oninput = (event) => {
    query = event.target.value.trim().toLowerCase();
    page = 1;
    render();
  };
  document.querySelector("#limit").onchange = (event) => {
    limit = Number(event.target.value);
    page = 1;
    render();
  };
  document.querySelector("#reload").onclick = (event) => reloadWithFeedback(event.currentTarget, load, "reload-status");
  document.querySelector("#add").onclick = () => showForm();
}
function render() {
  const list = customers.filter((customer) => [customer.id, customer.name, customer.phone, customer.email]
    .some((value) => String(value || "").toLowerCase().includes(query)));
  const rows = list.slice((page - 1) * limit, page * limit);
  const total = Math.ceil(list.length / limit) || 1;
  const box = document.querySelector("#customer-list");

  box.innerHTML = rows.length
    ? `<div class="table-responsive"><table class="table customer-table align-middle"><caption class="visually-hidden">Danh sách khách hàng</caption><thead><tr><th scope="col">Khách hàng</th><th scope="col">Số điện thoại</th><th scope="col">Email</th><th scope="col">Cửa hàng</th><th scope="col" class="text-end">Thao tác</th></tr></thead><tbody>${rows.map((customer) => {
      const store = stores.find((item) => String(item.id) === String(customer.store_id));
      return `<tr><td><span class="customer-avatar">${esc(customer.name?.[0]?.toUpperCase() || "?")}</span><strong>${esc(customer.name)}</strong><div class="small text-muted">Mã khách hàng: #${customer.id}</div></td><td><a href="tel:${esc(customer.phone)}">${esc(customer.phone)}</a></td><td>${customer.email ? `<a href="mailto:${esc(customer.email)}">${esc(customer.email)}</a>` : "<span class='text-muted'>Chưa cập nhật</span>"}</td><td>${esc(store?.name || `Cửa hàng #${customer.store_id}`)}</td><td class="text-end"><button class="btn btn-sm btn-outline-primary view" data-id="${customer.id}" aria-label="Xem"><i class="bi bi-eye"></i></button><button class="btn btn-sm btn-outline-secondary edit" data-id="${customer.id}" aria-label="Sửa"><i class="bi bi-pencil"></i></button>${user.role === "admin" ? `<button class="btn btn-sm btn-outline-danger remove" data-id="${customer.id}" aria-label="Xóa"><i class="bi bi-trash"></i></button>` : ""}</td></tr>`;
    }).join("")}</tbody></table></div><div class="d-flex justify-content-between p-3 customer-pagination"><small class="text-muted">Hiển thị ${(page - 1) * limit + 1}–${Math.min(page * limit, list.length)} trong ${list.length} khách hàng</small><div class="pagination-actions"><button class="btn btn-sm btn-outline-secondary" id="prev" ${page === 1 ? "disabled" : ""}>Trang trước</button><button class="btn btn-sm btn-outline-secondary" id="next" ${page >= total ? "disabled" : ""}>Trang sau</button></div></div>`
    : `<div class="customer-empty"><i class="bi bi-people"></i><h2 class="h5 mt-3">${query ? "Không tìm thấy khách hàng phù hợp" : "Chưa có khách hàng"}</h2><p class="text-muted">${query ? "Hãy thử tên, số điện thoại hoặc email khác." : "Thêm khách hàng đầu tiên để có thể tạo và quản lý đơn hàng."}</p></div>`;

  document.querySelector("#prev")?.addEventListener("click", () => { page -= 1; render(); });
  document.querySelector("#next")?.addEventListener("click", () => { page += 1; render(); });
  document.querySelectorAll(".remove").forEach((button) => { button.onclick = () => remove(button.dataset.id); });
  document.querySelectorAll(".view").forEach((button) => { button.onclick = () => detail(button.dataset.id); });
  document.querySelectorAll(".edit").forEach((button) => {
    button.onclick = () => showForm(customers.find((customer) => String(customer.id) === button.dataset.id));
  });
}
function showForm(c={}){const admin=user.role==="admin";document.body.insertAdjacentHTML("beforeend",`<div class="modal fade" id="customer-modal" tabindex="-1"><div class="modal-dialog"><div class="modal-content"><form id="customer-form"><div class="modal-header"><h2 class="modal-title fs-5">${c.id?"Cập nhật khách hàng":"Thêm khách hàng"}</h2><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div><div class="modal-body"><div id="form-error" class="text-danger small" aria-live="polite"></div><label class="form-label" for="c-name">Tên khách hàng *</label><input id="c-name" class="form-control mb-3" value="${esc(c.name)}" required><label class="form-label" for="c-phone">Số điện thoại *</label><input id="c-phone" class="form-control mb-3" type="tel" inputmode="numeric" value="${esc(c.phone)}" required><label class="form-label" for="c-email">Email</label><input id="c-email" class="form-control mb-3" type="email" autocomplete="email" value="${esc(c.email)}">${admin?`<label class="form-label" for="c-store">Cửa hàng *</label><select id="c-store" class="form-select"><option value="">Chọn cửa hàng</option>${stores.map(s=>`<option value="${s.id}" ${String(s.id)===String(c.store_id||storeId)?"selected":""}>${esc(s.name)}</option>`).join("")}</select>`:`<div class="small text-muted">Cửa hàng: ${esc(stores.find(s=>String(s.id)===String(storeId))?.name||"Chưa được phân công")}</div>`}</div><div class="modal-footer"><button type="button" class="btn btn-light" data-bs-dismiss="modal">Hủy</button><button class="btn btn-primary">Lưu</button></div></form></div></div></div>`);const el=document.querySelector("#customer-modal"),m=new bootstrap.Modal(el);m.show();el.addEventListener("hidden.bs.modal",()=>el.remove());el.querySelector("#customer-form").onsubmit=async e=>{e.preventDefault();const name=el.querySelector("#c-name"),phone=el.querySelector("#c-phone"),email=el.querySelector("#c-email"),err=el.querySelector("#form-error");name.value=name.value.trim();phone.value=phone.value.trim();email.value=email.value.trim();if(!name.value)return err.textContent="Vui lòng nhập tên khách hàng.";if(!/^[0-9]{9,11}$/.test(phone.value))return err.textContent="Số điện thoại phải gồm từ 9 đến 11 chữ số.";if(email.value&&!/^\S+@\S+\.\S+$/.test(email.value))return err.textContent="Địa chỉ email không hợp lệ.";const payload={name:name.value,phone:phone.value,email:email.value||null};if(admin)payload.store_id=Number(el.querySelector("#c-store").value);if(admin&&!payload.store_id)return err.textContent="Vui lòng chọn cửa hàng.";try{if(c.id)await svc.updateCustomer(c.id,payload);else await svc.createCustomer(payload);m.hide();toast(c.id?"Cập nhật khách hàng thành công.":"Thêm khách hàng thành công.","success");load()}catch(x){err.textContent=x.response?.data?.error?.includes("Phone")?"Số điện thoại đã tồn tại trong cửa hàng này.":"Không thể lưu khách hàng. Vui lòng thử lại."}}}
async function detail(id){try{const c=await svc.getCustomerById(id);showForm({...c});document.querySelector("#customer-form").querySelectorAll("input,select,button:not(.btn-close)").forEach(x=>x.disabled=true)}catch{toast("Không tìm thấy khách hàng.","warning")}}
async function remove(id){const c=customers.find(x=>String(x.id)===String(id));if(!confirm(`Xóa khách hàng “${c?.name||id}” vĩnh viễn?`))return;try{await svc.deleteCustomer(id);toast("Xóa khách hàng thành công.","success");load()}catch{toast("Không thể xóa khách hàng. Vui lòng thử lại.","danger")}}
async function load() {
  const count = document.querySelector("#customer-count");
  if (location.search.includes("preview=1") || (!storeId && user.role === "staff")) {
    customers = [];
    if (count) count.textContent = "0";
    render();
    return true;
  }
  try {
    customers = await svc.getCustomers(user.role === "admin" ? storeId : undefined);
    if (count) count.textContent = String(customers.length);
    render();
    return true;
  } catch (error) {
    console.error("Customer list reload failed:", error);
    document.querySelector("#customer-list").innerHTML = '<div class="customer-empty"><h2 class="h5">Không thể tải danh sách khách hàng</h2><button class="btn btn-primary" id="retry-customers">Thử lại</button></div>';
    document.querySelector("#retry-customers").onclick = (event) => reloadWithFeedback(event.currentTarget, load, "reload-status");
    return false;
  }
}
async function init(){user=await getCurrentUser();if(!user&&!location.search.includes("preview=1")){location.replace("/login");return}if(!user)user={role:"admin",username:"Bản xem trước"};try{stores=await getStores(1,100)}catch{stores=[]}storeId=user.role==="staff"?user.store_id:(sessionStorage.getItem("smart_chain_store_id")||"");layout();load()}init();
