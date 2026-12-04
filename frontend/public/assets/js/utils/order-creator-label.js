export function orderCreatorFilterLabel(creator) {
  const role = String(creator.role || "").toLowerCase();
  const name = creator.full_name?.trim() || creator.username;
  if (role === "admin") return `${name} - Admin`;
  if (role === "manager") return `${name} - Manager`;
  if (role === "staff") return name;
  return null;
}
