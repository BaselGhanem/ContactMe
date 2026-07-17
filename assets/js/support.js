import { httpsCallable } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-functions.js";
import { functions } from "./firebase.js";
import { qs, setBusy, toast } from "./utils.js";

const section = qs(`main section`);
section.insertAdjacentHTML(`beforeend`, `
  <form id="support-form" class="form-stack" style="margin-top:34px">
    <h2 style="font-size:1.25rem">أرسل رسالة دعم</h2>
    <div class="form-grid">
      <div class="field"><label class="required">الاسم</label><input name="name" required maxlength="100"></div>
      <div class="field"><label class="required">البريد الإلكتروني</label><input name="email" type="email" required dir="ltr"></div>
      <div class="field"><label>رقم الهاتف</label><input name="phone" dir="ltr"></div>
      <div class="field"><label>رقم الطلب</label><input name="orderNumber" dir="ltr" placeholder="CM-2026-000001"></div>
      <div class="field field-full"><label>رمز التتبع عند وجود طلب</label><input name="trackingToken" dir="ltr"></div>
      <div class="field field-full"><label class="required">الرسالة</label><textarea name="message" required maxlength="1500"></textarea></div>
    </div><button id="support-submit" class="btn btn-primary" type="submit">إرسال الرسالة</button>
  </form>`);

qs(`#support-form`).addEventListener(`submit`, async (event) => {
  event.preventDefault(); if (!event.currentTarget.reportValidity()) return;
  const button = qs(`#support-submit`); setBusy(button, true, `جاري الإرسال...`);
  try {
    const result = await httpsCallable(functions, `submitSupportMessage`)(Object.fromEntries(new FormData(event.currentTarget).entries()));
    toast(`تم استلام رسالتك برقم ${result.data.ticketNumber}.`, `success`); event.currentTarget.reset();
  } catch (error) { console.error(error); toast(error.message || `تعذر إرسال الرسالة.`, `error`); }
  finally { setBusy(button, false); }
});
