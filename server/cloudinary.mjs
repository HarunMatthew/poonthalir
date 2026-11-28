import { v2 as cloudinary } from 'cloudinary';

const ALLOWED_MIME_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/avif': '.avif',
  'image/svg+xml': '.svg',
};

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export function isCloudinaryConfigured() {
  if (process.env.CLOUDINARY_URL) {
    return true;
  }
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}

function ensureConfigured() {
  if (process.env.CLOUDINARY_URL) {
    cloudinary.config({ secure: true });
    return;
  }
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

export function validateImageDataUrl(dataUrl) {
  const raw = String(dataUrl || '');
  const match = raw.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif|avif|svg\+xml));base64,(.+)$/);
  if (!match) {
    throw new Error('Invalid image format. Allowed formats: PNG, JPG, WEBP, GIF, AVIF, SVG.');
  }
  const mime = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length) {
    throw new Error('Empty image file.');
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error('Image size must be under 5 MB.');
  }
  return {
    mime,
    ext: ALLOWED_MIME_EXT[mime] || '.png',
    buffer,
  };
}

export async function uploadImageToCloudinary(dataUrl, { folder = 'poonthalir/products' } = {}) {
  if (!isCloudinaryConfigured()) {
    throw new Error('Cloudinary is not configured.');
  }
  ensureConfigured();
  const { mime } = validateImageDataUrl(dataUrl);

  const isSvg = mime === 'image/svg+xml';
  const result = await cloudinary.uploader.upload(dataUrl, {
    folder,
    resource_type: 'image',
    ...(isSvg
      ? {}
      : {
          transformation: [{ width: 1200, crop: 'limit', quality: 'auto', fetch_format: 'auto' }],
        }),
  });

  return {
    url: result.secure_url,
    publicId: result.public_id,
    width: result.width,
    height: result.height,
    bytes: result.bytes,
    format: result.format,
  };
}

export function extractCloudinaryPublicId(imageUrl) {
  if (!imageUrl || typeof imageUrl !== 'string') return null;
  if (!imageUrl.includes('res.cloudinary.com') || !imageUrl.includes('/upload/')) {
    return null;
  }
  try {
    const parsed = new URL(imageUrl);
    const marker = '/upload/';
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) return null;
    let rest = parsed.pathname.slice(idx + marker.length);
    // Strip optional transformation/version segments like v1712345678/
    const parts = rest.split('/').filter(Boolean);
    const vIdx = parts.findIndex((seg) => /^v\d+$/.test(seg));
    const publicParts = vIdx >= 0 ? parts.slice(vIdx + 1) : parts;
    if (publicParts.length === 0) return null;
    const joined = publicParts.join('/');
    return joined.replace(/\.[^./]+$/, '');
  } catch {
    return null;
  }
}

export async function deleteCloudinaryImage(imageUrlOrPublicId) {
  if (!isCloudinaryConfigured() || !imageUrlOrPublicId) return false;
  const publicId = imageUrlOrPublicId.startsWith('http')
    ? extractCloudinaryPublicId(imageUrlOrPublicId)
    : imageUrlOrPublicId;
  if (!publicId) return false;

  try {
    ensureConfigured();
    const res = await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
    return res?.result === 'ok' || res?.result === 'not found';
  } catch (err) {
    console.warn('[Cloudinary Delete Warning]', err?.message || err);
    return false;
  }
}

