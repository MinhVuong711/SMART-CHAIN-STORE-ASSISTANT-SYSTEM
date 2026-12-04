const path = require("path");
const dotenv = require("dotenv");

dotenv.config();
dotenv.config({ path: path.join(__dirname, ".env.local") });

const express = require("express");
const cors = require("cors");

const app = express();

app.use(cors());
app.use(express.json());

const authRoutes = require("./routes/auth.routes");
app.use("/auth", authRoutes);

app.get("/health", (req, res) => {
  res.json({
    service: "auth-service",
    status: "ok",
    timestamp: new Date().toISOString(),
  });
});

app.get("/", (req, res) => {
  res.json({ service: "auth-service running" });
});

const bcrypt = require("bcrypt");
const db = require("./db");

async function createDefaultAdmin() {
  const adminUsername = process.env.DEFAULT_ADMIN_USERNAME;
  const adminPassword = process.env.DEFAULT_ADMIN_PASSWORD;

  if (!adminUsername || !adminPassword) {
    console.log("Default admin creation skipped: missing admin env config");
    return;
  }

  const connection = await db.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const [rows] = await connection.query("SELECT id FROM users WHERE role = 'admin' LIMIT 1 FOR UPDATE");
    if (rows.length === 0) {
      const hash = await bcrypt.hash(adminPassword, 10);
      const [result] = await connection.query(
        "INSERT INTO users (username, password, role) VALUES (?, ?, ?)",
        [adminUsername, hash, "admin"],
      );
      const employeeCode = `admin_global_${result.insertId}`;
      await connection.query(
        "UPDATE users SET employee_code = ? WHERE id = ?",
        [employeeCode, result.insertId],
      );
      console.log("🔥 Default admin created");
    }
    await connection.commit();
    transactionStarted = false;
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// Khởi tạo trước khi listen
(async () => {
  try {
    await createDefaultAdmin();
    app.listen(3001, () => {
      console.log("Auth service running on port 3001");
    });
  } catch (err) {
    console.error("❌ Failed to create default admin:", err);
    process.exit(1); // dừng service nếu lỗi
  }
})();
