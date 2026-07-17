import { collection, getDocs, orderBy, query, where } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js";
import { httpsCallable } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-functions.js";
import { ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-storage.js";
import { db, functions, storage, ensureCustomerSession } from "./firebase.js";
import { APP_CONFIG, PROFILE_THEMES } from "./config.js";
import { assertUpload, debounce, escapeHtml, formatMoney, getQuery, qs, qsa, sanitizeSlug, setBusy, toast, validateSlug } from "./utils.js";

const DRAFT_KEY = `contactme_order_draft_v1`;
const TOTAL_STEPS = 8;
const socialPlatforms = [
  [`linkedin`, `LinkedIn`], [`instagram`, `Instagram`], [`facebook`, `Facebook`], [`tiktok`, `TikTok`],
  [`snapchat`, `Snapchat`], [`x`, `X`], [`youtube`, `YouTube`], [`github`, `GitHub`],
  [`telegram`, `Telegram`], [`behance`, `Behance`], [`dribbble`, `Dribbble`], [`threads`, `Threads`],
  [`custom1`, `رابط مخصص 1`], [`custom2`, `رابط مخصص 2`], [`custom3`, `رابط مخصص 3`]
];
const fallbackPackages = [
  { id: `basic`, nameAr: `الأساسية`, price: 15, currency: `JOD`, active: true, sortOrder: 1 },
  { id: `professional`, nameAr: `الاحترافية`, price: 25, currency: `JOD`, active: true, sortOrder: 2, featured: true },
  { id: `premium`, nameAr: `المميزة`, price: 40, currency: `JOD`, active: true, sortOrder: 3 },
  { id: `company`, nameAr: `الشركات`, price: 75, currency: `JOD`, active: true, sortOrder: 4 }
];
const fallbackAddons = [
  { id: `nfc-sticker`, nameAr: `ملصق NFC`, price: 5 }, { id: `nfc-card`, nameAr: `بطاقة NFC`, price: 12 },
  { id: `custom-design`, nameAr: `تصميم خاص`, price: 15 }, { id: `priority`, nameAr: `تنفيذ أولوية`, price: 8 }
];

let step = 1;
let packages = fallbackPackages;
let addons = fallbackAddons;
let slugAvailable = false;
const form = qs(`#order-form`);

const renderSocials = () => {
  qs(`#social-fields`).innerHTML = socialPlatforms.map(([id, label]) => `
    <div class="field"><label for="social_${id}">${label}</label>
    <input id="social_${id}" name="social_${id}" type="url" dir="ltr" placeholder="https://">
    <small class="field-error"></small></div>`).join(``);
};
const renderThemes = () => {
  qs(`#theme-options`).innerHTML = PROFILE_THEMES.map((theme, index) => `
    <label class="theme-option"><input type="radio" name="theme" value="${theme.id}" ${index === 2 ? `checked` : ``} required>
    <span class="theme-swatch theme-${theme.id}">${theme.ar}</span></label>`).join(``);
};

const loadCommercialConfig = async () => {
  try {
    const pricingSnapshot = await getDocs(query(collection(db, `pricing`), where(`active`, `==`, true), orderBy(`sortOrder`, `asc`)));
    if (!pricingSnapshot.empty) packages = pricingSnapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    const addonsSnapshot = await getDocs(query(collection(db, `addons`), where(`active`, `==`, true), orderBy(`sortOrder`, `asc`)));
    if (!addonsSnapshot.empty) addons = addonsSnapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  } catch (error) {
    console.warn(`Using local commercial defaults:`, error.code || error.message);
  }
  const requestedPackage = getQuery(`package`);
  qs(`#package-options`).innerHTML = packages.map((item, index) => `
    <label class="card" style="padding:16px;cursor:pointer"><span class="check-row"><input type="radio" name="packageId" value="${escapeHtml(item.id)}" ${(requestedPackage === item.id || (!requestedPackage && (item.featured || index === 1))) ? `checked` : ``} required><span><strong>${escapeHtml(item.nameAr || item.id)}</strong><br><small class="muted">${formatMoney(item.price, item.currency || APP_CONFIG.currency)}</small></span></span></label>`).join(``);
  qs(`#addon-options`).innerHTML = addons.map((item) => `<label class="card" style="padding:14px;cursor:pointer"><span class="check-row"><input type="checkbox" name="addons" value="${escapeHtml(item.id)}"><span>${escapeHtml(item.nameAr || item.id)} <small class="muted">+ ${formatMoney(item.price)}</small></span></span></label>`).join(``);
  restoreDraft();
  updateSummary();
};

const getData = () => {
  const data = Object.fromEntries(new FormData(form).entries());
  data.addons = qsa(`input[name="addons"]:checked`).map((item) => item.value);
  data.socialLinks = Object.fromEntries(socialPlatforms.map(([id]) => [id, data[`social_${id}`] || ``]).filter(([, value]) => value));
  data.services = String(data.services || ``).split(/\n+/).map((item) => item.trim()).filter(Boolean);
  data.referralSlug = getQuery(`ref`);
  return data;
};
const getTotals = () => {
  const data = getData();
  const selectedPackage = packages.find((item) => item.id === data.packageId) || packages[0];
  const selectedAddons = addons.filter((item) => data.addons.includes(item.id));
  return { packagePrice: Number(selectedPackage?.price || 0), addonTotal: selectedAddons.reduce((sum, item) => sum + Number(item.price || 0), 0), selectedPackage, selectedAddons };
};

const updateSummary = () => {
  const data = getData();
  const totals = getTotals();
  const theme = PROFILE_THEMES.find((item) => item.id === data.theme);
  qs(`#summary-name`).textContent = data.displayName || data.fullNameArabic || `—`;
  qs(`#summary-slug`).textContent = data.slug ? `${APP_CONFIG.profileBaseUrl}/${data.slug}/` : `—`;
  qs(`#summary-theme`).textContent = theme?.ar || `—`;
  qs(`#summary-package`).textContent = totals.selectedPackage?.nameAr || `—`;
  qs(`#summary-total`).textContent = formatMoney(totals.packagePrice + totals.addonTotal);
  qs(`#final-total`).textContent = formatMoney(totals.packagePrice + totals.addonTotal);
};
const saveDraft = debounce(() => {
  const data = getData();
  delete data.profilePhoto;
  delete data.companyLogo;
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ data, step, savedAt: Date.now() })); } catch { /* storage can be unavailable */ }
}, 250);
const restoreDraft = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) || `null`);
    if (!saved?.data) return;
    Object.entries(saved.data).forEach(([name, value]) => {
      if ([`addons`, `socialLinks`, `services`].includes(name)) return;
      const fields = qsa(`[name="${CSS.escape(name)}"]`, form);
      fields.forEach((field) => {
        if (field.type === `radio` || field.type === `checkbox`) field.checked = Array.isArray(value) ? value.includes(field.value) : field.value === value || value === `on`;
        else field.value = value;
      });
    });
    (saved.data.addons || []).forEach((id) => { const item = qs(`input[name="addons"][value="${CSS.escape(id)}"]`); if (item) item.checked = true; });
    Object.entries(saved.data.socialLinks || {}).forEach(([id, value]) => { const item = qs(`[name="social_${CSS.escape(id)}"]`); if (item) item.value = value; });
    if (Array.isArray(saved.data.services)) qs(`[name="services"]`).value = saved.data.services.join(`\n`);
    toast(`تم استعادة المسودة المحفوظة.`, `success`);
  } catch { localStorage.removeItem(DRAFT_KEY); }
};

