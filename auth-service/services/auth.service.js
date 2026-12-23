const db = require("../db");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const employeePii = require("./employee-pii.service");

const SECRET = process.env.JWT_SECRET;

if (!SECRET) {
  throw new Error("JWT_SECRET is missing");
}

function buildEmployeeCode(role, storeId, id) {
  const storePart = storeId === null || storeId === undefined ? "global" : storeId;
  return `${role}_${storePart}_${id}`;
}

async function writeAudit(connection, actor, action, entityType, entityId, storeId, metadata = null) {
  await connection.query(
    `INSERT INTO audit_logs
      (actor_id, actor_role, action, entity_type, entity_id, store_id, metadata)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      Number(actor.id),
      actor.role,
      action,
      entityType,
      entityId === null || entityId === undefined ? null : String(entityId),
      storeId === undefined ? null : storeId,
      metadata === null ? null : JSON.stringify(metadata),
    ],
  );
}

function authError(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

// Create staff or manager accounts. Managers can only create staff in their own store.
exports.createAccount = async (actor, data) => {
  let { username, password, role = "staff", store_id } = data;

  username = username?.trim();
  password = password?.trim();
  if (!username || !password) {
    throw authError("Missing username or password");
  }
  if (!["staff", "manager"].includes(role)) {
    throw authError("Only staff and manager accounts can be created");
  }
  if (actor.role === "manager" && role !== "staff") {
    throw authError("Managers can only create staff accounts", 403);
  }
  const targetStoreId = actor.role === "manager" ? Number(actor.store_id) : Number(store_id);
  if (!Number.isInteger(targetStoreId) || targetStoreId <= 0) {
    throw authError("Invalid store_id");
  }

  const hash = await bcrypt.hash(password, 10);

  const connection = await db.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [result] = await connection.query(
      "INSERT INTO users (username, password, role, store_id) VALUES (?, ?, ?, ?)",
      [username, hash, role, targetStoreId],
    );
    const employeeCode = buildEmployeeCode(role, targetStoreId, result.insertId);
    await connection.query(
      "UPDATE users SET employee_code = ? WHERE id = ?",
      [employeeCode, result.insertId],
    );
    await writeAudit(connection, actor, "account.create", "user", result.insertId, targetStoreId, { role });
    await connection.commit();
    transactionStarted = false;
    return { message: "Account created", id: result.insertId, role, store_id: targetStoreId, employee_code: employeeCode };
  } catch (err) {
    if (transactionStarted) await connection.rollback();
    if (err.code === "ER_DUP_ENTRY") {
      throw new Error("Username already exists");
    }
    throw err;
  } finally {
    connection.release();
  }
};

exports.register = async (data) => exports.createAccount(data.actor, data);

// LOGIN
exports.login = async (data) => {
  let { username, password } = data;

  username = username?.trim();
  password = password?.trim();

  const [rows] = await db.query("SELECT * FROM users WHERE username = ? AND is_deleted = 0", [
    username,
  ]);

  if (rows.length === 0) {
    throw new Error("Invalid credentials");
  }

  const user = rows[0];
  const isMatch = await bcrypt.compare(password, user.password);

  if (!isMatch) {
    throw new Error("Invalid credentials");
  }
  if (Number(user.is_active) !== 1) {
    throw authError("Account is locked", 403);
  }

  const token = jwt.sign(
    { id: user.id, role: user.role, store_id: user.store_id },
    SECRET,
    {
      expiresIn: "1d",
    },
  );

  return {
    message: "Login success",
    token,
  };
};

exports.getStaffCounts = async (viewer) => {
  if (viewer.role === "manager") {
    const storeId = Number(viewer.store_id);
    if (!Number.isInteger(storeId) || storeId <= 0) throw authError("Manager is not assigned to a store", 403);
    const [rows] = await db.query(
      "SELECT store_id, COUNT(*) AS staff_count FROM users WHERE role = ? AND store_id = ? AND is_active = 1 AND is_deleted = 0 GROUP BY store_id",
      ["staff", storeId],
    );
    return rows;
  }
  const [rows] = await db.query(
    "SELECT store_id, COUNT(*) AS staff_count FROM users WHERE role = ? AND is_active = 1 AND is_deleted = 0 GROUP BY store_id",
    ["staff"],
  );
  return rows;
};

exports.getStoreStaff = async (storeId, viewer) => {
  if (viewer.role !== "admin" && Number(viewer.store_id) !== Number(storeId)) {
    throw authError("Forbidden", 403);
  }
  const [rows] = await db.query(
    "SELECT id, username, full_name, role, store_id, employee_code, is_active FROM users WHERE role = ? AND store_id = ? AND is_deleted = 0 ORDER BY username",
    ["staff", storeId],
  );
  return rows;
};

exports.getStoreManagers = async (storeId, viewer) => {
  if (viewer.role !== "admin" && Number(viewer.store_id) !== Number(storeId)) {
    throw authError("Forbidden", 403);
  }
  const [rows] = await db.query(
    "SELECT id, username, full_name FROM users WHERE role = ? AND store_id = ? AND is_active = 1 AND is_deleted = 0 ORDER BY full_name, username",
    ["manager", storeId],
  );
  return rows;
};

exports.getStoreOrderCreators = async (storeId, viewer) => {
  if (viewer.role !== "admin" && Number(viewer.store_id) !== Number(storeId)) {
    throw authError("Forbidden", 403);
  }
  if (viewer.role === "staff") {
    const [rows] = await db.query(
      "SELECT id, username, role, store_id, employee_code FROM users WHERE id = ? AND store_id = ? AND is_active = 1 AND is_deleted = 0",
      [Number(viewer.id), storeId],
    );
    return rows;
  }
  const [rows] = await db.query(
    "SELECT id, username, full_name, role, store_id, employee_code FROM users WHERE is_deleted = 0 AND (role = 'admin' OR (role IN ('manager', 'staff') AND store_id = ?)) ORDER BY role, username",
    [storeId],
  );
  return rows;
};

exports.getEmployees = async (viewer, storeId) => {
  if (viewer.role === "staff") {
    const error = new Error("Staff cannot list employees");
    error.statusCode = 403;
    throw error;
  }
  let scopedStoreId = storeId;
  if (viewer.role !== "admin") {
    const viewerStoreId = Number(viewer.store_id);
    if (!Number.isInteger(viewerStoreId) || viewerStoreId <= 0) {
      const error = new Error("Employee account is not assigned to a store");
      error.statusCode = 403;
      throw error;
    }
    if (storeId !== null && storeId !== viewerStoreId) {
      const error = new Error("Forbidden");
      error.statusCode = 403;
      throw error;
    }
    scopedStoreId = viewerStoreId;
  }

  const whereStore = scopedStoreId === null ? "" : " AND store_id = ?";
  const params = scopedStoreId === null ? [] : [scopedStoreId];
  const roleFilter = viewer.role === "admin"
    ? "role IN ('staff', 'manager')"
    : viewer.role === "manager"
      ? "(role = 'staff' OR (role = 'manager' AND id = ?))"
      : "role = 'staff'";
  if (viewer.role === "manager") params.unshift(Number(viewer.id));
  const [rows] = await db.query(
    `SELECT id, username, role, store_id, employee_code, full_name, created_at, is_active
     FROM users WHERE ${roleFilter} AND is_deleted = 0${whereStore} ORDER BY role, full_name, username, id`,
    params,
  );
  return rows.map((row) => ({
    id: Number(row.id),
    username: row.username,
    role: row.role,
    store_id: row.store_id === null ? null : Number(row.store_id),
    employee_code: row.employee_code,
    full_name: row.full_name,
    created_at: row.created_at,
    is_active: Number(row.is_active) === 1,
  }));
};

exports.getEmployeeProfile = async (employeeId, viewer) => {
  // Nhân viên chỉ xem được hồ sơ của chính mình, không xem thông tin cá nhân của đồng nghiệp.
  if (viewer.role === "staff" && Number(viewer.id) !== Number(employeeId)) {
    const error = new Error("Forbidden");
    error.statusCode = 403;
    throw error;
  }
  const allowedRoles = viewer.role === "staff" ? "('staff')" : "('staff', 'manager')";
  const [rows] = await db.query(
    `SELECT id, username, role, store_id, employee_code, full_name,
            date_of_birth, hometown, gender, phone, email,
            national_id_encrypted, created_at
     FROM users WHERE id = ? AND role IN ${allowedRoles} AND is_deleted = 0 LIMIT 1`,
    [employeeId],
  );
  if (!rows.length) return null;

  const row = rows[0];
  const isAdmin = viewer.role === "admin";
  const viewerStoreId = Number(viewer.store_id);
  if (!isAdmin && (!Number.isInteger(viewerStoreId) || viewerStoreId <= 0
    || viewerStoreId !== Number(row.store_id))) {
    const error = new Error("Forbidden");
    error.statusCode = 403;
    throw error;
  }
  if (viewer.role === "manager" && row.role === "manager" && Number(viewer.id) !== Number(row.id)) {
    const error = new Error("Forbidden");
    error.statusCode = 403;
    throw error;
  }

  const hasNationalId = Boolean(row.national_id_encrypted);
  const mayViewNationalId = isAdmin || Number(viewer.id) === Number(row.id);
  let nationalId = null;
  if (hasNationalId) {
    if (mayViewNationalId) {
      nationalId = employeePii.decryptNationalId(row.national_id_encrypted);
      await db.query(
        `INSERT INTO audit_logs
          (actor_id, actor_role, action, entity_type, entity_id, store_id, metadata)
         VALUES (?, ?, 'employee.national_id.view', 'user', ?, ?, ?)`,
        [Number(viewer.id), viewer.role, String(row.id), Number(row.store_id), JSON.stringify({ owner_view: Number(viewer.id) === Number(row.id) })],
      );
    } else {
      nationalId = employeePii.maskNationalId();
    }
  }

  return {
    id: Number(row.id),
    username: row.username,
    role: row.role,
    store_id: row.store_id === null ? null : Number(row.store_id),
    employee_code: row.employee_code,
    full_name: row.full_name,
    date_of_birth: row.date_of_birth,
    hometown: row.hometown,
    gender: row.gender,
    phone: row.phone,
    email: row.email,
    national_id: nationalId,
    has_national_id: hasNationalId,
    created_at: row.created_at,
  };
};

exports.updateEmployeeProfile = async (employeeId, fields, viewer) => {
  const [targets] = await db.query(
    "SELECT id, role, store_id FROM users WHERE id = ? AND is_deleted = 0 LIMIT 1",
    [employeeId],
  );
  if (!targets.length) return false;
  const target = targets[0];
  if (viewer.role !== "admin") {
    // Managers may only edit staff profiles in their own store (not their own profile).
    if (target.role !== "staff"
      || Number(viewer.store_id) !== Number(target.store_id)) {
      const error = new Error("Forbidden");
      error.statusCode = 403;
      throw error;
    }
    if (Object.prototype.hasOwnProperty.call(fields, "national_id")
      && Number(viewer.id) !== Number(target.id)) {
      const error = new Error("Only the employee or an administrator can manage this national ID");
      error.statusCode = 403;
      throw error;
    }
  }

  const columnByField = {
    full_name: "full_name",
    date_of_birth: "date_of_birth",
    hometown: "hometown",
    gender: "gender",
    phone: "phone",
    email: "email",
  };
  const assignments = [];
  const values = [];

  for (const [field, column] of Object.entries(columnByField)) {
    if (Object.prototype.hasOwnProperty.call(fields, field)) {
      assignments.push(`${column} = ?`);
      values.push(fields[field]);
    }
  }

  if (Object.prototype.hasOwnProperty.call(fields, "national_id")) {
    assignments.push("national_id_encrypted = ?");
    values.push(fields.national_id === null
      ? null
      : employeePii.encryptNationalId(fields.national_id));
  }

  if (!assignments.length) {
    const error = new Error("No employee fields to update");
    error.statusCode = 400;
    throw error;
  }

  const [result] = await db.query(
    `UPDATE users SET ${assignments.join(", ")} WHERE id = ? AND role IN ('staff', 'manager')`,
    [...values, employeeId],
  );
  if (result.affectedRows === 0) return false;
  return true;
};

function profilePayload(row, viewer) {
  const hasNationalId = Boolean(row.national_id_encrypted);
  return {
    id: Number(row.id),
    username: row.username,
    role: row.role,
    store_id: row.store_id === null ? null : Number(row.store_id),
    employee_code: row.employee_code,
    full_name: row.full_name,
    date_of_birth: row.date_of_birth,
    hometown: row.hometown,
    gender: row.gender,
    phone: row.phone,
    email: row.email,
    national_id: hasNationalId
      ? employeePii.decryptNationalId(row.national_id_encrypted)
      : null,
    has_national_id: hasNationalId,
    created_at: row.created_at,
  };
}

exports.getMyProfile = async (viewer) => {
  const [rows] = await db.query(
    `SELECT id, username, role, store_id, employee_code, full_name,
            date_of_birth, hometown, gender, phone, email,
            national_id_encrypted, created_at
     FROM users WHERE id = ? AND is_active = 1 AND is_deleted = 0 LIMIT 1`,
    [Number(viewer.id)],
  );
  if (!rows.length) return null;
  const row = rows[0];
  if (row.national_id_encrypted) {
    const connection = await db.getConnection();
    try {
      await writeAudit(connection, viewer, "employee.national_id.view", "user", row.id, row.store_id, { owner_view: true });
    } finally {
      connection.release();
    }
  }
  return profilePayload(row, viewer);
};

exports.getSupportContact = async () => {
  const [rows] = await db.query(
    `SELECT email FROM users
     WHERE role = 'admin' AND is_active = 1 AND is_deleted = 0
       AND email IS NOT NULL AND TRIM(email) <> ''
     ORDER BY id ASC LIMIT 1`,
  );
  return rows.length ? rows[0].email.trim() : null;
};

exports.getCurrentUser = async (viewer) => {
  const [rows] = await db.query(
    "SELECT username, full_name FROM users WHERE id = ? AND is_active = 1 AND is_deleted = 0 LIMIT 1",
    [Number(viewer.id)],
  );
  return rows.length
    ? { ...viewer, username: rows[0].username, full_name: rows[0].full_name }
    : { ...viewer };
};

exports.updateMyProfile = async (viewer, fields) => {
  const columnByField = {
    full_name: "full_name",
    date_of_birth: "date_of_birth",
    hometown: "hometown",
    gender: "gender",
    phone: "phone",
    email: "email",
  };
  const assignments = [];
  const values = [];
  for (const [field, column] of Object.entries(columnByField)) {
    if (Object.prototype.hasOwnProperty.call(fields, field)) {
      assignments.push(`${column} = ?`);
      values.push(fields[field]);
    }
  }
  if (Object.prototype.hasOwnProperty.call(fields, "national_id")) {
    assignments.push("national_id_encrypted = ?");
    values.push(fields.national_id === null
      ? null
      : employeePii.encryptNationalId(fields.national_id));
  }
  if (!assignments.length) throw authError("No profile fields to update");
  const [result] = await db.query(
    `UPDATE users SET ${assignments.join(", ")} WHERE id = ? AND is_active = 1 AND is_deleted = 0`,
    [...values, Number(viewer.id)],
  );
  return result.affectedRows > 0;
};

exports.changePassword = async (viewer, currentPassword, newPassword) => {
  if (typeof currentPassword !== "string" || typeof newPassword !== "string"
    || newPassword.length < 8) {
    throw authError("Current password and a new password of at least 8 characters are required");
  }
  const [rows] = await db.query(
    "SELECT password FROM users WHERE id = ? AND is_active = 1 AND is_deleted = 0 LIMIT 1",
    [Number(viewer.id)],
  );
  if (!rows.length || !(await bcrypt.compare(currentPassword, rows[0].password))) {
    throw authError("Current password is incorrect", 403);
  }
  const hash = await bcrypt.hash(newPassword, 10);
  const connection = await db.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    await connection.query(
      "UPDATE users SET password = ? WHERE id = ? AND is_active = 1 AND is_deleted = 0",
      [hash, Number(viewer.id)],
    );
    await writeAudit(connection, viewer, "account.password.change", "user", viewer.id, viewer.store_id);
    await connection.commit();
    transactionStarted = false;
    return true;
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

exports.updateAccount = async (actor, accountId, fields) => {
  const connection = await db.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [rows] = await connection.query(
      "SELECT id, username, full_name, role, store_id, is_active FROM users WHERE id = ? AND is_deleted = 0 FOR UPDATE",
      [accountId],
    );
    if (!rows.length) {
      await connection.rollback();
      transactionStarted = false;
      return false;
    }
    const target = rows[0];
    if (target.role === "admin") throw authError("Administrator accounts cannot be changed here", 403);
    if (actor.role === "manager"
      && (target.role !== "staff" || Number(target.store_id) !== Number(actor.store_id))) {
      throw authError("Managers can only manage staff in their own store", 403);
    }

    const allowed = actor.role === "admin"
      ? ["username", "role", "store_id", "is_active"]
      : ["username", "is_active"];
    const updates = [];
    const values = [];
    for (const field of allowed) {
      if (!Object.prototype.hasOwnProperty.call(fields, field)) continue;
      updates.push(`${field} = ?`);
      values.push(fields[field]);
    }
    if (fields.username !== undefined && target.role === "manager"
      && (!target.full_name || target.full_name === target.username)) {
      updates.push("full_name = ?");
      values.push(fields.username);
    }
    if (!updates.length) throw authError("No account fields to update");
    const nextRole = fields.role === undefined ? target.role : fields.role;
    if (nextRole === "admin" || !["staff", "manager"].includes(nextRole)) {
      throw authError("Only staff and manager roles can be assigned");
    }
    const nextStore = fields.store_id === undefined ? Number(target.store_id) : Number(fields.store_id);
    if (!Number.isInteger(nextStore) || nextStore <= 0) throw authError("Invalid store_id");
    if (actor.role === "manager" && nextRole !== "staff") {
      throw authError("Managers cannot assign roles", 403);
    }
    values.push(accountId);
    await connection.query(
      `UPDATE users SET ${updates.join(", ")} WHERE id = ? AND is_deleted = 0`,
      values,
    );
    if (actor.role === "admin" && (fields.role !== undefined || fields.store_id !== undefined)) {
      const employeeCode = buildEmployeeCode(nextRole, nextStore, accountId);
      await connection.query("UPDATE users SET employee_code = ? WHERE id = ?", [employeeCode, accountId]);
    }
    if (fields.role !== undefined && fields.role !== target.role) {
      await writeAudit(connection, actor, "account.role.change", "user", accountId, nextStore, { from: target.role, to: fields.role });
    }
    if (fields.is_active !== undefined && Number(fields.is_active) !== Number(target.is_active)) {
      await writeAudit(connection, actor, Number(fields.is_active) ? "account.unlock" : "account.lock", "user", accountId, nextStore);
    }
    if (fields.username !== undefined) {
      await writeAudit(connection, actor, "account.update", "user", accountId, nextStore, { changed: ["username"] });
    }
    await connection.commit();
    transactionStarted = false;
    return true;
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

exports.deleteAccount = async (actor, accountId) => {
  const connection = await db.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [rows] = await connection.query(
      "SELECT id, role, store_id FROM users WHERE id = ? AND is_deleted = 0 FOR UPDATE",
      [accountId],
    );
    if (!rows.length) {
      await connection.rollback();
      transactionStarted = false;
      return false;
    }
    const target = rows[0];
    if (target.role === "admin") throw authError("Administrator accounts cannot be deleted", 403);
    if (actor.role === "manager"
      && (target.role !== "staff" || Number(target.store_id) !== Number(actor.store_id))) {
      throw authError("Managers can only delete staff in their own store", 403);
    }
    await connection.query(
      "UPDATE users SET is_active = 0, is_deleted = 1 WHERE id = ?",
      [accountId],
    );
    await writeAudit(connection, actor, "account.delete", "user", accountId, Number(target.store_id));
    await connection.commit();
    transactionStarted = false;
    return true;
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

exports.buildEmployeeCode = buildEmployeeCode;
