const assert = require("assert");

process.env.JWT_SECRET = "employee-management-tests-secret";
process.env.EMPLOYEE_PII_ENCRYPTION_KEY = "11".repeat(32);

const employeePii = require("../services/employee-pii.service");
const nationalIdCiphertext = employeePii.encryptNationalId("012345678901");
const adminUser = {
  id: 1,
  username: "admin",
  role: "admin",
  store_id: null,
  employee_code: "admin_global_1",
  is_active: 1,
  is_deleted: 0,
  full_name: "Quản trị viên",
  date_of_birth: null,
  hometown: null,
  gender: null,
  phone: null,
  email: null,
  national_id_encrypted: null,
  created_at: "2024-01-01T08:00:00.000Z",
};
const users = [
  {
    id: 21,
    username: "staff-one",
    role: "staff",
    store_id: 5,
    employee_code: "staff_5_21",
    is_active: 1,
    full_name: "Nhân viên Một",
    date_of_birth: "1998-06-15",
    hometown: "Hà Nội",
    gender: "female",
    phone: "0912345678",
    email: "one@example.test",
    national_id_encrypted: nationalIdCiphertext,
    created_at: "2024-01-15T08:00:00.000Z",
  },
  {
    id: 22,
    username: "staff-two",
    role: "staff",
    store_id: 5,
    employee_code: "staff_5_22",
    is_active: 1,
    full_name: "Nhân viên Hai",
    date_of_birth: null,
    hometown: null,
    gender: null,
    phone: null,
    email: null,
    national_id_encrypted: null,
    created_at: "2025-02-01T08:00:00.000Z",
  },
  {
    id: 31,
    username: "staff-other-store",
    role: "staff",
    store_id: 6,
    employee_code: "staff_6_31",
    is_active: 1,
    full_name: "Nhân viên Chi nhánh Khác",
    date_of_birth: null,
    hometown: null,
    gender: null,
    phone: null,
    email: null,
    national_id_encrypted: null,
    created_at: "2025-02-01T08:00:00.000Z",
  },
  {
    id: 41,
    username: "manager-one",
    role: "manager",
    store_id: 5,
    employee_code: "manager_5_41",
    is_active: 1,
    full_name: "Quản lý Một",
    national_id_encrypted: nationalIdCiphertext,
    created_at: "2025-02-01T08:00:00.000Z",
  },
  {
    id: 42,
    username: "manager-two",
    role: "manager",
    store_id: 5,
    employee_code: "manager_5_42",
    is_active: 1,
    full_name: "Quản lý Hai",
    national_id_encrypted: null,
    created_at: "2025-03-01T08:00:00.000Z",
  },
  {
    id: 23,
    username: "former-staff",
    role: "staff",
    store_id: 5,
    employee_code: "staff_5_23",
    is_active: 0,
    is_deleted: 1,
    full_name: "Nhân viên đã nghỉ",
    national_id_encrypted: null,
    created_at: "2024-12-01T08:00:00.000Z",
  },
];

