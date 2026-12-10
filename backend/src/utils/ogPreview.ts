import fs from 'fs';
import path from 'path';
import { query } from '../config/db';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let cachedHtml = '';
let cachedMtime = 0;

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getIndexTemplate(): string | null {
  const candidates = [
    process.env.FRONTEND_INDEX_PATH,
    path.resolve(__dirname, '../../../frontend/dist/publicstore/browser/index.html'),
    path.resolve(process.cwd(), '../frontend/dist/publicstore/browser/index.html'),
  ].filter(Boolean) as string[];

  for (const filePath of candidates) {
    try {
      const stat = fs.statSync(filePath);
      if (stat.isFile()) {
        if (!cachedHtml || cachedMtime !== stat.mtimeMs) {
          cachedHtml = fs.readFileSync(filePath, 'utf8');
          cachedMtime = stat.mtimeMs;
        }
        return cachedHtml;
      }
    } catch {
      // Probar siguiente ruta
    }
  }
  return null;
}

function replaceMetaProperty(html: string, prop: string, content: string): string {
  const escaped = escapeHtml(content);
  const re = new RegExp(`<meta\\s+property="${prop}"\\s+content="[^"]*"\\s*/?>`, 'i');
  if (re.test(html)) {
    return html.replace(re, `<meta property="${prop}" content="${escaped}">`);
  }
  return html.replace('</head>', `  <meta property="${prop}" content="${escaped}">\n</head>`);
}

function replaceMetaName(html: string, name: string, content: string): string {
  const escaped = escapeHtml(content);
  const re = new RegExp(`<meta\\s+name="${name}"\\s+content="[^"]*"\\s*/?>`, 'i');
  if (re.test(html)) {
    return html.replace(re, `<meta name="${name}" content="${escaped}">`);
  }
  return html.replace('</head>', `  <meta name="${name}" content="${escaped}">\n</head>`);
}

export async function renderItemPageWithOg(listingId: string, origin: string): Promise<string | null> {
  const template = getIndexTemplate();
  if (!template) return null;

  if (!UUID_REGEX.test(listingId)) {
    return template;
  }

  try {
    const res = await query(
      `SELECT l.id, l.title, l.description, l.price, l.currency, l.is_free, l.city,
              l.listing_type, l.extra_attributes, l.status, l.moderation_status,
              (
                SELECT li.url FROM listing_images li
                WHERE li.listing_id = l.id
                ORDER BY li.is_cover DESC, li.position ASC
                LIMIT 1
              ) AS cover_image
       FROM listings l
       WHERE l.id = $1 AND l.status != 'deleted'
       LIMIT 1`,
      [listingId]
    );

    if (!res.rowCount) {
      return template;
    }

    const row = res.rows[0];
    if (row.moderation_status && row.moderation_status !== 'approved') {
      return template;
    }

    const priceNum = Number(row.price || 0);
    const isJob = row.listing_type === 'job';
    const salaryPeriod = row.extra_attributes?.salary_period ? ` · ${row.extra_attributes.salary_period}` : '';
    const priceLabel = row.is_free || priceNum === 0
      ? (isJob ? 'Sueldo a convenir' : 'Gratis')
      : `$${Math.round(priceNum).toLocaleString('es-MX')} ${row.currency || 'MXN'}${isJob ? salaryPeriod : ''}`;

    const cleanTitle = String(row.title || 'Publicación en PublicStore').trim();
    const ogTitle = `${cleanTitle} · ${priceLabel}`;
    const pageTitle = `${ogTitle} | PublicStore`;

    const rawDesc = String(row.description || '').replace(/\s+/g, ' ').trim();
    const shortDesc = rawDesc.length > 150 ? `${rawDesc.slice(0, 147)}...` : rawDesc;
    const cityPrefix = row.city ? `En ${row.city}` : 'En PublicStore';
    const ogDescription = shortDesc
      ? `${cityPrefix} · ${shortDesc}`
      : `${cityPrefix} · Compra, vende y anuncia gratis en PublicStore · Storeplace.`;

    let ogImage = `${origin}/brand/store-icons/playstore-512.png`;
    if (row.cover_image) {
      const imgUrl = String(row.cover_image).trim();
      if (/^https?:\/\//i.test(imgUrl)) {
        ogImage = imgUrl;
      } else if (imgUrl.startsWith('/')) {
        ogImage = `${origin}${imgUrl}`;
      }
    }

    const itemUrl = `${origin}/item/${row.id}`;

    let html = template;
    html = html.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(pageTitle)}</title>`);
    html = replaceMetaName(html, 'description', ogDescription);
    html = replaceMetaProperty(html, 'og:type', 'product');
    html = replaceMetaProperty(html, 'og:title', ogTitle);
    html = replaceMetaProperty(html, 'og:description', ogDescription);
    html = replaceMetaProperty(html, 'og:url', itemUrl);
    html = replaceMetaProperty(html, 'og:image', ogImage);
    html = replaceMetaProperty(html, 'og:image:secure_url', ogImage);
    html = replaceMetaProperty(html, 'og:image:alt', cleanTitle);
    html = replaceMetaName(html, 'twitter:card', 'summary_large_image');
    html = replaceMetaName(html, 'twitter:title', ogTitle);
    html = replaceMetaName(html, 'twitter:description', ogDescription);
    html = replaceMetaName(html, 'twitter:image', ogImage);

    return html;
  } catch (err) {
    console.error('Error generando meta Open Graph para publicación:', err);
    return template;
  }
}
