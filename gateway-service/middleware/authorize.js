const jwt = require("jsonwebtoken");

const SECRET = process.env.JWT_SECRET;

if (!SECRET) {
  throw new Error("JWT_SECRET is missing");
}

function deny(res, status, message) {
  return res.status(status).json({ error: message });
}

function guard(allowedRoles) {
  return (req, res, next) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      return deny(res, 401, "Authentication required");
    }

    try {
      req.user = jwt.verify(header.slice(7), SECRET);
    } catch (error) {
      return deny(res, 401, "Invalid token");
    }

    if (!allowedRoles.includes(req.user.role)) {
      return deny(res, 403, "Forbidden");
    }
    return next();
  };
}

function authorize(service) {
  return (req, res, next) => {
    const method = req.method.toUpperCase();
    const path = req.path.replace(/\/+$/, "") || "/";
    let roles = null;

    if (service === "auth") {
      if ((method === "POST" && path === "/login")
        || (method === "GET" && path === "/support-contact")) {
        return next();
      }
      if (method === "POST" && path === "/register") roles = ["admin"];
      else if (method === "GET" && path === "/employees") roles = ["admin", "manager"];
      else if (method === "GET" && /^\/employees\/\d+$/.test(path)) roles = ["admin", "manager", "staff"];
      else if (method === "PATCH" && /^\/employees\/\d+$/.test(path)) roles = ["admin", "manager"];
      else if (["GET", "PUT"].includes(method) && /^\/employees\/\d+\/approval-pin$/.test(path)) roles = ["admin", "manager"];
      else if (method === "POST" && /^\/employees\/\d+\/approval-pin\/reveal$/.test(path)) roles = ["admin", "manager"];
      else if (method === "GET" && path === "/staff-counts") roles = ["admin", "manager"];
      else if (method === "GET" && /^\/stores\/\d+\/staff$/.test(path)) roles = ["admin", "manager"];
      else if (method === "GET" && /^\/stores\/\d+\/managers$/.test(path)) roles = ["admin", "manager", "staff"];
      else if (method === "GET" && /^\/stores\/\d+\/order-creators$/.test(path)) roles = ["admin", "manager", "staff"];
      else if (method === "GET" && ["/me", "/profile"].includes(path)) roles = ["admin", "manager", "staff"];
      else if (["PATCH", "PUT"].includes(method) && ["/profile", "/change-password"].includes(path)) roles = ["admin", "manager", "staff"];
      else if (method === "POST" && path === "/accounts") roles = ["admin", "manager"];
      else if (["PATCH", "PUT", "DELETE"].includes(method) && /^\/accounts\/\d+$/.test(path)) roles = ["admin", "manager"];
    } else if (service === "stores") {
      if (method === "GET" && path === "/") roles = ["admin"];
      else if (method === "GET" && /^\/\d+$/.test(path)) roles = ["admin", "manager", "staff"];
      else if (method === "POST" || method === "DELETE") roles = ["admin"];
      else if (method === "PUT") roles = ["admin", "manager"];
    } else if (service === "products") {
      const isCategoryRoute = path === "/categories"
        || path.startsWith("/categories/")
        || path === "/products/categories"
        || path.startsWith("/products/categories/");
      if (isCategoryRoute) {
        if (method === "GET") roles = ["admin", "manager", "staff"];
        else if (["POST", "PUT", "DELETE"].includes(method)) roles = ["admin"];
      } else if (method === "GET") roles = ["admin", "manager", "staff"];
      else if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) roles = ["admin", "manager"];
    } else if (service === "customers") {
      if (method === "GET" || method === "POST") roles = ["admin", "manager", "staff"];
      else if (["PUT", "PATCH", "DELETE"].includes(method)) roles = ["admin", "manager"];
    } else if (service === "orders") {
      if (path === "/daily-reports" || path.startsWith("/daily-reports/")) {
        // Báo cáo chốt ca: quản lý lập/gửi, Admin duyệt/đánh giá/từ chối; nhân viên không truy cập.
        const sub = path.slice("/daily-reports".length) || "/";
        if (method === "GET") roles = ["admin", "manager"];
        else if (method === "POST" && sub === "/") roles = ["manager"];
        else if (method === "PATCH" && /^\/\d+\/(approve|reject|rate)$/.test(sub)) roles = ["admin"];
        else if (method === "PATCH" && (/^\/notifications\/\d+\/read$/.test(sub) || sub === "/notifications/read-all")) roles = ["manager"];
      } else if (method === "PATCH" && /^\/\d+\/complete$/.test(path)) roles = ["admin", "manager", "staff"];
      else if (method === "PATCH" && /^\/\d+\/approve-pin$/.test(path)) roles = ["staff"];
      else if (method === "POST") roles = ["admin", "manager", "staff"];
      else if (method === "GET" && path === "/aggregate/customer-purchases") roles = ["admin", "manager", "staff"];
      else if (method === "GET" && path === "/aggregate/product-sales") roles = ["admin", "manager", "staff"];
      else if (method === "GET" && path.startsWith("/aggregate/")) roles = ["admin", "manager"];
      else if (method === "GET") roles = ["admin", "manager", "staff"];
      else if (["PUT", "PATCH", "DELETE"].includes(method)) roles = ["admin", "manager"];
    } else if (service === "analytics") {
      roles = method === "GET" && path === "/top-products"
        ? ["admin", "manager", "staff"]
        : ["admin", "manager"];
    } else if (service === "ai") {
      if (method === "POST" && path === "/experiment/generate") roles = ["admin"];
      else roles = ["admin", "manager"];
    }

    if (!roles) return deny(res, 403, "Forbidden");
    return guard(roles)(req, res, next);
  };
}

module.exports = authorize;
