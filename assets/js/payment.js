import { httpsCallable } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-functions.js";
import { functions } from "./firebase.js";
import { APP_CONFIG } from "./config.js";
import { assertUpload, escapeHtml, formatMoney, getQuery, qs, setBusy, toast } from "./utils.js";

const orderNumber = getQuery(`order`);
const trackingToken = getQuery(`token`);
let orderData;

const readAsDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error(`تعذر قراءة صورة الدفع.`));
  reader.readAsDataURL(file);
});

const loadOrder = async () => {
  if (!orderNumber || !trackingToken) {
    qs(`#payment-summary`).innerHTML = `<div class="error-state">رابط الدفع غير مكتمل. افتح الصفحة من نتيجة إرسال الطلب.</div>`;
    qs(`#payment-form`).hidden = true;
    return;
  }
  try {
    const result = await httpsCallable(functions, `getOrderForPayment`)({ orderNumber, trackingToken });
    orderData = result.data;
    qs(`#paymentAmount`).value = Number(orderData.amountDue || 0).toFixed(2);
    qs(`#paymentDate`).valueAsDate = new Date();
    let savedOrder = null;
    try { savedOrder = JSON.parse(sessionStorage.getItem(`contactme_order_${orderNumber}`) || `null`); } catch { savedOrder = null; }
    qs(`#payment-summary`).innerHTML = `
      <div class="grid grid-2"><div><small class="muted">رقم الطلب</small><h2 dir="ltr">${escapeHtml(orderData.orderNumber)}</h2></div><div><small class="muted">المبلغ المطلوب</small><h2>${formatMoney(orderData.amountDue, orderData.currency)}</h2></div></div>
      <div class="card" style="background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.18);padding:14px"><small class="muted">حوّل إلى CliQ Alias</small><div style="display:flex;justify-content:space-between;align-items:center;gap:12px"><strong id="cliq-alias" style="font-size:1.4rem" dir="ltr">${escapeHtml(orderData.cliqAlias || APP_CONFIG.cliqAlias)}</strong><button id="copy-alias" class="btn btn-ghost" type="button">نسخ</button></div></div>
      <p style="margin:14px 0 0">اكتب رقم الطلب <strong dir="ltr">${escapeHtml(orderData.orderNumber)}</strong> في ملاحظات الحوالة إن أمكن.</p>
      ${savedOrder?.editToken ? `<div class="card" style="margin-top:14px;padding:14px;background:#fff;color:var(--ink)"><small class="muted">رمز تعديل البطاقة — احفظه بمكان آمن</small><div style="display:flex;align-items:center;gap:10px;justify-content:space-between"><code id="edit-token" dir="ltr" style="word-break:break-all">${escapeHtml(savedOrder.editToken)}</code><button id="copy-edit-token" class="btn btn-soft" type="button">نسخ</button></div></div>` : ``}`;
    qs(`#copy-alias`).addEventListener(`click`, async () => { await navigator.clipboard.writeText(orderData.cliqAlias || APP_CONFIG.cliqAlias); toast(`تم نسخ CliQ Alias.`, `success`); });
    qs(`#copy-edit-token`)?.addEventListener(`click`, async () => { await navigator.clipboard.writeText(savedOrder.editToken); toast(`تم نسخ رمز التعديل.`, `success`); });
  } catch (error) {
    console.error(error);
    qs(`#payment-summary`).innerHTML = `<div class="error-state">تعذر التحقق من رابط الطلب. تأكد من رقم الطلب ورمز التتبع.</div>`;
    qs(`#payment-form`).hidden = true;
  }
};

qs(`#paymentProof`).addEventListener(`change`, (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try { assertUpload(file, `image`); qs(`#paymentProofName`).textContent = file.name; }
  catch (error) { event.target.value = ``; toast(error.message, `error`); }
});

qs(`#payment-form`).addEventListener(`submit`, async (event) => {
  event.preventDefault();
  if (!event.currentTarget.reportValidity()) return;
  const button = qs(`#confirm-payment`);
  setBusy(button, true, `جاري إرسال التأكيد...`);
  try {
    const formData = new FormData(event.currentTarget);
    const proof = qs(`#paymentProof`).files[0];
    const proofData = proof ? await readAsDataUrl(proof) : ``;
    const result = await httpsCallable(functions, `submitPaymentClaim`)({
      orderNumber, trackingToken, payerName: formData.get(`payerName`), payerPhone: formData.get(`payerPhone`),
      amount: Number(formData.get(`paymentAmount`)), paymentDate: formData.get(`paymentDate`),
      paymentTime: formData.get(`paymentTime`) || ``, reference: formData.get(`paymentReference`) || ``,
      notes: formData.get(`paymentNotes`) || ``, proofData, proofContentType: proof?.type || ``, proofName: proof?.name || ``
    });
    event.currentTarget.hidden = true;
    const box = qs(`#payment-result`);
    box.hidden = false;
    box.innerHTML = `<div class="empty-state"><div style="font-size:3rem">✓</div><h2>تم استلام تأكيدك</h2><p>سيتم التحقق من الدفع قبل تفعيل البطاقة.</p><a class="btn btn-primary" href="status.html?order=${encodeURIComponent(orderNumber)}&token=${encodeURIComponent(trackingToken)}">تابع حالة الطلب</a></div>`;
    toast(result.data.message || `تم إرسال التأكيد.`, `success`);
  } catch (error) {
    console.error(error); toast(error.message || `تعذر إرسال تأكيد الدفع.`, `error`); setBusy(button, false);
  }
});

loadOrder();
