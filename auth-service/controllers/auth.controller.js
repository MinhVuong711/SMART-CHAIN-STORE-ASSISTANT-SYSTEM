const authService = require("../services/auth.service");

// REGISTER
exports.register = async (req, res) => {
  try {
    const { username, password, store_id, role = "staff" } = req.body;

    // validate required
    if (!username || !password || store_id === undefined) {
      return res.status(400).json({
        error: "username, password, store_id are required",
      });
    }

    // validate format store_id
    if (!Number.isInteger(Number(store_id)) || Number(store_id) <= 0) {
      return res.status(400).json({
        error: "Invalid store_id",
      });
    }

    const result = await authService.register({
      actor: req.user,
      username,
      password,
      store_id: store_id === undefined ? req.user.store_id : Number(store_id),
      role,
    });

    res.status(201).json(result);
  } catch (err) {
    res.status(err.statusCode || 400).json({ error: err.message });
  }
};

exports.createAccount = async (req, res) => {
  try {
    const result = await authService.createAccount(req.user, req.body || {});
    return res.status(201).json(result);
  } catch (err) {
    return res.status(err.statusCode || 400).json({ error: err.message });
  }
};

exports.updateAccount = async (req, res) => {
  const accountId = Number(req.params.account_id);
  if (!Number.isInteger(accountId) || accountId <= 0) {
    return res.status(400).json({ error: "Invalid account_id" });
  }
  const fields = req.body || {};
  const allowedFields = new Set(["username", "role", "store_id", "is_active"]);
  if (Object.keys(fields).some((field) => !allowedFields.has(field))) {
    return res.status(400).json({ error: "Request contains unsupported account fields" });
  }
  if (fields.username !== undefined
    && (typeof fields.username !== "string" || !fields.username.trim() || fields.username.trim().length > 255)) {
    return res.status(400).json({ error: "Invalid username" });
  }
  if (fields.role !== undefined && !["staff", "manager"].includes(fields.role)) {
    return res.status(400).json({ error: "role must be staff or manager" });
  }
  if (fields.store_id !== undefined && (!Number.isInteger(Number(fields.store_id)) || Number(fields.store_id) <= 0)) {
    return res.status(400).json({ error: "Invalid store_id" });
  }
  if (fields.is_active !== undefined && typeof fields.is_active !== "boolean" && fields.is_active !== 0 && fields.is_active !== 1) {
    return res.status(400).json({ error: "is_active must be a boolean" });
  }
  if (typeof fields.username === "string") fields.username = fields.username.trim();
  if (fields.store_id !== undefined) fields.store_id = Number(fields.store_id);
  if (fields.is_active !== undefined) fields.is_active = Number(Boolean(fields.is_active));

  try {
    const updated = await authService.updateAccount(req.user, accountId, fields);
    if (!updated) return res.status(404).json({ error: "Account not found" });
    return res.json({ message: "Account updated" });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message || "Unable to update account" });
  }
};

exports.deleteAccount = async (req, res) => {
  const accountId = Number(req.params.account_id);
  if (!Number.isInteger(accountId) || accountId <= 0) {
    return res.status(400).json({ error: "Invalid account_id" });
  }
  try {
    const deleted = await authService.deleteAccount(req.user, accountId);
    if (!deleted) return res.status(404).json({ error: "Account not found" });
    return res.json({ message: "Account deleted" });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message || "Unable to delete account" });
  }
};

// LOGIN
exports.login = async (req, res) => {
  try {
    const { username, password } = req.body;

    // 🔥 thêm validate nhẹ (thiếu là fail sớm)
    if (!username || !password) {
      return res.status(400).json({
        error: "username and password are required",
      });
    }

    const result = await authService.login({ username, password });

    res.json(result);
  } catch (err) {
    res.status(err.statusCode || 401).json({ error: err.message });
  }
};

