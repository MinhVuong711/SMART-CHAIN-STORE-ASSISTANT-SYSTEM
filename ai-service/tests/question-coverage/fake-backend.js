// In-memory stand-in for the business APIs, using the real response shapes.
const axios = require("axios");

const BASE = "http://fake";
for (const name of ["ORDER", "PRODUCT", "CUSTOMER", "ANALYTICS", "STORE", "AUTH"]) process.env[`${name}_SERVICE_URL`] = `${BASE}/${name.toLowerCase()}`;
process.env.LLM_PROVIDER = "local";
process.env.LOCAL_LLM_MODEL = "unavailable-in-coverage-run";

const day = 86400000;
const orders = [];
let n = 0;
for (let t = Date.UTC(2010, 11, 1), i = 0; t <= Date.UTC(2011, 11, 9); t += day, i += 1) {
  const date = new Date(t).toISOString().slice(0, 10);
  for (let k = 0; k < 2 + (i % 4); k += 1) {
    n += 1;
    const status = n % 97 === 0 ? "cancelled" : n % 53 === 0 ? "pending" : n % 61 === 0 ? "pending_approval" : "completed";
    orders.push({ id: n, date, total_price: 100 + ((n * 37) % 900), status, customer_id: 1 + (n % 7), store_id: 1 });
  }
}
const products = [
  { id: 1, name: "Sữa tươi", price: 32000, stock_quantity: 120, stock_capacity: 200, is_active: 1, category_id: 1, sold: 900 },
  { id: 2, name: "Bánh quy", price: 18000, stock_quantity: 0, stock_capacity: 100, is_active: 1, category_id: 2, sold: 700 },
  { id: 3, name: "Cà phê rang", price: 145000, stock_quantity: 4, stock_capacity: 50, is_active: 1, category_id: 3, sold: 400 },
  { id: 4, name: "Nước suối", price: 6000, stock_quantity: 300, stock_capacity: 400, is_active: 1, category_id: 3, sold: 1200 },
  { id: 5, name: "Mật ong", price: 210000, stock_quantity: 9, stock_capacity: 40, is_active: 1, category_id: 1, sold: 30 },
  { id: 6, name: "Kẹo dẻo", price: 15000, stock_quantity: null, stock_capacity: null, is_active: 0, category_id: 2, sold: 0 },
];
const categories = [{ id: 1, name: "Thực phẩm tươi" }, { id: 2, name: "Bánh kẹo" }, { id: 3, name: "Đồ uống" }];
const stores = [{ id: 1, name: "Chi nhánh Quận 1" }, { id: 2, name: "Chi nhánh Thủ Đức" }, { id: 3, name: "Chi nhánh Gò Vấp" }];

const inRange = (date, p) => (!p.get("month") || date.startsWith(p.get("month"))) && (!p.get("from") || date >= p.get("from")) && (!p.get("to") || date <= p.get("to"));
const live = (p) => orders.filter((o) => o.status !== "cancelled" && inRange(o.date, p));
const sum = (rows) => rows.reduce((s, o) => s + o.total_price, 0);
const scale = (storeId) => Number(storeId || 1);
function summary(p) {
  const k = scale(p.get("store_id"));
  const rows = live(p);
  const status_counts = {};
  for (const o of orders.filter((x) => inRange(x.date, p))) status_counts[o.status] = (status_counts[o.status] || 0) + k;
  const byDate = new Map();
  for (const o of rows) { const d = byDate.get(o.date) || { date: o.date, order_count: 0, revenue: 0 }; d.order_count += k; d.revenue += o.total_price * k; byDate.set(o.date, d); }
  const daily_revenue = [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date)).map((d) => ({ ...d, total_orders: d.order_count, total_revenue: d.revenue }));
  return { total_orders: rows.length * k, total_revenue: sum(rows) * k, today_orders: 0, today_revenue: 0, status_counts, daily_revenue, latest_data_date: daily_revenue[0]?.date || null, first_order_date: daily_revenue.at(-1)?.date || null };
}
const sales = () => products.filter((x) => x.sold).map((x) => ({ product_id: x.id, total_quantity: x.sold, total_revenue: x.sold * x.price }));
const topProducts = (limit) => sales().sort((a, b) => b.total_quantity - a.total_quantity).slice(0, limit).map((s) => ({ ...s, name: products.find((x) => x.id === s.product_id).name }));

