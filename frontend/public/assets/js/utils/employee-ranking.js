export function topApprovedEmployees(employees) {
  return [...employees]
    .sort((a, b) => Number(b.approved_orders) - Number(a.approved_orders)
      || Number(a.employee_id) - Number(b.employee_id))
    .slice(0, 3);
}
