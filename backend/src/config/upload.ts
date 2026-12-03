import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';

const uploadsRoot = path.resolve(__dirname, '../../uploads');
const listingsDir = path.join(uploadsRoot, 'listings');
const chatDir = path.join(uploadsRoot, 'chat');
const avatarsDir = path.join(uploadsRoot, 'avatars');

[uploadsRoot, listingsDir, chatDir, avatarsDir].forEach((dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// Lista blanca estricta de imágenes raster seguras (bloquea SVG/HTML para prevenir Stored XSS)
const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

function createStorage(targetDir: string) {
  return multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, targetDir),
    filename: (_req, file, cb) => {
      const safeExt = ALLOWED_MIME_EXT[file.mimetype.toLowerCase()] || '.jpg';
      const safeName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${safeExt}`;
      cb(null, safeName);
    },
  });
}

const imageFilter: multer.Options['fileFilter'] = (_req, file, cb) => {
  if (ALLOWED_MIME_EXT[file.mimetype.toLowerCase()]) {
    cb(null, true);
  } else {
    cb(new Error('Formato no permitido. Solo se aceptan imágenes JPG, PNG, WEBP o GIF (SVG bloqueado por seguridad).'));
  }
};

export const uploadListingImages = multer({
  storage: createStorage(listingsDir),
  fileFilter: imageFilter,
  limits: { fileSize: 8 * 1024 * 1024, files: 10 },
});

export const uploadChatImage = multer({
  storage: createStorage(chatDir),
  fileFilter: imageFilter,
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
});

export const uploadAvatar = multer({
  storage: createStorage(avatarsDir),
  fileFilter: imageFilter,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

export { uploadsRoot };