const queries = [];
const database = {
  async query(sql, params = []) {
    queries.push({ sql, params });
    if (sql.startsWith("SELECT email FROM users")) {
      return [adminUser.is_active === 1 && adminUser.is_deleted === 0 && adminUser.email
        ? [{ email: adminUser.email }]
        : []];
    }
    if (sql.startsWith("SELECT username, full_name FROM users WHERE id = ?")) {
      const user = users.find((item) => item.id === params[0] && item.is_active === 1 && item.is_deleted !== 1);
      if (user) return [[{ username: user.username, full_name: user.full_name }]];
      if (params[0] === 1) return [[{ username: "admin", full_name: "Quản trị viên" }]];
      return [[]];
    }
    if (sql.includes("WHERE id = ? AND store_id = ? AND is_active = 1")) {
      const user = users.find((item) => item.id === params[0]
        && item.store_id === params[1] && item.is_active === 1 && item.is_deleted !== 1);
      return [user ? [{ ...user }] : []];
    }
    if (sql.includes("role = 'admin' OR (role IN ('manager', 'staff')")) {
      const storeId = params[0];
      return [[
        {
          id: 1,
          username: "admin",
          full_name: "Quản trị viên",
          role: "admin",
          store_id: null,
          employee_code: "admin_global_1",
        },
        ...users.filter((user) => user.store_id === storeId
          && (!sql.includes("is_deleted = 0") || user.is_deleted !== 1)),
      ]];
    }
    if (sql.includes("FROM users WHERE role = ? AND store_id = ? AND is_deleted = 0")) {
      const [role, storeId] = params;
      return [[...users]
        .filter((user) => user.role === role && user.store_id === storeId && user.is_deleted !== 1)
        .map(({ id, username, full_name, store_id, employee_code, is_active }) => ({
          id, username, full_name, role, store_id, employee_code, is_active,
        }))];
    }
    if (sql.includes("WHERE role = ? AND store_id = ? AND is_active = 1 AND is_deleted = 0")) {
      const [role, storeId] = params;
      return [[...users]
        .filter((user) => user.role === role && user.store_id === storeId
          && user.is_active === 1 && user.is_deleted !== 1)
        .map(({ id, username, full_name }) => ({ id, username, full_name }))];
    }
    if (sql.includes("FROM users WHERE id = ? AND is_deleted = 0 FOR UPDATE")) {
      const user = users.find((item) => item.id === params[0] && item.is_deleted !== 1);
      return [user ? [{ ...user }] : []];
    }
    if (sql.includes("FROM users WHERE id = ? AND is_active = 1 AND is_deleted = 0")) {
      const user = users.find((item) => item.id === params[0] && item.is_active !== 0 && item.is_deleted !== 1)
        || (adminUser.id === params[0] && adminUser.is_active === 1 && adminUser.is_deleted === 0
          ? adminUser
          : null);
      return [user ? [{ ...user }] : []];
    }
    if (sql.includes("FROM users WHERE (role = 'staff' OR (role = 'manager' AND id = ?))")) {
      const [managerId, storeId] = params;
      return [[...users]
        .filter((user) => user.store_id === storeId
          && user.is_deleted !== 1
          && (user.role === "staff" || (user.role === "manager" && user.id === managerId)))
        .map(({ national_id_encrypted, ...safeUser }) => safeUser)];
    }
    if (sql.includes("FROM users WHERE role IN")) {
      const storeId = params[0];
      return [[...users]
        .filter((user) => sql.includes("'manager'") || user.role === "staff")
        .filter((user) => storeId === undefined || user.store_id === storeId)
        .filter((user) => user.is_active === 1 && user.is_deleted !== 1)
        .map(({ national_id_encrypted, ...safeUser }) => safeUser)];
    }
    if (sql.includes("FROM users WHERE id = ? AND role IN")) {
      const user = users.find((item) => item.id === params[0]
        && (item.role === "staff" || sql.includes("'manager'")));
      return [user ? [{ ...user }] : []];
    }
    if (sql.includes("FROM users WHERE id = ? AND is_deleted = 0 LIMIT 1")) {
      const user = users.find((item) => item.id === params[0] && item.is_deleted !== 1);
      return [user ? [{ id: user.id, role: user.role, store_id: user.store_id }] : []];
    }
    if (sql.startsWith("INSERT INTO audit_logs")) return [{ affectedRows: 1 }];
    if (sql.startsWith("UPDATE users SET")) {
      const id = params[params.length - 1];
      const user = users.find((item) => item.id === id) || (adminUser.id === id ? adminUser : null);
      if (!user) return [{ affectedRows: 0 }];
      const assignments = sql
        .slice("UPDATE users SET ".length, sql.indexOf(" WHERE"))
        .split(", ");
      assignments.forEach((assignment, index) => {
        const column = assignment.split(" = ")[0];
        user[column] = params[index];
      });
      return [{ affectedRows: 1 }];
    }
    throw new Error(`Unexpected SQL in employee management test: ${sql}`);
  },
  async getConnection() {
    return {
      query: (...args) => database.query(...args),
      async beginTransaction() {},
      async commit() {},
      async rollback() {},
      release() {},
    };
  },
};

const dbPath = require.resolve("../db");
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: database,
};

const jwt = require("jsonwebtoken");
const express = require("express");
const routes = require("../routes/auth.routes");

function token(user) {
  return jwt.sign(user, process.env.JWT_SECRET);
}

async function request(baseUrl, method, path, user, body) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token(user)}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return {
    status: response.status,
    body: await response.json(),
  };
}

