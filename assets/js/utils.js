import { APP_CONFIG, RESERVED_SLUGS } from "./config.js";

export const qs = (selector, root = document) => root.querySelector(selector);
export const qsa = (selector, root = document) => [...root.querySelectorAll(selector)];
export const escapeHtml = (value = ``) => String(value).replace(/[&<>'"]/g, (char) => ({
  [`&`]: `&amp;`, [`<`]: `&lt;`, [`>`]: `&gt;`, [`'`]: `&#39;`, [`"`]: `&quot;`
}[char]));
export const normalizePhone = (value = ``) => String(value).replace(/[^\d+]/g, ``);
export const sanitizeSlug = (value = ``) => String(value)
  .normalize(`NFKD`).trim().toLowerCase()
  .replace(/[\u064B-\u065F\u0670]/g, ``)
  .replace(/[^a-z0-9\u0600-\u06ff\s-]/g, ``)
  .replace(/[\s_]+/g, `-`).replace(/-+/g, `-`).replace(/^-|-$/g, ``).slice(0, 50);
export const validateSlug = (slug) => {
  if (slug.length < 3) return `الرابط يجب أن يتكون من 3 أحرف على الأقل.`;
  if (RESERVED_SLUGS.includes(slug)) return `هذا الرابط محجوز للنظام.`;
  if (!/^[a-z0-9\u0600-\u06ff][a-z0-9\u0600-\u06ff-]+$/.test(slug)) return `استخدم أحرفا وأرقاما وشرطات فقط.`;
  return ``;
};
export const formatMoney = (value, currency = APP_CONFIG.currency, language = `ar-JO`) =>
  new Intl.NumberFormat(language, { style: `currency`, currency, maximumFractionDigits: 2 }).format(Number(value || 0));
export const formatDate = (value, language = `ar-JO`) => {
  if (!value) return `—`;
  const date = value.toDate ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? `—` : new Intl.DateTimeFormat(language, { dateStyle: `medium`, timeStyle: `short` }).format(date);
};
export const debounce = (callback, delay = 350) => {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => callback(...args), delay);
  };
};
export const safeUrl = (value = ``) => {
  try {
    const url = new URL(value);
    return [`http:`, `https:`].includes(url.protocol) ? url.href : ``;
  } catch { return ``; }
};
export const toast = (message, type = `info`) => {
  let region = qs(`#toast-region`);
  if (!region) {
    region = document.createElement(`div`);
    region.id = `toast-region`;
    region.className = `toast-region`;
    region.setAttribute(`aria-live`, `polite`);
    document.body.append(region);
  }
  const item = document.createElement(`div`);
  item.className = `toast toast-${type}`;
  item.textContent = message;
  region.append(item);
  requestAnimationFrame(() => item.classList.add(`show`));
  setTimeout(() => item.remove(), 4200);
};
export const setBusy = (button, busy, text = `جاري التنفيذ...`) => {
  if (!button) return;
  if (busy) {
    button.dataset.originalText = button.textContent;
    button.textContent = text;
    button.disabled = true;
  } else {
    button.textContent = button.dataset.originalText || button.textContent;
    button.disabled = false;
  }
};
export const randomToken = () => [...crypto.getRandomValues(new Uint8Array(24))].map((byte) => byte.toString(16).padStart(2, `0`)).join(``);
export const getQuery = (name) => new URLSearchParams(location.search).get(name) || ``;
export const fileExtension = (name = ``) => name.split(`.`).pop()?.toLowerCase() || ``;
export const assertUpload = (file, type) => {
  const imageTypes = [`image/jpeg`, `image/png`, `image/webp`];
  if (type === `image` && (!imageTypes.includes(file.type) || file.size > APP_CONFIG.maxImageBytes)) throw new Error(`الصورة يجب أن تكون JPG أو PNG أو WEBP وبحجم لا يتجاوز 5MB.`);
  if (type === `pdf` && (file.type !== `application/pdf` || file.size > APP_CONFIG.maxPdfBytes)) throw new Error(`الملف يجب أن يكون PDF وبحجم لا يتجاوز 10MB.`);
};
export const downloadText = (content, filename, type = `text/plain;charset=utf-8`) => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement(`a`);
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

