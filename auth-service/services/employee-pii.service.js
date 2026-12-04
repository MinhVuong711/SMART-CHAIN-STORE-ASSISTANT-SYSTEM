const crypto = require("crypto");

function getEncryptionKey() {
  const configuredKey = process.env.EMPLOYEE_PII_ENCRYPTION_KEY || "";
  if (!/^[a-f\d]{64}$/i.test(configuredKey)) {
    const error = new Error("EMPLOYEE_PII_ENCRYPTION_KEY must be configured as 64 hexadecimal characters");
    error.code = "EMPLOYEE_PII_KEY_INVALID";
    throw error;
  }
  return Buffer.from(configuredKey, "hex");
}

exports.encryptNationalId = (nationalId) => {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from("auth_db.users.national_id"));
  const ciphertext = Buffer.concat([
    cipher.update(nationalId, "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    iv.toString("hex"),
    cipher.getAuthTag().toString("hex"),
    ciphertext.toString("hex"),
  ].join(":");
};

exports.decryptNationalId = (encryptedNationalId) => {
  const [version, ivHex, authTagHex, ciphertextHex, extra] = encryptedNationalId.split(":");
  if (version !== "v1" || !ivHex || !authTagHex || !ciphertextHex || extra !== undefined) {
    throw new Error("Stored employee national ID has an unsupported encrypted format");
  }

  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivHex, "hex"),
  );
  decipher.setAAD(Buffer.from("auth_db.users.national_id"));
  decipher.setAuthTag(Buffer.from(authTagHex, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextHex, "hex")),
    decipher.final(),
  ]).toString("utf8");
};

exports.maskNationalId = () => "************";
