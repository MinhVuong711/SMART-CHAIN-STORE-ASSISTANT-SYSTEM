const crypto = require("crypto");
const db = require("../db");
const bcrypt = require("bcrypt");

const PIN_PATTERN = /^\d{6}$/;
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 5;

function pinError(message, statusCode, code) {
  const error = new Error(message);
  error.statusCode = statusCode;
  if (code) error.code = code;
  return error;
}

// Bản mã hóa hai chiều của PIN (AES-256-GCM) để xem lại sau khi xác thực mật khẩu.
// Khóa: APPROVAL_PIN_ENCRYPTION_KEY nếu có, ngược lại dẫn xuất (HKDF) từ JWT_SECRET.
const PIN_CIPHER_VERSION = "v1";
const PIN_CIPHER_AAD = Buffer.from("auth_db.users.approval_pin");
const REVEAL_MAX_FAILED = 5;
const REVEAL_LOCK_MS = 5 * 60 * 1000;
const revealFailures = new Map();

function pinEncryptionKey() {
  const secret = process.env.APPROVAL_PIN_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!secret) throw pinError("Thiếu khóa mã hóa mã PIN (APPROVAL_PIN_ENCRYPTION_KEY hoặc JWT_SECRET).", 500);
  return Buffer.from(crypto.hkdfSync("sha256", secret, "smart-chain-approval-pin", "approval-pin-v1", 32));
}

function encryptPin(pin) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", pinEncryptionKey(), iv);
  cipher.setAAD(PIN_CIPHER_AAD);
  const encrypted = Buffer.concat([cipher.update(pin, "utf8"), cipher.final()]);
  return [PIN_CIPHER_VERSION, iv.toString("base64"), cipher.getAuthTag().toString("base64"), encrypted.toString("base64")].join(":");
}

function decryptPin(payload) {
  const [version, iv, tag, data] = String(payload || "").split(":");
  if (version !== PIN_CIPHER_VERSION || !iv || !tag || !data) throw new Error("Unsupported PIN cipher");
  const decipher = crypto.createDecipheriv("aes-256-gcm", pinEncryptionKey(), Buffer.from(iv, "base64"));
  decipher.setAAD(PIN_CIPHER_AAD);
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}
exports.encryptPin = encryptPin;
exports.decryptPin = decryptPin;

function migrationMissing(error) {
  return error && error.code === "ER_BAD_FIELD_ERROR";
}

async function findManager(connection, managerId, lock = false) {
  try {
    const [rows] = await connection.query(
      `SELECT id, username, full_name, role, store_id, is_active, is_deleted,
              approval_pin_hash, approval_pin_encrypted, approval_pin_updated_at,
              approval_pin_failed_attempts, approval_pin_locked_until,
              approval_pin_locked_until > NOW() AS pin_locked,
              GREATEST(TIMESTAMPDIFF(SECOND, NOW(), approval_pin_locked_until), 0) AS lock_seconds
         FROM users WHERE id = ? AND is_deleted = 0 LIMIT 1${lock ? " FOR UPDATE" : ""}`,
      [managerId],
    );
    return rows[0] || null;
  } catch (error) {
    if (migrationMissing(error)) {
      throw pinError("Chưa cài đặt chức năng mã PIN (thiếu migration add_manager_approval_pin.sql).", 503);
    }
    throw error;
  }
}

// Quản lý chỉ xem/đổi PIN của chính mình; Admin xem/đổi PIN của mọi quản lý.
function assertCanManagePin(viewer, target) {
  if (!target || target.role !== "manager") {
    throw pinError("Chỉ tài khoản quản lý mới có mã PIN duyệt đơn.", 404);
  }
  if (viewer.role === "admin") return;
  if (viewer.role === "manager" && Number(viewer.id) === Number(target.id)) return;
  throw pinError("Forbidden", 403);
}

exports.PIN_PATTERN = PIN_PATTERN;

