const assert = require("node:assert/strict");

const service = require("../services/customer.service");
const controller = require("../controllers/customer.controller");

async function invokeCreate(user, body) {
  let statusCode = 200;
  let responseBody;
  const response = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(bodyValue) {
      responseBody = bodyValue;
      return this;
    },
  };

  await controller.create({ user, body }, response);
  return { statusCode, body: responseBody };
}

async function run() {
  const originalCreate = service.create;
  const createdPayloads = [];
  service.create = async (payload) => {
    createdPayloads.push(payload);
    return { id: createdPayloads.length };
  };

  try {
    const staffVip = await invokeCreate(
      { id: 8, role: "staff", store_id: 3 },
      { name: "Khách VIP", phone: "0912345678", customer_type: "vip" },
    );
    assert.strictEqual(staffVip.statusCode, 201);
    assert.strictEqual(createdPayloads[0].customer_type, "vip");
    assert.strictEqual(createdPayloads[0].store_id, 3);

    const staffRegular = await invokeCreate(
      { id: 8, role: "staff", store_id: 3 },
      { name: "Khách thường", phone: "0912345679" },
    );
    assert.strictEqual(staffRegular.statusCode, 201);
    assert.strictEqual(createdPayloads[1].customer_type, "regular");

    const invalidType = await invokeCreate(
      { id: 8, role: "staff", store_id: 3 },
      { name: "Khách khác", phone: "0912345680", customer_type: "gold" },
    );
    assert.strictEqual(invalidType.statusCode, 400);
    assert.strictEqual(createdPayloads.length, 2);

    service.create = async () => {
      const error = new Error("Phone already exists in this store");
      error.statusCode = 400;
      throw error;
    };
    const duplicatePhone = await invokeCreate(
      { id: 8, role: "staff", store_id: 3 },
      { name: "Khách trùng", phone: "0912345678" },
    );
    assert.strictEqual(duplicatePhone.statusCode, 400);
    assert.strictEqual(duplicatePhone.body.error, "Phone already exists in this store");

    service.create = async () => {
      throw new Error("database unavailable");
    };
    const unexpected = await invokeCreate(
      { id: 8, role: "staff", store_id: 3 },
      { name: "Khách lỗi", phone: "0912345681" },
    );
    assert.strictEqual(unexpected.statusCode, 500);
  } finally {
    service.create = originalCreate;
  }

  console.log("customer create tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
