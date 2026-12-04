function normalizedRole(role) {
  return String(role || "").toLowerCase();
}

function isAdmin(user) {
  return normalizedRole(user?.role) === "admin";
}

function isManager(user) {
  return normalizedRole(user?.role) === "manager";
}

function effectiveStore(user, requestedStore) {
  if (isAdmin(user)) {
    return requestedStore === undefined || requestedStore === null || requestedStore === ""
      ? null
      : Number(requestedStore);
  }
  const storeId = Number(user?.store_id);
  return Number.isInteger(storeId) && storeId > 0 ? storeId : null;
}

function canAccessStore(user, requestedStore) {
  if (isAdmin(user)) return true;
  const requested = Number(requestedStore);
  return Number.isInteger(requested) && requested === Number(user?.store_id);
}

function assertStoreAccess(user, requestedStore) {
  if (!canAccessStore(user, requestedStore)) {
    const error = new Error("Forbidden: wrong store");
    error.statusCode = 403;
    throw error;
  }
}

module.exports = {
  normalizedRole,
  isAdmin,
  isManager,
  effectiveStore,
  canAccessStore,
  assertStoreAccess,
};