const showStep = (next) => {
  step = Math.max(1, Math.min(TOTAL_STEPS, next));
  qsa(`.wizard-step`).forEach((item) => item.classList.toggle(`active`, Number(item.dataset.step) === step));
  qs(`#step-label`).textContent = `الخطوة ${step} من ${TOTAL_STEPS}`;
  const percent = Math.round((step / TOTAL_STEPS) * 100);
  qs(`#progress-percent`).textContent = `${percent}%`;
  qs(`#progress-bar`).style.width = `${percent}%`;
  qs(`#prev-step`).hidden = step === 1;
  qs(`#next-step`).hidden = step === TOTAL_STEPS;
  qs(`.wizard-actions`).hidden = step === TOTAL_STEPS;
  if (step === 7) renderReview();
  scrollTo({ top: 0, behavior: `smooth` });
  saveDraft();
};
const fieldsInStep = () => qsa(`.wizard-step[data-step="${step}"] input, .wizard-step[data-step="${step}"] select, .wizard-step[data-step="${step}"] textarea`).filter((field) => field.type !== `file`);
const validateCurrent = () => {
  let valid = true;
  fieldsInStep().forEach((field) => {
    const error = field.closest(`.field`)?.querySelector(`.field-error`);
    field.setAttribute(`aria-invalid`, String(!field.checkValidity()));
    if (!field.checkValidity()) { valid = false; if (error) error.textContent = field.validationMessage || `تحقق من هذا الحقل.`; }
    else if (error) error.textContent = ``;
  });
  if (step === 6 && !slugAvailable) { valid = false; toast(`تحقق من توفر الرابط أولا.`, `error`); }
  if (!valid) qs(`.wizard-step.active [aria-invalid="true"]`)?.focus();
  return valid;
};
const renderReview = () => {
  const data = getData();
  const totals = getTotals();
  qs(`#review-content`).innerHTML = `
    <section class="review-section"><h3>الهوية</h3><div class="review-list"><span>الاسم: <strong>${escapeHtml(data.displayName)}</strong></span><span>المسمى: <strong>${escapeHtml(data.jobTitleArabic)}</strong></span><span>الشركة: <strong>${escapeHtml(data.companyName || `—`)}</strong></span><span>اللغة: <strong>${escapeHtml(data.language)}</strong></span></div></section>
    <section class="review-section"><h3>التواصل</h3><div class="review-list"><span>الهاتف: <strong dir="ltr">${escapeHtml(data.phone)}</strong></span><span>البريد: <strong dir="ltr">${escapeHtml(data.email)}</strong></span><span>روابط التواصل: <strong>${Object.keys(data.socialLinks).length}</strong></span><span>الخدمات: <strong>${data.services.length}</strong></span></div></section>
    <section class="review-section"><h3>الرابط والطلب</h3><div class="review-list"><span>الرابط: <strong dir="ltr">${escapeHtml(data.slug)}</strong></span><span>الباقة: <strong>${escapeHtml(totals.selectedPackage?.nameAr || ``)}</strong></span><span>الإضافات: <strong>${totals.selectedAddons.length}</strong></span><span>الإجمالي: <strong>${formatMoney(totals.packagePrice + totals.addonTotal)}</strong></span></div></section>`;
};

