import { doc, getDoc } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js";
import { httpsCallable } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-functions.js";
import { db, functions } from "./firebase.js";
import { APP_CONFIG } from "./config.js";
import { t } from "./i18n.js";
import { downloadText, escapeHtml, getQuery, normalizePhone, qs, safeUrl, toast } from "./utils.js";
import { downloadQr, renderQr } from "./qr.js";

const root = qs(`#profile-root`);
let profile;
let language = `ar`;
let qrCanvas;

const demoProfile = Object.freeze({
  slug: `sample-ar`, status: `published`, language: `ar`, fullNameArabic: `ليث الخطيب`, fullNameEnglish: `Laith Al-Khatib`,
  displayName: `ليث الخطيب`, jobTitleArabic: `مستشار تطوير أعمال`, jobTitleEnglish: `Business Development Consultant`,
  companyName: `Northstar Consulting`, shortBio: `أساعد الشركات على بناء استراتيجيات مبيعات قابلة للقياس وتحويل الفرص إلى نمو مستدام.`,
  phone: `+962790000000`, whatsapp: `+962790000000`, email: `laith@example.com`, website: `https://example.com`,
  address: `عمان، الأردن`, mapsLink: `https://maps.google.com`, services: [`استراتيجية المبيعات`, `تطوير فرق العمل`, `تحليل الأداء`],
  socialLinks: { linkedin: `https://linkedin.com`, instagram: `https://instagram.com` }, theme: `corporate-teal`, customColor: `#099999`,
  verified: true, profilePhoto: ``, companyLogo: ``, files: [], publishedAt: new Date().toISOString(), referralEnabled: true
});

const getSlug = () => {
  const querySlug = getQuery(`slug`);
  if (querySlug) return querySlug.toLowerCase();
  const parts = location.pathname.split(`/`).filter(Boolean);
  const repoIndex = parts.findIndex((part) => part.toLowerCase() === APP_CONFIG.repositoryName.toLowerCase());
  return (repoIndex >= 0 ? parts[repoIndex + 1] : parts.at(-1))?.toLowerCase() || ``;
};
const localized = (arKey, enKey, fallbackKey = ``) => {
  if (language === `en`) return profile[enKey] || profile[arKey] || profile[fallbackKey] || ``;
  return profile[arKey] || profile[enKey] || profile[fallbackKey] || ``;
};
const icon = (value) => `<span aria-hidden="true">${value}</span>`;
const action = (id, href, symbol, label, download = false) => href ? `<a class="quick-action" data-event="${id}" href="${escapeHtml(href)}" ${download ? `download` : ``}>${icon(symbol)}<span>${escapeHtml(label)}</span></a>` : ``;

const visitorId = () => {
  const key = `contactme_visitor_id`;
  let id = localStorage.getItem(key);
  if (!id) { id = crypto.randomUUID(); localStorage.setItem(key, id); }
  return id;
};
const track = (eventName) => {
  if (!profile?.slug || profile.analyticsEnabled === false) return;
  httpsCallable(functions, `trackProfileEvent`)({ slug: profile.slug, eventName, visitorId: visitorId(), referrer: document.referrer.slice(0, 300) }).catch(() => {});
};
const buildVcard = () => {
  const name = localized(`fullNameArabic`, `fullNameEnglish`, `displayName`);
  const lines = [`BEGIN:VCARD`, `VERSION:3.0`, `FN:${name}`, `N:${name};;;;`];
  if (profile.companyName) lines.push(`ORG:${profile.companyName}`);
  const title = localized(`jobTitleArabic`, `jobTitleEnglish`); if (title) lines.push(`TITLE:${title}`);
  if (profile.phone) lines.push(`TEL;TYPE=CELL:${normalizePhone(profile.phone)}`);
  if (profile.whatsapp && profile.whatsapp !== profile.phone) lines.push(`TEL;TYPE=OTHER:${normalizePhone(profile.whatsapp)}`);
  if (profile.email) lines.push(`EMAIL:${profile.email}`);
  if (profile.website) lines.push(`URL:${profile.website}`);
  if (profile.address) lines.push(`ADR:;;${profile.address};;;;`);
  lines.push(`URL:${APP_CONFIG.profileBaseUrl}/${profile.slug}/`, `NOTE:Digital business card`, `END:VCARD`);
  return lines.map((line) => line.replace(/\r?\n/g, ` `)).join(`\r\n`);
};

