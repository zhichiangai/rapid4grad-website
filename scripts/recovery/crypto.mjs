import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
function key(base64) {
  const k = Buffer.from(base64, "base64");
  if (k.length !== 32) throw Error("invalid key");
  return k;
}
export function encrypt(bytes, version, secret) {
  const nonce = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(secret), nonce);
  c.setAAD(Buffer.from(version));
  return Buffer.concat([nonce, c.update(bytes), c.final(), c.getAuthTag()]);
}
export function decrypt(bytes, version, secret) {
  const c = createDecipheriv("aes-256-gcm", key(secret), bytes.subarray(0, 12));
  c.setAAD(Buffer.from(version));
  c.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([c.update(bytes.subarray(12, -16)), c.final()]);
}
