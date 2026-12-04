export async function fetchRecentOrderCustomerDetails(orders, fetchCustomerById) {
  const customerIds = [...new Set(orders
    .filter((order) => order.customer_id != null && (!order.customer_name || !order.customer_type))
    .map((order) => String(order.customer_id))
    .filter((id) => /^\d+$/.test(id) && Number(id) > 0))];
  const results = await Promise.allSettled(
    customerIds.map((id) => fetchCustomerById(Number(id))),
  );
  const customers = new Map();
  const failures = [];

  results.forEach((result, index) => {
    const customerId = customerIds[index];
    if (result.status === "rejected") {
      failures.push({ customerId, reason: result.reason });
    } else if (result.value?.name || result.value?.customer_type) {
      customers.set(customerId, {
        name: result.value.name ? String(result.value.name) : "",
        customerType: String(result.value.customer_type || "").toLowerCase(),
      });
    } else {
      failures.push({
        customerId,
        reason: new Error("Customer response did not contain customer details"),
      });
    }
  });

  return { customers, failures };
}