const render = () => {
  language = profile.language === `en` ? `en` : (localStorage.getItem(`contactme_profile_language`) || `ar`);
  if (profile.language !== `bilingual`) language = profile.language || `ar`;
  document.documentElement.lang = language;
  document.documentElement.dir = language === `ar` ? `rtl` : `ltr`;
  document.title = `${localized(`fullNameArabic`, `fullNameEnglish`, `displayName`)} | Contact Me`;
  const profileUrl = `${APP_CONFIG.profileBaseUrl}/${profile.slug}/`;
  const phone = normalizePhone(profile.phone);
  const whatsapp = normalizePhone(profile.whatsapp || profile.phone).replace(/^\+/, ``);
  const avatar = profile.profilePhoto ? `<img class="profile-avatar" src="${escapeHtml(profile.profilePhoto)}" alt="${escapeHtml(localized(`fullNameArabic`,`fullNameEnglish`,`displayName`))}" loading="eager">` : `<div class="profile-avatar" style="display:grid;place-items:center;font-size:2rem;font-weight:800;color:var(--profile-accent)">${escapeHtml(localized(`fullNameArabic`,`fullNameEnglish`,`displayName`).split(/\s+/).map((item) => item[0]).slice(0,2).join(``))}</div>`;
  const socialLinks = Object.entries(profile.socialLinks || {}).filter(([,value]) => safeUrl(value));
  const files = Array.isArray(profile.files) ? profile.files.filter((item) => safeUrl(item.url)) : [];
  const canSwitch = profile.language === `bilingual`;
  root.className = `profile-shell theme-${profile.theme || `corporate-teal`}`;
  root.style.setProperty(`--profile-accent`, profile.customColor || `#099999`);
  root.style.setProperty(`--profile-radius`, profile.buttonShape === `pill` ? `999px` : profile.buttonShape === `square` ? `9px` : `17px`);
  root.innerHTML = `
    <section class="profile-cover" ${profile.coverImage ? `style="background-image:linear-gradient(rgba(7,63,66,.25),rgba(7,63,66,.25)),url('${escapeHtml(profile.coverImage)}');background-size:cover;background-position:center"` : ``}>
      <div class="profile-toolbar"><button id="profile-share" class="icon-btn" aria-label="${t(language,`share`)}">↗</button>${canSwitch ? `<button id="language-toggle" class="icon-btn" aria-label="Language">${language === `ar` ? `EN` : `ع`}</button>` : `<span></span>`}</div>
    </section>
    <div class="profile-main">${avatar}${profile.companyLogo ? `<img class="profile-company-logo" src="${escapeHtml(profile.companyLogo)}" alt="${escapeHtml(profile.companyName || ``)}">` : ``}
      <header class="profile-identity"><h1>${escapeHtml(localized(`fullNameArabic`,`fullNameEnglish`,`displayName`))} ${profile.verified ? `<span class="verified" title="Verified">✓</span>` : ``}</h1><div class="title">${escapeHtml(localized(`jobTitleArabic`,`jobTitleEnglish`))}</div>${profile.companyName ? `<div class="muted">${escapeHtml(profile.companyName)}</div>` : ``}${profile.shortBio ? `<p class="bio">${escapeHtml(profile.shortBio)}</p>` : ``}</header>
      <nav class="quick-actions" aria-label="Contact actions">
        ${action(`call`, phone ? `tel:${phone}` : ``, `☎`, t(language,`call`))}
        ${action(`whatsapp`, whatsapp ? `https://wa.me/${whatsapp}` : ``, `◉`, t(language,`whatsapp`))}
        ${action(`email`, profile.email ? `mailto:${profile.email}` : ``, `✉`, t(language,`email`))}
        <button id="save-contact" class="quick-action">${icon(`⇩`)}<span>${escapeHtml(t(language,`saveContact`))}</span></button>
        <button id="show-qr" class="quick-action">${icon(`▦`)}<span>${escapeHtml(t(language,`qr`))}</span></button>
      </nav>
      ${(profile.website || profile.mapsLink || profile.bookingLink) ? `<section class="profile-section"><div class="link-list">${profile.website ? `<a class="profile-link" data-event="website" href="${escapeHtml(safeUrl(profile.website))}" target="_blank" rel="noopener"><span>${t(language,`website`)}</span><span>↗</span></a>` : ``}${profile.mapsLink ? `<a class="profile-link" data-event="location" href="${escapeHtml(safeUrl(profile.mapsLink))}" target="_blank" rel="noopener"><span>${t(language,`location`)}</span><span>↗</span></a>` : ``}${profile.bookingLink ? `<a class="profile-link" data-event="booking" href="${escapeHtml(safeUrl(profile.bookingLink))}" target="_blank" rel="noopener"><span>${t(language,`booking`)}</span><span>↗</span></a>` : ``}</div></section>` : ``}
      ${profile.services?.length ? `<section class="profile-section"><h2>${t(language,`services`)}</h2><div class="service-list">${profile.services.map((service) => `<div class="service-item">${escapeHtml(service)}</div>`).join(``)}</div></section>` : ``}
      ${socialLinks.length ? `<section class="profile-section"><h2>Social</h2><div class="social-grid">${socialLinks.map(([name,url]) => `<a class="social-link" data-event="${escapeHtml(name)}" href="${escapeHtml(safeUrl(url))}" target="_blank" rel="noopener">${escapeHtml(name[0].toUpperCase()+name.slice(1))}</a>`).join(``)}</div></section>` : ``}
      ${files.length ? `<section class="profile-section"><h2>${t(language,`portfolio`)}</h2><div class="link-list">${files.map((file) => `<a class="profile-link" data-event="file_download" href="${escapeHtml(safeUrl(file.url))}" target="_blank" rel="noopener"><span>${escapeHtml(file.label || t(language,`download`))}</span><span>⇩</span></a>`).join(``)}</div></section>` : ``}
      <aside class="referral-card"><strong>بدك تعمل بطاقة رقمية مثل هاي؟</strong><br><a class="btn" href="order.html?ref=${encodeURIComponent(profile.slug)}">اعمل بطاقتك الآن</a></aside>
    </div><footer class="profile-footer">${t(language,`poweredBy`)}</footer>`;
  qs(`#save-contact`).addEventListener(`click`, () => { downloadText(buildVcard(), `${profile.slug}.vcf`, `text/vcard;charset=utf-8`); track(`save_contact`); });
  qs(`#profile-share`).addEventListener(`click`, async () => {
    if (navigator.share) await navigator.share({ title: document.title, url: profileUrl }); else { await navigator.clipboard.writeText(profileUrl); toast(t(language,`copied`), `success`); }
    track(`share`);
  });
  qs(`#show-qr`).addEventListener(`click`, async () => { qs(`#qr-modal`).classList.add(`open`); qrCanvas = await renderQr(qs(`#qr-container`), profileUrl, { color: profile.customColor }); track(`qr_open`); });
  qs(`#language-toggle`)?.addEventListener(`click`, () => { language = language === `ar` ? `en` : `ar`; localStorage.setItem(`contactme_profile_language`, language); render(); });
  root.addEventListener(`click`, (event) => { const target = event.target.closest(`[data-event]`); if (target) track(target.dataset.event); });
  qsaModalHandlers();
  track(`view`);
};
const qsaModalHandlers = () => {
  document.querySelectorAll(`[data-close-modal]`).forEach((button) => button.addEventListener(`click`, () => button.closest(`.modal`).classList.remove(`open`)));
  qs(`#download-qr`)?.addEventListener(`click`, () => { if (qrCanvas) downloadQr(qrCanvas, `${profile.slug}-qr.png`); track(`qr_download`); });
};

