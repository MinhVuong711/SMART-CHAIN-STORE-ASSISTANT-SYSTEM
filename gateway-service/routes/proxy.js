const { createProxyMiddleware } = require("http-proxy-middleware");
const authorize = require("../middleware/authorize");

module.exports = (app) => {
  // AUTH — giữ nguyên vì auth service mount tại /auth
  app.use(
    "/auth",
    authorize("auth"),
    createProxyMiddleware({
      target: process.env.AUTH_SERVICE,
      changeOrigin: true,
      pathRewrite: { "^/": "/auth/" }, // ✅
    }),
  );

  // PRODUCTS — strip /products vì mount tại /
  app.use(
    "/products",
    authorize("products"),
    createProxyMiddleware({
      target: process.env.PRODUCT_SERVICE,
      changeOrigin: true,
      pathRewrite: { "^/products": "" }, // ✅
    }),
  );

  // ORDERS — strip /orders vì mount tại /orders
  app.use(
    "/orders",
    authorize("orders"),
    createProxyMiddleware({
      target: process.env.ORDER_SERVICE,
      changeOrigin: true,
      pathRewrite: { "^/": "/orders/" }, // ✅
    }),
  );

  // CUSTOMERS — strip /customers vì mount tại /customers
  app.use(
    "/customers",
    authorize("customers"),
    createProxyMiddleware({
      target: process.env.CUSTOMER_SERVICE,
      changeOrigin: true,
      pathRewrite: { "^/": "/customers/" }, // ✅
    }),
  );

  app.use(
    "/stores",
    authorize("stores"),
    createProxyMiddleware({
      target: process.env.STORE_SERVICE,
      changeOrigin: true,
      pathRewrite: { "^/": "/stores/" }, // ✅ giữ lại /stores/
    }),
  );

  app.use(
    "/analytics",
    authorize("analytics"),
    createProxyMiddleware({
      target: process.env.ANALYTICS_SERVICE,
      changeOrigin: true,
      pathRewrite: { "^/": "/analytics/" },
    }),
  );

  app.use(
    "/ai",
    authorize("ai"),
    createProxyMiddleware({
      target: process.env.AI_SERVICE,
      changeOrigin: true,
      pathRewrite: { "^/": "/ai/" },
    }),
  );
};
