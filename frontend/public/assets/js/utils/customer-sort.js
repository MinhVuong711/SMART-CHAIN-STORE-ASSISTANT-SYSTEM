function customerName(customer) {
  return String(customer.name || "");
}

function compareCustomerNames(left, right) {
  return customerName(left).localeCompare(customerName(right), "vi", { sensitivity: "base" })
    || Number(left.id) - Number(right.id);
}

export function sortCustomers(customers, sortOrder, purchaseQuantities = new Map()) {
  const sorted = [...customers];
  if (sortOrder === "name-asc") return sorted.sort(compareCustomerNames);
  if (sortOrder === "name-desc") return sorted.sort((left, right) => compareCustomerNames(right, left));
  if (sortOrder === "purchases" || sortOrder === "purchases-asc") {
    const direction = sortOrder === "purchases" ? -1 : 1;
    return sorted.sort((left, right) => (
      ((Number(purchaseQuantities.get(String(left.id))) || 0)
      - (Number(purchaseQuantities.get(String(right.id))) || 0)) * direction
    ) || compareCustomerNames(left, right));
  }
  return sorted;
}