const showState = (message, retry = false) => { root.innerHTML = `<div class="error-state"><img src="assets/icons/logo.svg" width="64" alt="" style="margin:20px auto"><h1 style="font-size:1.5rem">${escapeHtml(message)}</h1>${retry ? `<button class="btn btn-primary" onclick="location.reload()">${t(`ar`,`retry`)}</button>` : ``}</div>`; };
const load = async () => {
  const slug = getSlug();
  if (getQuery(`clean`) === `1`) history.replaceState({}, ``, `${APP_CONFIG.baseUrl}/${encodeURIComponent(slug)}/`);
  if (!slug) { showState(t(`ar`,`notFound`)); return; }
  if ([`sample-ar`, `basel-demo`].includes(slug)) { profile = { ...demoProfile, slug }; render(); return; }
  try {
    const snapshot = await getDoc(doc(db, `publicProfiles`, slug));
    if (!snapshot.exists()) { showState(t(`ar`,`notFound`)); return; }
    profile = { slug: snapshot.id, ...snapshot.data() };
    if (profile.status === `redirect` && profile.redirectTo) { location.replace(`${APP_CONFIG.baseUrl}/${encodeURIComponent(profile.redirectTo)}/`); return; }
    if (profile.status === `suspended`) { showState(t(`ar`,`unavailable`)); return; }
    if (profile.status !== `published`) { showState(t(`ar`,`notFound`)); return; }
    render();
  } catch (error) { console.error(error); showState(`تعذر تحميل البطاقة. تحقق من الاتصال وحاول مجددا.`, true); }
};
load();
