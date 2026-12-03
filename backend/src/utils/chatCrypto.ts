import crypto from 'crypto';

const RAW_SECRET =
  process.env.CHAT_ENCRYPTION_KEY ||
  process.env.JWT_SECRET ||
  'publicstore_super_secret_jwt_key_change_in_prod_2026';

// Derivar clave fija de 32 bytes (256 bits) para AES-256-GCM
const KEY = crypto.scryptSync(RAW_SECRET, 'publicstore-chat-aes-256-salt', 32);
const PREFIX = 'enc:v1:';

export function encryptChatText(plainText: string): string {
  if (!plainText) return '';
  if (plainText.startsWith(PREFIX)) return plainText;

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptChatText(storedText: string | null | undefined): string {
  if (!storedText) return '';
  if (!storedText.startsWith(PREFIX)) {
    // Retrocompatibilidad con mensajes sembrados antes de activar cifrado
    return storedText;
  }

  try {
    const parts = storedText.slice(PREFIX.length).split(':');
    if (parts.length !== 3) return '[Mensaje cifrado]';
    const [ivHex, tagHex, dataHex] = parts;
    const iv = Buffer.from(ivHex, 'hex');
    const tag = Buffer.from(tagHex, 'hex');
    const data = Buffer.from(dataHex, 'hex');

    const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return '[Mensaje cifrado]';
  }
}
