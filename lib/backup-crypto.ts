import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";

const magic = Buffer.from("KNITENC1");
export const headerSize = magic.length + 12;
export const tagSize = 16;

async function loadKey() {
  const path = process.env.BACKUP_KEY_FILE;

  if (!path) throw new Error("BACKUP_KEY_FILE is required.");

  const key = await readFile(path);

  if (key.length !== 32) {
    throw new Error("Expected a 32-byte backup key.");
  }

  return key;
}

export async function createEncryptor() {
  const iv = randomBytes(12);
  const header = Buffer.concat([magic, iv]);

  const cipher = createCipheriv("aes-256-gcm", await loadKey(), iv);

  cipher.setAAD(header);

  return { cipher, header };
}

export async function createDecryptor(header: Buffer, tag: Buffer) {
  if (header.length !== headerSize || !header.subarray(0, magic.length).equals(magic)) {
    throw new Error("Invalid encrypted backup header.");
  }

  if (tag.length !== tagSize) {
    throw new Error("Invalid backup tag.");
  }

  const iv = header.subarray(magic.length);

  const decipher = createDecipheriv("aes-256-gcm", await loadKey(), iv, { authTagLength: tagSize });

  decipher.setAAD(header);
  decipher.setAuthTag(tag);

  return decipher;
}
