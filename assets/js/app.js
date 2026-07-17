import { collection, getDocs, orderBy, query, where } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js";
import { db } from "./firebase.js";
import { APP_CONFIG } from "./config.js";
import { formatMoney } from "./utils.js";

document.querySelector(`#year`).textContent = new Date().getFullYear();

const fallbackPackages = [
  { id: `basic`, nameAr: `الأساسية`, price: 15, descriptionAr: `بطاقة عملية بالأساسيات` },
  { id: `professional`, nameAr: `الاحترافية`, price: 25, descriptionAr: `الاختيار الأنسب للمحترفين`, featured: true },
  { id: `premium`, nameAr: `المميزة`, price: 40, descriptionAr: `تخصيص وتحليلات موسعة` },
  { id: `company`, nameAr: `الشركات`, price: 75, descriptionAr: `حل للفرق والشركات` }
];

const loadPricing = async () => {
  const grid = document.querySelector(`#pricing-grid`);
  if (!grid) return;
  let packages = fallbackPackages;
  try {
    const snapshot = await getDocs(query(collection(db, `pricing`), where(`active`, `==`, true), orderBy(`sortOrder`, `asc`)));
    if (!snapshot.empty) packages = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  } catch (error) {
    console.warn(`Pricing fallback used:`, error.code || error.message);
  }
  grid.innerHTML = packages.map((item) => `
    <article class="card pricing-card ${item.featured ? `featured` : ``}">
      <span class="badge ${item.featured ? `badge-success` : ``}">${item.nameAr || item.id}</span>
      <div class="price">${formatMoney(item.price, item.currency || APP_CONFIG.currency)}</div>
      <p class="muted">${item.descriptionAr || ``}</p>
      <a class="btn ${item.featured ? `btn-primary` : `btn-ghost`}" href="order.html?package=${encodeURIComponent(item.id)}">اختر الباقة</a>
    </article>`).join(``);
};

loadPricing();