const checkSlug = debounce(async () => {
  const input = qs(`#slug`);
  input.value = sanitizeSlug(input.value);
  const slug = input.value;
  const localError = validateSlug(slug);
  slugAvailable = false;
  qs(`#slug-preview`).textContent = `${APP_CONFIG.profileBaseUrl}/${slug || `your-name`}/`;
  if (localError) { qs(`#slug-status`).textContent = localError; return; }
  qs(`#slug-status`).textContent = `جاري التحقق من توفر الرابط...`;
  try {
    const result = await httpsCallable(functions, `checkSlug`)({ slug });
    slugAvailable = Boolean(result.data.available);
    qs(`#slug-status`).textContent = slugAvailable ? `الرابط متوفر ويمكن حجزه.` : `الرابط مستخدم. جرّب: ${(result.data.suggestions || []).join(`، `)}`;
    qs(`#slug-status`).style.color = slugAvailable ? `var(--success)` : `var(--danger)`;
  } catch (error) {
    qs(`#slug-status`).textContent = `تعذر التحقق الآن. تأكد من نشر Cloud Functions ثم أعد المحاولة.`;
    console.error(error);
  }
  updateSummary();
}, 500);

const uploadOrderFiles = async (orderId) => {
  const uploads = {};
  for (const [fieldId, folder] of [[`profilePhoto`, `profile-photo`], [`companyLogo`, `company-logo`]]) {
    const file = qs(`#${fieldId}`).files[0];
    if (!file) continue;
    assertUpload(file, `image`);
    const safeName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, `-`)}`;
    const fileRef = ref(storage, `orders/${orderId}/${folder}/${safeName}`);
    await uploadBytes(fileRef, file, { contentType: file.type });
    uploads[fieldId] = await getDownloadURL(fileRef);
  }
  return uploads;
};

form.addEventListener(`input`, () => { updateSummary(); saveDraft(); });
form.addEventListener(`change`, () => { updateSummary(); saveDraft(); });
qs(`#next-step`).addEventListener(`click`, () => { if (validateCurrent()) showStep(step + 1); });
qs(`#prev-step`).addEventListener(`click`, () => showStep(step - 1));
qs(`#slug`).addEventListener(`input`, checkSlug);
qs(`#shortBio`).addEventListener(`input`, (event) => { qs(`#bio-count`).textContent = event.target.value.length; });
[[`profilePhoto`,`profilePhotoName`],[`companyLogo`,`companyLogoName`]].forEach(([inputId,labelId]) => qs(`#${inputId}`).addEventListener(`change`, (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try { assertUpload(file, `image`); qs(`#${labelId}`).textContent = file.name; } catch (error) { event.target.value = ``; toast(error.message, `error`); }
}));
qs(`#reset-draft`).addEventListener(`click`, () => {
  if (!confirm(`سيتم حذف المعلومات المحفوظة على هذا الجهاز. هل تريد المتابعة؟`)) return;
  localStorage.removeItem(DRAFT_KEY); form.reset(); slugAvailable = false; showStep(1); updateSummary(); toast(`تم مسح المسودة.`);
});
form.addEventListener(`submit`, async (event) => {
  event.preventDefault();
  if (!validateCurrent()) return;
  const button = qs(`#submit-order`);
  setBusy(button, true, `جاري إنشاء الطلب...`);
  try {
    await ensureCustomerSession();
    const data = getData();
    const result = await httpsCallable(functions, `createOrder`)({ profile: data, slug: data.slug, packageId: data.packageId, addonIds: data.addons, referralSlug: data.referralSlug, customerNotes: data.customerNotes, consents: { accuracy: Boolean(data.consentAccuracy), publish: Boolean(data.consentPublish), terms: Boolean(data.consentTerms) } });
    const uploads = await uploadOrderFiles(result.data.orderId);
    if (Object.keys(uploads).length) await httpsCallable(functions, `attachOrderUploads`)({ orderId: result.data.orderId, trackingToken: result.data.trackingToken, uploads });
    localStorage.removeItem(DRAFT_KEY);
    sessionStorage.setItem(`contactme_order_${result.data.orderNumber}`, JSON.stringify(result.data));
    location.href = `payment.html?order=${encodeURIComponent(result.data.orderNumber)}&token=${encodeURIComponent(result.data.trackingToken)}`;
  } catch (error) {
    console.error(error);
    toast(error.message?.replace(/^Firebase:\s*/i, ``) || `تعذر إرسال الطلب. تحقق من الاتصال وإعداد Firebase.`, `error`);
    setBusy(button, false);
  }
});

renderSocials();
renderThemes();
loadCommercialConfig();
showStep(1);