exports.getPinStatus = async (viewer, managerId) => {
  const target = await findManager(db, managerId);
  assertCanManagePin(viewer, target);
  return {
    employee_id: Number(target.id),
    has_pin: Boolean(target.approval_pin_hash),
    // PIN đặt trước khi có chức năng xem chỉ có hash: cần đặt lại mới xem được.
    viewable: Boolean(target.approval_pin_hash && target.approval_pin_encrypted),
    updated_at: target.approval_pin_updated_at || null,
    locked: Number(target.pin_locked) === 1,
  };
};

exports.setPin = async (viewer, managerId, pin) => {
  if (typeof pin !== "string" || !PIN_PATTERN.test(pin)) {
    throw pinError("Mã PIN phải gồm đúng 6 chữ số.", 400);
  }
  const connection = await db.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const target = await findManager(connection, managerId, true);
    assertCanManagePin(viewer, target);
    const hadPin = Boolean(target.approval_pin_hash);
    const hash = await bcrypt.hash(pin, 10);
    await connection.query(
      `UPDATE users SET approval_pin_hash = ?, approval_pin_encrypted = ?, approval_pin_updated_at = NOW(),
              approval_pin_failed_attempts = 0, approval_pin_locked_until = NULL
        WHERE id = ? AND role = 'manager' AND is_deleted = 0`,
      [hash, encryptPin(pin), Number(target.id)],
    );
    await connection.query(
      `INSERT INTO audit_logs
        (actor_id, actor_role, action, entity_type, entity_id, store_id, metadata)
       VALUES (?, ?, 'account.approval_pin.change', 'user', ?, ?, ?)`,
      [
        Number(viewer.id),
        viewer.role,
        String(target.id),
        target.store_id === null ? null : Number(target.store_id),
        JSON.stringify({ first_setup: !hadPin, self_service: Number(viewer.id) === Number(target.id) }),
      ],
    );
    await connection.commit();
    transactionStarted = false;
    return { employee_id: Number(target.id), has_pin: true };
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Gọi nội bộ từ order-service khi nhân viên nhờ quản lý nhập PIN để duyệt đơn ngoại lệ.
// Nhập sai 5 lần liên tiếp thì khóa PIN của quản lý đó 5 phút.
exports.verifyPin = async ({ managerId, storeId, pin }) => {
  if (typeof pin !== "string" || !PIN_PATTERN.test(pin)) {
    throw pinError("Mã PIN phải gồm đúng 6 chữ số.", 400);
  }
  const connection = await db.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const manager = await findManager(connection, managerId, true);
    if (!manager || manager.role !== "manager" || Number(manager.is_active) !== 1
      || Number(manager.store_id) !== Number(storeId)) {
      throw pinError("Quản lý không thuộc cửa hàng này hoặc tài khoản đã bị khóa.", 403, "PIN_MANAGER_INVALID");
    }
    if (!manager.approval_pin_hash) {
      throw pinError("Quản lý này chưa thiết lập mã PIN duyệt đơn.", 409, "PIN_NOT_SET");
    }
    if (Number(manager.pin_locked) === 1) {
      const minutes = Math.max(1, Math.ceil(Number(manager.lock_seconds) / 60));
      throw pinError(`Mã PIN đang tạm khóa do nhập sai nhiều lần. Thử lại sau khoảng ${minutes} phút.`, 423, "PIN_LOCKED");
    }

    const matches = await bcrypt.compare(pin, manager.approval_pin_hash);
    if (!matches) {
      const failed = Number(manager.approval_pin_failed_attempts || 0) + 1;
      const locked = failed >= MAX_FAILED_ATTEMPTS;
      await connection.query(
        `UPDATE users SET approval_pin_failed_attempts = ?,
                approval_pin_locked_until = ${locked ? `DATE_ADD(NOW(), INTERVAL ${LOCK_MINUTES} MINUTE)` : "NULL"}
          WHERE id = ?`,
        [locked ? 0 : failed, Number(manager.id)],
      );
      await connection.commit();
      transactionStarted = false;
      if (locked) {
        throw pinError(`Nhập sai mã PIN ${MAX_FAILED_ATTEMPTS} lần. Mã PIN bị tạm khóa ${LOCK_MINUTES} phút.`, 423, "PIN_LOCKED");
      }
      throw pinError(`Mã PIN không đúng. Còn ${MAX_FAILED_ATTEMPTS - failed} lần thử.`, 401, "PIN_INVALID");
    }

    await connection.query(
      "UPDATE users SET approval_pin_failed_attempts = 0, approval_pin_locked_until = NULL WHERE id = ?",
      [Number(manager.id)],
    );
    await connection.commit();
    transactionStarted = false;
    return {
      id: Number(manager.id),
      username: manager.username,
      full_name: manager.full_name,
      store_id: Number(manager.store_id),
    };
  } catch (error) {
    if (transactionStarted) await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

// Xem lại mã PIN: quản lý xem PIN của mình, Admin xem PIN của mọi quản lý; bắt buộc nhập
// lại mật khẩu đăng nhập của người xem. Sai mật khẩu 5 lần thì tạm khóa 5 phút; mọi lượt
// xem thành công được ghi audit.
exports.revealPin = async (viewer, managerId, password) => {
  if (typeof password !== "string" || !password) {
    throw pinError("Vui lòng nhập mật khẩu đăng nhập để xem mã PIN.", 400);
  }
  const viewerKey = String(viewer.id);
  const failure = revealFailures.get(viewerKey);
  if (failure?.lockedUntil && failure.lockedUntil > Date.now()) {
    const minutes = Math.max(1, Math.ceil((failure.lockedUntil - Date.now()) / 60000));
    throw pinError(`Bạn đã nhập sai mật khẩu nhiều lần. Thử lại sau khoảng ${minutes} phút.`, 429, "REVEAL_LOCKED");
  }

  const target = await findManager(db, managerId);
  assertCanManagePin(viewer, target);
  if (!target.approval_pin_hash) throw pinError("Quản lý này chưa thiết lập mã PIN.", 409, "PIN_NOT_SET");
  if (!target.approval_pin_encrypted) {
    throw pinError("Mã PIN được đặt trước khi có chức năng xem lại. Hãy đổi mã PIN để có thể xem.", 409, "PIN_NOT_VIEWABLE");
  }

  const [viewers] = await db.query(
    "SELECT password FROM users WHERE id = ? AND is_active = 1 AND is_deleted = 0 LIMIT 1",
    [Number(viewer.id)],
  );
  const passwordOk = viewers.length > 0 && await bcrypt.compare(password, viewers[0].password);
  if (!passwordOk) {
    const failed = (failure?.lockedUntil && failure.lockedUntil <= Date.now() ? 0 : failure?.count || 0) + 1;
    if (failed >= REVEAL_MAX_FAILED) {
      revealFailures.set(viewerKey, { count: 0, lockedUntil: Date.now() + REVEAL_LOCK_MS });
      throw pinError("Nhập sai mật khẩu 5 lần. Chức năng xem mã PIN tạm khóa 5 phút.", 429, "REVEAL_LOCKED");
    }
    revealFailures.set(viewerKey, { count: failed, lockedUntil: null });
    // 422 (không dùng 401) để giao diện không hiểu nhầm là hết phiên đăng nhập.
    throw pinError(`Mật khẩu không đúng. Còn ${REVEAL_MAX_FAILED - failed} lần thử.`, 422, "PASSWORD_INVALID");
  }
  revealFailures.delete(viewerKey);

  let pin;
  try {
    pin = decryptPin(target.approval_pin_encrypted);
  } catch {
    throw pinError("Không thể giải mã mã PIN (khóa mã hóa đã thay đổi). Hãy đổi mã PIN mới.", 409, "PIN_NOT_VIEWABLE");
  }
  await db.query(
    `INSERT INTO audit_logs
      (actor_id, actor_role, action, entity_type, entity_id, store_id, metadata)
     VALUES (?, ?, 'account.approval_pin.view', 'user', ?, ?, ?)`,
    [
      Number(viewer.id),
      viewer.role,
      String(target.id),
      target.store_id === null ? null : Number(target.store_id),
      JSON.stringify({ self_service: Number(viewer.id) === Number(target.id) }),
    ],
  );
  return { employee_id: Number(target.id), pin, updated_at: target.approval_pin_updated_at || null };
};