exports.getStaffCounts = async (req, res) => {
  try {
    const counts = await authService.getStaffCounts(req.user);
    res.json(counts);
  } catch (err) {
    console.error("getStaffCounts error:", err.message);
    res.status(500).json({ error: "Unable to load staff counts" });
  }
};

exports.getStoreStaff = async (req, res) => {
  const storeId = Number(req.params.store_id);
  if (!Number.isInteger(storeId) || storeId <= 0) {
    return res.status(400).json({ error: "Invalid store_id" });
  }
  try {
    const staff = await authService.getStoreStaff(storeId, req.user);
    res.json(staff);
  } catch (err) {
    if (err.statusCode) return res.status(err.statusCode).json({ error: err.message });
    console.error("getStoreStaff error:", err.message);
    res.status(500).json({ error: "Unable to load store staff" });
  }
};

exports.getStoreManagers = async (req, res) => {
  const storeId = Number(req.params.store_id);
  if (!Number.isInteger(storeId) || storeId <= 0) {
    return res.status(400).json({ error: "Invalid store_id" });
  }
  try {
    const managers = await authService.getStoreManagers(storeId, req.user);
    return res.json(managers);
  } catch (err) {
    if (err.statusCode) return res.status(err.statusCode).json({ error: err.message });
    console.error("getStoreManagers error:", err.message);
    return res.status(500).json({ error: "Unable to load store managers" });
  }
};

exports.getStoreOrderCreators = async (req, res) => {
  const storeId = Number(req.params.store_id);
  if (!Number.isInteger(storeId) || storeId <= 0) {
    return res.status(400).json({ error: "Invalid store_id" });
  }
  if (req.user.role !== "admin" && Number(req.user.store_id) !== storeId) {
    return res.status(403).json({ error: "Forbidden" });
  }
  try {
    const creators = await authService.getStoreOrderCreators(storeId, req.user);
    res.json(creators);
  } catch (err) {
    if (err.statusCode) return res.status(err.statusCode).json({ error: err.message });
    if (err.statusCode) return res.status(err.statusCode).json({ error: err.message });
    console.error("getStoreOrderCreators error:", err.message);
    res.status(500).json({ error: "Unable to load order creators" });
  }
};

exports.getMyProfile = async (req, res) => {
  try {
    const profile = await authService.getMyProfile(req.user);
    if (!profile) return res.status(404).json({ error: "Profile not found" });
    return res.json({ profile });
  } catch (err) {
    console.error("getMyProfile error:", err.message);
    return res.status(500).json({ error: "Unable to load profile" });
  }
};

exports.getSupportContact = async (req, res) => {
  try {
    const email = await authService.getSupportContact();
    return res.json({ email });
  } catch (err) {
    console.error("getSupportContact error:", err.message);
    return res.status(500).json({ error: "Unable to load support contact" });
  }
};

exports.getCurrentUser = async (req, res) => {
  try {
    const user = await authService.getCurrentUser(req.user);
    return res.json({ message: "Protected route success", user });
  } catch (err) {
    console.error("getCurrentUser error:", err.message);
    return res.status(500).json({ error: "Unable to load current account" });
  }
};

