function datesForLastSevenDays(todayDate) {
  const [year, month, day] = todayDate.split("-").map(Number);
  return Array.from({ length: 7 }, (_, index) =>
    new Date(Date.UTC(year, month - 1, day - 6 + index)).toISOString().slice(0, 10));
}

export function aggregateBranchData(branchResults, { includeSummary = true } = {}) {
  const totals = {
    total_revenue: 0,
    total_orders: 0,
    today_revenue: 0,
    today_orders: 0,
    total_products: 0,
  };
  const dailyByDate = new Map();
  const productsById = new Map();
  const orders = [];
  const summaryFailures = [];
  const topProductFailures = [];
  const orderFailures = [];
  let todayDate;

  for (const { storeId, summaryResult, topProductsResult, ordersResult } of branchResults) {
    if (includeSummary) {
      if (summaryResult.status === "fulfilled") {
        const branchSummary = summaryResult.value;
        todayDate = todayDate || branchSummary.today_date;
        totals.total_revenue += Number(branchSummary.total_revenue) || 0;
        totals.total_orders += Number(branchSummary.total_orders) || 0;
        totals.today_revenue += Number(branchSummary.today_revenue) || 0;
        totals.today_orders += Number(branchSummary.today_orders) || 0;
        totals.total_products += Number(branchSummary.total_products) || 0;

        for (const product of branchSummary.top_products || []) {
          const key = String(product.product_id);
          const current = productsById.get(key) || {
            product_id: product.product_id,
            name: product.name,
            total_quantity: 0,
            total_revenue: 0,
          };
          current.total_quantity += Number(product.total_quantity) || 0;
          current.total_revenue += Number(product.total_revenue) || 0;
          productsById.set(key, current);
        }
      } else {
        summaryFailures.push(storeId);
      }
    } else if (topProductsResult) {
      if (topProductsResult.status === "fulfilled") {
        for (const product of topProductsResult.value.top_products || []) {
          const key = String(product.product_id);
          productsById.set(key, {
            product_id: product.product_id,
            name: product.name,
            total_quantity: Number(product.total_quantity) || 0,
            total_revenue: Number(product.total_revenue) || 0,
          });
        }
      } else {
        topProductFailures.push(storeId);
      }
    }

    if (ordersResult.status === "fulfilled") {
      orders.push(...ordersResult.value);
    } else {
      orderFailures.push(storeId);
    }
  }

  const dateParts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const reportDate = todayDate || `${dateParts.find((part) => part.type === "year").value}-${dateParts.find((part) => part.type === "month").value}-${dateParts.find((part) => part.type === "day").value}`;
  const lastSevenDays = datesForLastSevenDays(reportDate);
  const hasTopProductRequests = branchResults.some(({ topProductsResult }) => Boolean(topProductsResult));
  for (const date of lastSevenDays) {
    dailyByDate.set(date, { date, total_revenue: 0, total_orders: 0 });
  }

  if (includeSummary && !summaryFailures.length) {
    for (const { summaryResult } of branchResults) {
      const dailyRows = summaryResult.value.cause_analysis_evidence?.daily_revenue || [];
      for (const row of dailyRows) {
        const daily = dailyByDate.get(String(row.date).slice(0, 10));
        if (!daily) continue;
        daily.total_revenue += Number(row.revenue) || 0;
        daily.total_orders += Number(row.order_count) || 0;
      }
    }
  }

  return {
    summary: !includeSummary || summaryFailures.length ? null : totals,
    summaryComplete: includeSummary && summaryFailures.length === 0,
    daily: !includeSummary || summaryFailures.length ? [] : [...dailyByDate.values()],
    topProductsComplete: includeSummary
      ? summaryFailures.length === 0
      : !hasTopProductRequests || topProductFailures.length === 0,
    topProductsFailedStoreIds: topProductFailures,
    top: {
      top_products: (includeSummary ? !summaryFailures.length : !topProductFailures.length)
        ? [...productsById.values()]
          .sort((a, b) => b.total_quantity - a.total_quantity)
          .slice(0, 5)
        : [],
    },
    orders: orderFailures.length ? [] : orders
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, 5),
    ordersComplete: orderFailures.length === 0,
    failedStoreIds: [...new Set([...(includeSummary ? summaryFailures : []), ...orderFailures])],
  };
}
