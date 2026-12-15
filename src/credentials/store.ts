import crypto from "node:crypto";
import fs from "node:fs";

const ALGO = "aes-256-gcm";
const IV_LENGTH = 12;

function getKey(): Buffer {
  const hex = process.env.CREDENTIALS_KEY || "";
  if (hex.length !== 64) {
    throw new Error(
      "CREDENTIALS_KEY manquante ou invalide (attendu : 64 caractères hex = 32 octets). Voir .env.example",
    );
  }
  return Buffer.from(hex, "hex");
}

/** Chiffre { username, password } vers un payload base64. */
export function encryptCredentials({
  username,
  password,
}: {
  username: string;
  password: string;
}): string {
  if (!username || !password) {
    throw new Error("username et password sont requis");
  }
  const key = getKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGO, key, iv);
  const plaintext = JSON.stringify({ username, password });
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64");
}

/** Déchiffre un payload base64 vers { username, password }. */
export function decryptCredentials(payloadBase64: string): {
  username: string;
  password: string;
} {
  const key = getKey();
  const buf = Buffer.from(payloadBase64, "base64");
  const iv = buf.subarray(0, IV_LENGTH);
  const tag = buf.subarray(IV_LENGTH, IV_LENGTH + 16);
  const data = buf.subarray(IV_LENGTH + 16);
  const decipher = crypto.createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  const parsed = JSON.parse(plaintext) as { username?: string; password?: string };
  if (!parsed.username || !parsed.password) {
    throw new Error("Credentials déchiffrés incomplets");
  }
  return { username: parsed.username, password: parsed.password };
}

export function saveEncryptedCredentials(
  creds: { username: string; password: string },
  filePath: string,
): string {
  fs.writeFileSync(filePath, encryptCredentials(creds), "utf8");
  return filePath;
}