exports.updateMyProfile = async (req, res) => {
  const allowedFields = new Set([
    "full_name", "date_of_birth", "hometown", "gender", "phone", "email", "national_id",
  ]);
  const fields = req.body || {};
  if (!Object.keys(fields).length || Object.keys(fields).some((field) => !allowedFields.has(field))) {
    return res.status(400).json({ error: "No profile fields or unsupported fields provided" });
  }
  // Only administrators edit their personal profile here; managers and staff may only
  // remove their own stored national ID (the profile page's "Xóa CCCD đã lưu").
  const isOwnNationalIdRemoval = Object.keys(fields).length === 1 && fields.national_id === null;
  if (req.user.role !== "admin" && !isOwnNationalIdRemoval) {
    return res.status(403).json({ error: "Only administrators can update personal profile details" });
  }
  for (const field of ["full_name", "hometown", "phone", "email"]) {
    if (fields[field] !== undefined && fields[field] !== null && typeof fields[field] !== "string") {
      return res.status(400).json({ error: `Invalid ${field}` });
    }
    if (typeof fields[field] === "string") fields[field] = fields[field].trim();
  }
  if (fields.full_name !== undefined && fields.full_name !== null
    && (!fields.full_name || fields.full_name.length > 255)) {
    return res.status(400).json({ error: "full_name must contain 1 to 255 characters" });
  }
  if (fields.phone !== undefined && fields.phone !== null && !/^\d{9,11}$/.test(fields.phone)) {
    return res.status(400).json({ error: "Invalid phone" });
  }
  if (fields.email !== undefined && fields.email !== null
    && fields.email !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) {
    return res.status(400).json({ error: "Invalid email" });
  }
  if (fields.date_of_birth !== undefined && fields.date_of_birth !== null
    && (!validDateOnly(fields.date_of_birth) || fields.date_of_birth > new Date().toISOString().slice(0, 10))) {
    return res.status(400).json({ error: "Invalid date_of_birth" });
  }
  if (fields.gender !== undefined && fields.gender !== null
    && !["male", "female", "other"].includes(fields.gender)) {
    return res.status(400).json({ error: "Invalid gender" });
  }
  if (fields.national_id !== undefined && fields.national_id !== null
    && (typeof fields.national_id !== "string" || !/^(?:\d{9}|\d{12})$/.test(fields.national_id.trim()))) {
    return res.status(400).json({ error: "Invalid national_id" });
  }
  if (typeof fields.national_id === "string") fields.national_id = fields.national_id.trim();
  if (fields.email === "") fields.email = null;
  try {
    const updated = await authService.updateMyProfile(req.user, fields);
    if (!updated) return res.status(404).json({ error: "Profile not found" });
    return res.json({ message: "Profile updated" });
  } catch (err) {
    console.error("updateMyProfile error:", err.code || err.message);
    return res.status(err.statusCode || 500).json({ error: err.statusCode ? err.message : "Unable to update profile" });
  }
};

exports.changePassword = async (req, res) => {
  const { current_password: currentPassword, new_password: newPassword } = req.body || {};
  try {
    await authService.changePassword(req.user, currentPassword, newPassword);
    return res.json({ message: "Password changed" });
  } catch (err) {
    return res.status(err.statusCode || 500).json({ error: err.message || "Unable to change password" });
  }
};

