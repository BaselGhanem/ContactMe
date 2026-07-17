import { httpsCallable } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-functions.js";
import { functions } from "./firebase.js";
import { getQuery, qs, setBusy, toast } from "./utils.js";

qs(`#profileSlug`).value = getQuery(`slug`);
qs(`#editToken`).value = getQuery(`token`);
qs(`#change-form`).addEventListener(`submit`, async (event) => {
  event.preventDefault(); if (!event.currentTarget.reportValidity()) return;
  const button = qs(`#submit-change`); setBusy(button, true, `جاري الإرسال...`);
  try {
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    const result = await httpsCallable(functions, `submitChangeRequest`)(data);
    event.currentTarget.querySelectorAll(`input,select,textarea,button`).forEach((field) => field.disabled = true);
    const box = qs(`#change-result`); box.hidden = false; box.innerHTML = `<div class="empty-state"><h2>تم استلام طلب التعديل</h2><p>رقم الطلب: <strong dir="ltr">${result.data.requestNumber}</strong></p><p>سيتم مراجعة التغيير قبل تطبيقه على البطاقة.</p></div>`;
    toast(`تم إرسال طلب التعديل.`, `success`);
  } catch (error) { console.error(error); toast(error.message || `تعذر إرسال الطلب.`, `error`); setBusy(button, false); }
});

