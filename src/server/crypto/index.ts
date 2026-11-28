import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const KEY_VERSION = 1;

function masterKey(): Buffer {
  const raw = process.env.ENCRYPTION_KEY;
  if (!raw) throw new Error("ENCRYPTION_KEY não configurada");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("ENCRYPTION_KEY precisa ter 32 bytes em base64");
  return key;
}

export type Sealed = { ciphertext: Buffer; iv: Buffer; authTag: Buffer; keyVersion: number };

/**
 * AES-256-GCM com IV aleatório de 12 bytes. O AAD amarra o cifrado ao dono
 * (ex.: `${userId}:${provider}`): copiado para outra linha, falha ao decifrar.
 */
export function seal(plaintext: string, aad: string, key = masterKey()): Sealed {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return { ciphertext, iv, authTag: cipher.getAuthTag(), keyVersion: KEY_VERSION };
}

export function open(sealed: Omit<Sealed, "keyVersion">, aad: string, key = masterKey()): string {
  const decipher = createDecipheriv("aes-256-gcm", key, sealed.iv);
  decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(sealed.authTag);
  return Buffer.concat([decipher.update(sealed.ciphertext), decipher.final()]).toString("utf8");
}
