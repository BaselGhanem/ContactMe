import { httpsCallable } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-functions.js";
import { functions } from "./firebase.js";
import { escapeHtml, formatDate, getQuery, qs, setBusy, toast } from "./utils.js";

const stages = [
  { id: `submitted`, title: `تم استلام الطلب` }, { id: `awaiting_payment`, title: `بانتظار تأكيد الدفع` },
  { id: `payment_under_review`, title: `الدفع قيد التحقق` }, { id: `profile_under_review`, title: `البطاقة قيد المراجعة` },
  { id: `approved`, title: `تم الاعتماد` }, { id: `published`, title: `تم النشر` }
];
const statusIndex = (status) => ({ draft:0, submitted:0, awaiting_payment:1, payment_claimed:2, payment_under_review:2, payment_rejected:1, payment_verified:3, profile_under_review:3, changes_required:3, approved:4, published:5, suspended:5 }[status] ?? 0);

const render = (data) => {
  const current = statusIndex(data.status);
  qs(`#status-result`).hidden = false;
  qs(`#status-result`).innerHTML = `<div style="margin-top:32px"><div class="card" style="padding:18px;background:var(--surface-soft);box-shadow:none"><div class="grid grid-2"><div><small class="muted">رقم الطلب</small><strong style="display:block" dir="ltr">${escapeHtml(data.orderNumber)}</strong></div><div><small class="muted">آخر تحديث</small><strong style="display:block">${formatDate(data.updatedAt)}</strong></div></div>${data.publicMessage ? `<p style="margin:14px 0 0">${escapeHtml(data.publicMessage)}</p>` : ``}</div><div class="status-steps">${stages.map((stage, index) => `<div class="status-step ${index < current ? `done` : index === current ? `current` : ``}"><div class="dot">${index < current ? `✓` : index + 1}</div><div><strong>${stage.title}</strong>${index === current ? `<p class="muted">المرحلة الحالية</p>` : ``}</div></div>`).join(``)}</div>${data.profileUrl ? `<a class="btn btn-primary" style="width:100%" href="${escapeHtml(data.profileUrl)}">فتح البطاقة المنشورة</a>` : ``}</div>`;
};

qs(`#status-form`).addEventListener(`submit`, async (event) => {
  event.preventDefault();
  const button = qs(`#check-status`); setBusy(button, true, `جاري التحقق...`);
  try {
    const form = new FormData(event.currentTarget);
    const result = await httpsCallable(functions, `getOrderStatus`)({ orderNumber: form.get(`orderNumber`), trackingToken: form.get(`trackingToken`) });
    render(result.data);
  } catch (error) { console.error(error); toast(`تعذر العثور على الطلب بهذه البيانات.`, `error`); }
  finally { setBusy(button, false); }
});

const queryOrder = getQuery(`order`); const queryToken = getQuery(`token`);
if (queryOrder) qs(`#orderNumber`).value = queryOrder;
if (queryToken) qs(`#trackingToken`).value = queryToken;
if (queryOrder && queryToken) qs(`#status-form`).requestSubmit();