async function run() {
  assert.strictEqual(employeePii.decryptNationalId(nationalIdCiphertext), "012345678901");
  assert.notStrictEqual(nationalIdCiphertext.includes("012345678901"), true);
  const tampered = `${nationalIdCiphertext.slice(0, -2)}00`;
  assert.throws(() => employeePii.decryptNationalId(tampered));
  assert.strictEqual(employeePii.maskNationalId(), "************");

  const app = express();
  app.use(express.json());
  app.use("/auth", routes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const admin = { id: 1, role: "admin", store_id: null };
  const staffOne = { id: 21, role: "staff", store_id: 5 };
  const staffTwo = { id: 22, role: "staff", store_id: 5 };

  try {
    const missingSupportContactResponse = await fetch(`${baseUrl}/auth/support-contact`);
    const missingSupportContact = await missingSupportContactResponse.json();
    assert.strictEqual(missingSupportContactResponse.status, 200);
    assert.deepStrictEqual(missingSupportContact, { email: null });

    const updateAdminEmail = await request(baseUrl, "PATCH", "/auth/profile", admin, {
      email: "admin@example.test",
    });
    assert.strictEqual(updateAdminEmail.status, 200);
    assert.strictEqual(adminUser.email, "admin@example.test");
    const supportContactResponse = await fetch(`${baseUrl}/auth/support-contact`);
    const supportContact = await supportContactResponse.json();
    assert.strictEqual(supportContactResponse.status, 200);
    assert.deepStrictEqual(supportContact, { email: "admin@example.test" });

    const staffIdentity = await request(baseUrl, "GET", "/auth/me", staffOne);
    assert.strictEqual(staffIdentity.status, 200);
    assert.strictEqual(staffIdentity.body.user.full_name, "Nhân viên Một");
    assert.strictEqual(staffIdentity.body.user.username, "staff-one");
    assert.strictEqual(Object.hasOwn(staffIdentity.body.user, "national_id"), false);
    const managerIdentity = await request(baseUrl, "GET", "/auth/me", { id: 41, role: "manager", store_id: 5 });
    assert.strictEqual(managerIdentity.body.user.full_name, "Quản lý Một");
    const adminIdentity = await request(baseUrl, "GET", "/auth/me", admin);
    assert.strictEqual(adminIdentity.body.user.full_name, "Quản trị viên");

    const allEmployees = await request(baseUrl, "GET", "/auth/employees", admin);
    assert.strictEqual(allEmployees.status, 200);
    assert.deepStrictEqual(allEmployees.body.employees.map((employee) => employee.id), [21, 22, 31, 41, 42]);
    assert.strictEqual(JSON.stringify(allEmployees.body).includes("012345678901"), false);
    assert.strictEqual(Object.hasOwn(allEmployees.body.employees[0], "national_id"), false);

    const branchEmployees = await request(baseUrl, "GET", "/auth/employees?store_id=5", admin);
    assert.strictEqual(branchEmployees.status, 200);
    assert.deepStrictEqual(branchEmployees.body.employees.map((employee) => employee.id), [21, 22, 41, 42]);

    const staffList = await request(baseUrl, "GET", "/auth/employees", staffOne);
    assert.strictEqual(staffList.status, 403);

    const storeStaff = await request(baseUrl, "GET", "/auth/stores/5/staff", admin);
    assert.strictEqual(storeStaff.status, 200);
    assert.deepStrictEqual(storeStaff.body.map((employee) => employee.full_name), [
      "Nhân viên Một",
      "Nhân viên Hai",
    ]);
    const managerStoreStaff = await request(
      baseUrl,
      "GET",
      "/auth/stores/5/staff",
      { id: 41, role: "manager", store_id: 5 },
    );
    assert.strictEqual(managerStoreStaff.status, 200);
    const otherStoreStaff = await request(
      baseUrl,
      "GET",
      "/auth/stores/6/staff",
      { id: 41, role: "manager", store_id: 5 },
    );
    assert.strictEqual(otherStoreStaff.status, 403);
    const forbiddenStaffList = await request(baseUrl, "GET", "/auth/stores/5/staff", staffOne);
    assert.strictEqual(forbiddenStaffList.status, 403);

    const manager = { id: 41, role: "manager", store_id: 5 };
    const managerEmployees = await request(baseUrl, "GET", "/auth/employees", manager);
    assert.strictEqual(managerEmployees.status, 200);
    assert.deepStrictEqual(managerEmployees.body.employees.map((employee) => employee.id), [21, 22, 41]);
    const forbiddenFilter = await request(baseUrl, "GET", "/auth/employees?store_id=6", manager);
    assert.strictEqual(forbiddenFilter.status, 403);
    const managerOrderCreators = await request(baseUrl, "GET", "/auth/stores/5/order-creators", manager);
    assert.deepStrictEqual(managerOrderCreators.body.map((creator) => creator.id).sort((a, b) => a - b), [
      1, 21, 22, 41, 42,
    ]);
    assert.strictEqual(managerOrderCreators.body[0].full_name, "Quản trị viên");
    assert.strictEqual(managerOrderCreators.body.some((creator) => creator.id === 23), false);
    const staffOrderCreators = await request(baseUrl, "GET", "/auth/stores/5/order-creators", staffOne);
    assert.deepStrictEqual(staffOrderCreators.body.map((creator) => creator.id), [21]);
    const staffStoreManagers = await request(baseUrl, "GET", "/auth/stores/5/managers", staffOne);
    assert.strictEqual(staffStoreManagers.status, 200);
    assert.deepStrictEqual(staffStoreManagers.body.map((manager) => manager.full_name), [
      "Quản lý Một",
      "Quản lý Hai",
    ]);
    const otherStoreManagers = await request(baseUrl, "GET", "/auth/stores/6/managers", staffOne);
    assert.strictEqual(otherStoreManagers.status, 403);
    const adminOrderCreators = await request(baseUrl, "GET", "/auth/stores/6/order-creators", admin);
    assert.deepStrictEqual(adminOrderCreators.body.map((creator) => creator.id), [1, 31]);

    const ownProfile = await request(baseUrl, "GET", "/auth/employees/21", staffOne);
    assert.strictEqual(ownProfile.status, 200);
    assert.strictEqual(ownProfile.body.employee.national_id, "012345678901");
    const colleagueProfile = await request(baseUrl, "GET", "/auth/employees/21", staffTwo);
    assert.strictEqual(colleagueProfile.status, 200);
    assert.strictEqual(colleagueProfile.body.employee.national_id, "************");
    const differentBranchProfile = await request(baseUrl, "GET", "/auth/employees/21", {
      id: 31,
      role: "staff",
      store_id: 6,
    });
    assert.strictEqual(differentBranchProfile.status, 403);
    const adminProfile = await request(baseUrl, "GET", "/auth/employees/21", admin);
    assert.strictEqual(adminProfile.status, 200);
    assert.strictEqual(adminProfile.body.employee.national_id, "012345678901");
    const adminManagerProfile = await request(baseUrl, "GET", "/auth/employees/41", admin);
    assert.strictEqual(adminManagerProfile.status, 200);
    assert.strictEqual(adminManagerProfile.body.employee.role, "manager");
    assert.strictEqual(adminManagerProfile.body.employee.national_id, "012345678901");
    const managerManagerProfile = await request(baseUrl, "GET", "/auth/employees/41", manager);
    assert.strictEqual(managerManagerProfile.status, 200);
    assert.strictEqual(managerManagerProfile.body.employee.role, "manager");
    const otherManagerProfile = await request(baseUrl, "GET", "/auth/employees/42", manager);
    assert.strictEqual(otherManagerProfile.status, 403);
    const staffManagerProfile = await request(baseUrl, "GET", "/auth/employees/41", staffOne);
    assert.strictEqual(staffManagerProfile.status, 404);
    const managerSelfProfile = await request(baseUrl, "GET", "/auth/profile", manager);
    assert.strictEqual(managerSelfProfile.status, 200);
    assert.strictEqual(managerSelfProfile.body.profile.national_id, "012345678901");
    const clearManagerOwnNationalId = await request(baseUrl, "PATCH", "/auth/profile", manager, {
      national_id: null,
    });
    assert.strictEqual(clearManagerOwnNationalId.status, 200);
    assert.strictEqual(users[3].national_id_encrypted, null);
    users[3].national_id_encrypted = nationalIdCiphertext;
    const clearOwnNationalId = await request(baseUrl, "PATCH", "/auth/profile", staffOne, {
      national_id: null,
    });
    assert.strictEqual(clearOwnNationalId.status, 200);
    assert.strictEqual(users[0].national_id_encrypted, null);

    // Managers and staff cannot edit their personal profile through the API.
    const managerSelfProfileEdit = await request(baseUrl, "PATCH", "/auth/profile", manager, {
      full_name: "Quản lý tự sửa",
    });
    assert.strictEqual(managerSelfProfileEdit.status, 403);
    assert.strictEqual(users[3].full_name, "Quản lý Một");
    const staffSelfProfileEdit = await request(baseUrl, "PATCH", "/auth/profile", staffOne, {
      phone: "0912345678",
    });
    assert.strictEqual(staffSelfProfileEdit.status, 403);
    const staffSetNationalId = await request(baseUrl, "PATCH", "/auth/profile", staffOne, {
      national_id: "012345678901",
    });
    assert.strictEqual(staffSetNationalId.status, 403);
    assert.strictEqual(users[0].national_id_encrypted, null);
    const staffMixedEdit = await request(baseUrl, "PATCH", "/auth/profile", staffOne, {
      national_id: null,
      full_name: "Lén sửa",
    });
    assert.strictEqual(staffMixedEdit.status, 403);

    const staffEdit = await request(baseUrl, "PATCH", "/auth/employees/21", staffOne, {
      full_name: "Không được sửa",
    });
    assert.strictEqual(staffEdit.status, 403);

    const invalidNationalId = await request(baseUrl, "PATCH", "/auth/employees/21", admin, {
      national_id: "not-an-id",
    });
    assert.strictEqual(invalidNationalId.status, 400);

    const adminEdit = await request(baseUrl, "PATCH", "/auth/employees/21", admin, {
      full_name: "Tên đã cập nhật",
      national_id: "123456789",
    });
    assert.strictEqual(adminEdit.status, 200);
    assert.strictEqual(users[0].full_name, "Tên đã cập nhật");
    assert.notStrictEqual(users[0].national_id_encrypted, "123456789");
    assert.strictEqual(
      employeePii.decryptNationalId(users[0].national_id_encrypted),
      "123456789",
    );
    const managerEdit = await request(baseUrl, "PATCH", "/auth/employees/41", admin, {
      full_name: "Quản lý đã cập nhật",
    });
    assert.strictEqual(managerEdit.status, 200);
    assert.strictEqual(users[3].full_name, "Quản lý đã cập nhật");
    const managerSelfEdit = await request(baseUrl, "PATCH", "/auth/employees/41", manager, {
      full_name: "Quản lý tự cập nhật",
    });
    assert.strictEqual(managerSelfEdit.status, 403);
    assert.strictEqual(users[3].full_name, "Quản lý đã cập nhật");
    const managerStaffEdit = await request(baseUrl, "PATCH", "/auth/employees/21", manager, {
      full_name: "Staff được quản lý cập nhật",
    });
    assert.strictEqual(managerStaffEdit.status, 200);
    const managerCannotEditStaffNationalId = await request(baseUrl, "PATCH", "/auth/employees/21", manager, {
      national_id: "123456789",
    });
    assert.strictEqual(managerCannotEditStaffNationalId.status, 403);

    users[3].full_name = users[3].username;
    const renamedManager = await request(baseUrl, "PATCH", "/auth/accounts/41", admin, {
      username: "manager-store-one",
    });
    assert.strictEqual(renamedManager.status, 200);
    assert.strictEqual(users[3].username, "manager-store-one");
    assert.strictEqual(users[3].full_name, "manager-store-one");
    users[3].full_name = "Tên thật của quản lý";
    const renamedManagerWithRealName = await request(baseUrl, "PATCH", "/auth/accounts/41", admin, {
      username: "manager-login-updated",
    });
    assert.strictEqual(renamedManagerWithRealName.status, 200);
    assert.strictEqual(users[3].full_name, "Tên thật của quản lý");

    const clearManagerNationalId = await request(baseUrl, "PATCH", "/auth/employees/41", admin, {
      national_id: null,
    });
    assert.strictEqual(clearManagerNationalId.status, 200);
    assert.strictEqual(users[3].national_id_encrypted, null);

    const storedUpdate = queries.find(({ sql }) => sql.startsWith("UPDATE users SET"));
    assert(storedUpdate);
    assert.strictEqual(storedUpdate.params.includes("123456789"), false);
    console.log("employee management tests passed");
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
