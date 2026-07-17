export const APP_CONFIG = Object.freeze({
  brandName: `Contact Me`,
  brandNameAr: `كونتاكت مي`,
  logoPath: `assets/icons/logo.svg`,
  primaryColor: `#099999`,
  secondaryColor: `#073f42`,
  cliqAlias: `BASEL09`,
  currency: `JOD`,
  supportNumber: `+962798054014`,
  supportEmail: `baselghanem21@gmail.com`,
  defaultProfilePrice: 25,
  domain: `baselghanem.github.io`,
  repositoryName: `ContactMe`,
  baseUrl: `https://baselghanem.github.io/ContactMe`,
  profileBaseUrl: `https://baselghanem.github.io/ContactMe`,
  orderExpirationHours: 72,
  slugReservationHours: 72,
  maxImageBytes: 5 * 1024 * 1024,
  maxPdfBytes: 10 * 1024 * 1024,
  socialMedia: Object.freeze({
    instagram: ``,
    linkedin: ``,
    facebook: ``
  })
});

export const RESERVED_SLUGS = Object.freeze([
  `admin`, `login`, `logout`, `order`, `orders`, `payment`, `profile`,
  `profiles`, `settings`, `status`, `support`, `api`, `assets`, `functions`,
  `firebase`, `contact`, `about`, `privacy`, `terms`, `index`, `404`, `preview`
]);

export const PROFILE_THEMES = Object.freeze([
  { id: `minimal-light`, ar: `فاتح بسيط`, en: `Minimal Light`, mode: `light`, accent: `#099999` },
  { id: `premium-dark`, ar: `داكن فاخر`, en: `Premium Dark`, mode: `dark`, accent: `#099999` },
  { id: `corporate-teal`, ar: `مؤسسي تيل`, en: `Corporate Teal`, mode: `light`, accent: `#087f7f` },
  { id: `executive-black`, ar: `تنفيذي أسود`, en: `Executive Black`, mode: `dark`, accent: `#d6b46a` },
  { id: `creative-gradient`, ar: `تدرج إبداعي`, en: `Creative Gradient`, mode: `dark`, accent: `#21b8b8` },
  { id: `elegant-personal`, ar: `شخصي أنيق`, en: `Elegant Personal`, mode: `light`, accent: `#8a6f55` }
]);

export const ORDER_STATUSES = Object.freeze([
  `draft`, `submitted`, `awaiting_payment`, `payment_claimed`,
  `payment_under_review`, `payment_rejected`, `payment_verified`,
  `profile_under_review`, `changes_required`, `approved`, `published`,
  `suspended`, `cancelled`, `rejected`, `expired`
]);

export const pathFor = (path = ``) => {
  const clean = String(path).replace(/^\/+/, ``);
  return `${APP_CONFIG.baseUrl}/${clean}`;
};