function validDateOnly(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

exports.getEmployees = async (req, res) => {
  let storeId = null;
  if (req.query.store_id !== undefined && req.query.store_id !== "") {
    storeId = Number(req.query.store_id);
    if (!Number.isInteger(storeId) || storeId <= 0) {
      return res.status(400).json({ error: "Invalid store_id" });
    }
  }

  try {
    const employees = await authService.getEmployees(req.user, storeId);
    return res.json({ employees });
  } catch (err) {
    const statusCode = Number.isInteger(err.statusCode) ? err.statusCode : 500;
    if (statusCode >= 500) console.error("getEmployees error:", err.message);
    return res.status(statusCode).json({
      error: statusCode >= 500 ? "Unable to load employees" : err.message,
    });
  }
};

exports.getEmployeeProfile = async (req, res) => {
  const employeeId = Number(req.params.employee_id);
  if (!Number.isInteger(employeeId) || employeeId <= 0) {
    return res.status(400).json({ error: "Invalid employee_id" });
  }

  try {
    const employee = await authService.getEmployeeProfile(employeeId, req.user);
    if (!employee) return res.status(404).json({ error: "Employee not found" });
    return res.json({ employee });
  } catch (err) {
    const statusCode = Number.isInteger(err.statusCode) ? err.statusCode : 500;
    if (statusCode >= 500) console.error("getEmployeeProfile error:", err.code || err.message);
    return res.status(statusCode).json({
      error: statusCode >= 500 ? "Unable to load employee profile" : err.message,
    });
  }
};

exports.updateEmployeeProfile = async (req, res) => {
  const employeeId = Number(req.params.employee_id);
  if (!Number.isInteger(employeeId) || employeeId <= 0) {
    return res.status(400).json({ error: "Invalid employee_id" });
  }

  const allowedFields = new Set([
    "full_name",
    "date_of_birth",
    "hometown",
    "gender",
    "phone",
    "email",
    "national_id",
  ]);
  const fields = req.body || {};
  const unknownFields = Object.keys(fields).filter((field) => !allowedFields.has(field));
  if (unknownFields.length) {
    return res.status(400).json({ error: "Request contains unsupported employee fields" });
  }
  if (!Object.keys(fields).length) {
    return res.status(400).json({ error: "No employee fields to update" });
  }

  const nullableTextFields = ["full_name", "hometown", "phone", "email"];
  for (const field of nullableTextFields) {
    if (Object.prototype.hasOwnProperty.call(fields, field)
      && fields[field] !== null && typeof fields[field] !== "string") {
      return res.status(400).json({ error: `Invalid ${field}` });
    }
    if (typeof fields[field] === "string") fields[field] = fields[field].trim();
  }

  if (fields.full_name !== undefined && fields.full_name !== null
    && (fields.full_name.length === 0 || fields.full_name.length > 255)) {
    return res.status(400).json({ error: "full_name must contain 1 to 255 characters" });
  }
  if (fields.hometown !== undefined && fields.hometown !== null && fields.hometown.length > 255) {
    return res.status(400).json({ error: "hometown must not exceed 255 characters" });
  }
  if (fields.phone !== undefined && fields.phone !== null
    && !/^\d{9,11}$/.test(fields.phone)) {
    return res.status(400).json({ error: "phone must contain 9 to 11 digits" });
  }
  if (fields.email !== undefined && fields.email !== null
    && fields.email !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email)) {
    return res.status(400).json({ error: "Invalid email" });
  }
  if (fields.email !== undefined && fields.email !== null && fields.email.length > 255) {
    return res.status(400).json({ error: "email must not exceed 255 characters" });
  }
  if (fields.email === "") fields.email = null;

  if (Object.prototype.hasOwnProperty.call(fields, "date_of_birth")
    && fields.date_of_birth !== null
    && (!validDateOnly(fields.date_of_birth) || fields.date_of_birth > new Date().toISOString().slice(0, 10))) {
    return res.status(400).json({ error: "Invalid date_of_birth" });
  }
  if (Object.prototype.hasOwnProperty.call(fields, "gender")
    && fields.gender !== null
    && !["male", "female", "other"].includes(fields.gender)) {
    return res.status(400).json({ error: "gender must be male, female, other, or null" });
  }
  if (Object.prototype.hasOwnProperty.call(fields, "national_id")
    && fields.national_id !== null
    && (typeof fields.national_id !== "string" || !/^(?:\d{9}|\d{12})$/.test(fields.national_id.trim()))) {
    return res.status(400).json({ error: "national_id must contain 9 or 12 digits" });
  }
  if (typeof fields.national_id === "string") fields.national_id = fields.national_id.trim();

  try {
    const updated = await authService.updateEmployeeProfile(employeeId, fields, req.user);
    if (!updated) return res.status(404).json({ error: "Employee not found" });
    return res.json({ message: "Employee profile updated" });
  } catch (err) {
    const statusCode = Number.isInteger(err.statusCode) ? err.statusCode : 500;
    if (statusCode >= 500) console.error("updateEmployeeProfile error:", err.code || err.message);
    return res.status(statusCode).json({
      error: statusCode >= 500 ? "Unable to update employee profile" : err.message,
    });
  }
};