const calls = [];
axios.get = async (url) => {
  const u = new URL(url);
  const p = u.searchParams;
  const route = u.pathname.slice(1);
  calls.push(route + u.search);
  const ok = (data) => ({ status: 200, data });
  if (route === "analytics/analytics/summary") return ok({ ...summary(p), total_products: products.length, top_products: topProducts(5), cause_analysis_evidence: { status_counts: summary(p).status_counts, daily_revenue: summary(p).daily_revenue } });
  if (route === "analytics/analytics/revenue") return ok({ total_orders: summary(p).total_orders, total_revenue: summary(p).total_revenue });
  if (route === "analytics/analytics/revenue/daily") return ok(summary(p).daily_revenue);
  if (route === "analytics/analytics/top-products") return ok({ top_products: topProducts(Number(p.get("limit") || 5)) });
  if (route === "analytics/analytics/top-customers") return ok({ top_customers: [{ rank: 1, customer_id: 3, name: "Nguyễn Văn Bí Mật", completed_orders: 41, total_spent: 98765 }, { rank: 2, customer_id: 5, name: "Trần Thị Kín", completed_orders: 33, total_spent: 76543 }] });
  if (route === "analytics/analytics/employee-performance") return ok({ employees: [{ employee_id: 11, name: "Lê Hoa", approved_orders: 88 }, { employee_id: 12, name: "Phạm Nam", approved_orders: 54 }] });
  if (route === "order/orders/aggregate/summary") return ok(summary(p));
  if (route === "order/orders/aggregate/product-sales") return ok({ product_sales: sales() });
  if (route === "order/orders/aggregate/new-customers") return ok({ new_customer_count: 17 });
  if (route === "order/orders") return ok(orders.filter((o) => o.status === (p.get("status") || o.status) && inRange(o.date, p)).map((o) => ({ ...o, created_at: `${o.date}T03:00:00.000Z` })));
  if (route === "customer/customers") return ok(Array.from({ length: 10 }, (_, i) => ({ id: i + 1, name: "Khách Bí Mật", phone: "0900000000", customer_type: i < 4 ? "vip" : "regular", store_id: 1 })));
  if (/^order\/orders\/customers\/\d+\/history$/.test(route)) { const id = Number(route.split("/")[3]); return ok({ history: orders.filter((o) => o.customer_id === id) }); }
  if (/^order\/orders\/\d+\/details$/.test(route)) {
    const found = orders.find((o) => o.id === Number(route.split("/")[2]));
    if (!found) throw Object.assign(new Error("not found"), { response: { status: 404 } });
    return ok({ order: { ...found, created_at: `${found.date}T03:00:00.000Z` }, items: [{ product_id: 3, quantity: 2 }, ...(Number(route.split("/")[2]) % 2 ? [{ product_id: 4, quantity: 1 }] : [])] });
  }
  if (route === "order/orders/recent") return ok(orders.slice(-Number(p.get("limit") || 5)).reverse().map((o) => ({ ...o, created_at: `${o.date}T03:00:00.000Z` })));
  if (route === "customer/customers/aggregate/counts") return ok({ customer_count: 52 * scale(p.get("store_id")), customer_type_counts: { regular: 48 * scale(p.get("store_id")), vip: 4 * scale(p.get("store_id")) } });
  if (/^product\/\d+\/products$/.test(route)) return ok(products.map(({ sold, ...x }) => x));
  if (route === "product/categories") return ok(categories);
  if (route === "store/stores") return ok(stores);
  if (/^store\/stores\/\d+$/.test(route)) return ok({ ...stores.find((s) => String(s.id) === route.split("/").pop()), address: "12 Lê Lợi", phone: "02838000000" });
  if (route === "auth/auth/staff-counts") return ok([{ store_id: 1, staff_count: 6 }, { store_id: 2, staff_count: 9 }, { store_id: 3, staff_count: 5 }]);
  throw Object.assign(new Error(`unknown route ${route}`), { response: { status: 404 } });
};
axios.post = async () => { throw Object.assign(new Error("no model in coverage run"), { code: "ECONNREFUSED" }); };

module.exports = { orders, products, summary, calls };
