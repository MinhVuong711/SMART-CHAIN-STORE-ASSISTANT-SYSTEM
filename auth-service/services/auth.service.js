const db = require("../db");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const SECRET = process.env.JWT_SECRET;

if (!SECRET) {
  throw new Error("JWT_SECRET is missing");
}

function buildEmployeeCode(role, storeId, id) {
  const storePart = storeId === null || storeId === undefined ? "global" : storeId;
  return `${role}_${storePart}_${id}`;
}

// REGISTER
exports.register = async (data) => {
  let { username, password, store_id } = data;

  username = username?.trim();
  password = password?.trim();

  if (!username || !password) {
    throw new Error("Missing username or password");
  }

  // BẮT BUỘC store_id
  if (!Number.isInteger(Number(store_id))) {
    throw new Error("Invalid store_id");
  }

  const hash = await bcrypt.hash(password, 10);

  const connection = await db.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [result] = await connection.query(
      "INSERT INTO users (username, password, role, store_id) VALUES (?, ?, ?, ?)",
      [username, hash, "staff", Number(store_id)],
    );
    const employeeCode = buildEmployeeCode("staff", Number(store_id), result.insertId);
    await connection.query(
      "UPDATE users SET employee_code = ? WHERE id = ?",
      [employeeCode, result.insertId],
    );
    await connection.commit();
    transactionStarted = false;
    return { message: "Register success", id: result.insertId, employee_code: employeeCode };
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

// LOGIN
exports.login = async (data) => {
  let { username, password } = data;

  username = username?.trim();
  password = password?.trim();

  const [rows] = await db.query("SELECT * FROM users WHERE username = ?", [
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

exports.getStaffCounts = async () => {
  const [rows] = await db.query(
    "SELECT store_id, COUNT(*) AS staff_count FROM users WHERE role = ? GROUP BY store_id",
    ["staff"],
  );
  return rows;
};

exports.getStoreStaff = async (storeId) => {
  const [rows] = await db.query(
    "SELECT id, username, role, employee_code FROM users WHERE role = ? AND store_id = ? ORDER BY username",
    ["staff", storeId],
  );
  return rows;
};

exports.getStoreOrderCreators = async (storeId) => {
  const [rows] = await db.query(
    "SELECT id, username, role, store_id, employee_code FROM users WHERE role = 'admin' OR (role = 'staff' AND store_id = ?) ORDER BY role, username",
    [storeId],
  );
  return rows;
};

exports.buildEmployeeCode = buildEmployeeCode;
