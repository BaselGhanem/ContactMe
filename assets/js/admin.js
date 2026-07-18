import { browserLocalPersistence, browserSessionPersistence, onAuthStateChanged, setPersistence, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js";
import { collection, doc, getDoc, getDocs, limit, orderBy, query, where } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js";
import { auth, db } from "./firebase.js";
import { adminDashboardMetrics, adminListCatalog, adminListOrders, adminSaveCatalogItem, adminTransition, adminUpdateOrder, adminUpdateSupportMessage, updateSettings } from "./data-service.js";
import { APP_CONFIG, ORDER_STATUSES, PROFILE_THEMES } from "./config.js";
import { debounce, downloadText, escapeHtml, formatDate, formatMoney, getQuery, qs, qsa, setBusy, toast } from "./utils.js";

const isLogin = location.pathname.endsWith(`/admin/login.html`);
const page = document.body.dataset.adminPage || (isLogin ? `login` : ``);
let adminProfile;
let orderRows = [];
let nextPageToken = ``;
let pageStack = [];

const statusLabels = Object.freeze({
  draft:`مسودة`, submitted:`طلب جديد`, awaiting_payment:`بانتظار الدفع`, payment_claimed:`تم ادعاء الدفع`,
  payment_under_review:`الدفع قيد التحقق`, payment_rejected:`الدفع مرفوض`, payment_verified:`تم التحقق من الدفع`,
  profile_under_review:`المحتوى قيد المراجعة`, changes_required:`تعديلات مطلوبة`, approved:`معتمد`,
  published:`منشور`, suspended:`موقوف`, cancelled:`ملغي`, rejected:`مرفوض`, expired:`منتهي`
});
const badge = (status) => `<span class="badge ${[`published`,`approved`,`payment_verified`].includes(status) ? `badge-success` : [`payment_claimed`,`payment_under_review`,`awaiting_payment`].includes(status) ? `badge-warning` : [`rejected`,`suspended`,`payment_rejected`].includes(status) ? `badge-danger` : ``}">${escapeHtml(statusLabels[status] || status)}</span>`;
const getAdmin = async (user) => {
  const snapshot = await getDoc(doc(db, `admins`, user.uid));
  if (!snapshot.exists() || snapshot.data().active === false) throw new Error(`لا يوجد حساب إدارة فعال لهذا المستخدم.`);
  return { uid: user.uid, email: user.email, ...snapshot.data() };
};
const guard = () => new Promise((resolve) => {
  onAuthStateChanged(auth, async (user) => {
    if (!user) { if (!isLogin) location.replace(`login.html?return=${encodeURIComponent(location.href)}`); else resolve(null); return; }
    try {
      adminProfile = await getAdmin(user);
      if (isLogin) { location.replace(getQuery(`return`) || `index.html`); return; }
      qs(`#admin-identity`) && (qs(`#admin-identity`).textContent = `${adminProfile.name || user.email} • ${adminProfile.role}`);
      resolve(adminProfile);
    } catch (error) {
      await signOut(auth);
      if (!isLogin) location.replace(`login.html`);
      qs(`#login-error`) && (qs(`#login-error`).textContent = error.message);
      resolve(null);
    }
  });
});

const wireChrome = () => {
  qs(`[data-menu]`)?.addEventListener(`click`, () => qs(`#admin-sidebar`).classList.toggle(`open`));
  qs(`#logout-button`)?.addEventListener(`click`, async () => { await signOut(auth); location.replace(`login.html`); });
  qsa(`[data-close-modal]`).forEach((button) => button.addEventListener(`click`, () => button.closest(`.modal`).classList.remove(`open`)));
};
const loginPage = () => {
  qs(`#admin-login-form`).addEventListener(`submit`, async (event) => {
    event.preventDefault(); const button = qs(`#login-button`); setBusy(button, true, `جاري الدخول...`); qs(`#login-error`).textContent = ``;
    try {
      const data = new FormData(event.currentTarget);
      await setPersistence(auth, data.get(`remember`) ? browserLocalPersistence : browserSessionPersistence);
      await signInWithEmailAndPassword(auth, data.get(`email`), data.get(`password`));
    } catch (error) { console.error(error); qs(`#login-error`).textContent = `بيانات الدخول غير صحيحة أو الحساب غير مخول.`; setBusy(button, false); }
  });
};

const orderRow = (item, withSelect = false) => `<tr>${withSelect ? `<td data-label="تحديد"><input type="checkbox" data-order-check value="${item.id}"></td>` : ``}<td data-label="رقم الطلب"><strong dir="ltr">${escapeHtml(item.orderNumber)}</strong></td><td data-label="العميل">${escapeHtml(item.profile?.displayName || item.profile?.fullNameArabic || `—`)}</td>${withSelect ? `<td data-label="الهاتف" dir="ltr">${escapeHtml(item.profile?.phone || `—`)}</td><td data-label="الرابط" dir="ltr">${escapeHtml(item.slug || `—`)}</td>` : ``}<td data-label="الحالة">${badge(item.status)}</td><td data-label="المبلغ">${formatMoney(item.amountDue,item.currency)}</td><td data-label="التاريخ">${formatDate(item.createdAt)}</td><td><a class="btn btn-ghost" href="order.html?id=${encodeURIComponent(item.id)}">تفاصيل</a></td></tr>`;

const dashboardPage = async () => {
  const [metricsResult, recentSnapshot] = await Promise.all([
    adminDashboardMetrics(),
    getDocs(query(collection(db, `orders`), orderBy(`createdAt`,`desc`), limit(10)))
  ]);
  const metrics = metricsResult;
  qs(`#metrics`).innerHTML = [
    [`طلبات جديدة`, metrics.newOrders], [`بانتظار الدفع`, metrics.awaitingPayment],
    [`ادعاء دفع`, metrics.paymentClaimed], [`بطاقات منشورة`, metrics.publishedProfiles]
  ].map(([label,value]) => `<article class="card metric-card"><span class="muted">${label}</span><div class="value">${Number(value || 0).toLocaleString(`ar-JO`)}</div></article>`).join(``);
  const rows = recentSnapshot.docs.map((item) => ({ id:item.id,...item.data() }));
  qs(`#recent-orders`).innerHTML = rows.length ? rows.map((item) => orderRow(item)).join(``) : `<tr><td colspan="6"><div class="empty-state">لا توجد طلبات حتى الآن.</div></td></tr>`;
};

const filtersPayload = () => ({
  search: qs(`#filter-search`).value.trim(), status: qs(`#filter-status`).value, theme: qs(`#filter-theme`).value,
  from: qs(`#filter-from`).value, to: qs(`#filter-to`).value, pageToken: pageStack.at(-1) || ``, pageSize:25
});
const loadOrders = async () => {
  qs(`#orders-body`).innerHTML = `<tr><td colspan="9"><div class="skeleton" style="height:58px"></div></td></tr>`;
  try {
    const result = await adminListOrders(filtersPayload());
    orderRows = result.orders || []; nextPageToken = result.nextPageToken || ``;
    qs(`#orders-body`).innerHTML = orderRows.length ? orderRows.map((item) => orderRow(item,true)).join(``) : `<tr><td colspan="9"><div class="empty-state">لا توجد نتائج مطابقة.</div></td></tr>`;
    qs(`#orders-count`).textContent = `عرض ${orderRows.length} طلب`;
    qs(`#prev-page`).disabled = pageStack.length === 0; qs(`#next-page`).disabled = !nextPageToken;
    refreshDynamicOptions();
  } catch (error) { console.error(error); qs(`#orders-body`).innerHTML = `<tr><td colspan="9"><div class="error-state">تعذر تحميل الطلبات.</div></td></tr>`; }
};
const refreshDynamicOptions = () => {
  const statuses = [...new Set(orderRows.map((item) => item.status))]; const currentStatus = qs(`#filter-status`).value;
  qs(`#filter-status`).innerHTML = `<option value="">كل الحالات</option>${statuses.map((status) => `<option value="${status}" ${status===currentStatus?`selected`:``}>${statusLabels[status]||status}</option>`).join(``)}`;
  const themes = [...new Set(orderRows.map((item) => item.profile?.theme).filter(Boolean))]; const currentTheme = qs(`#filter-theme`).value;
  qs(`#filter-theme`).innerHTML = `<option value="">كل التصاميم</option>${themes.map((theme) => `<option value="${theme}" ${theme===currentTheme?`selected`:``}>${PROFILE_THEMES.find((item)=>item.id===theme)?.ar||theme}</option>`).join(``)}`;
};
const ordersPage = () => {
  const now = new Date(); qs(`#filter-from`).value = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,`0`)}-01`; qs(`#filter-to`).value = now.toISOString().slice(0,10);
  const reload = debounce(() => { pageStack=[]; loadOrders(); },450);
  [`filter-search`,`filter-status`,`filter-theme`,`filter-from`,`filter-to`].forEach((id) => qs(`#${id}`).addEventListener(id===`filter-search`?`input`:`change`,reload));
  qs(`#clear-filters`).addEventListener(`click`,()=>{ qs(`#filter-search`).value=``;qs(`#filter-status`).value=``;qs(`#filter-theme`).value=``;qs(`#filter-from`).value=``;qs(`#filter-to`).value=``;pageStack=[];loadOrders(); });
  qs(`#next-page`).addEventListener(`click`,()=>{ if(nextPageToken){pageStack.push(nextPageToken);loadOrders();} });
  qs(`#prev-page`).addEventListener(`click`,()=>{pageStack.pop();loadOrders();});
  qs(`#select-all`).addEventListener(`change`,(event)=>qsa(`[data-order-check]`).forEach((item)=>item.checked=event.target.checked));
  qs(`#export-orders`).addEventListener(`click`,()=>{
    const headers=[`Order Number`,`Customer`,`Phone`,`Slug`,`Status`,`Amount`,`Currency`,`Created At`];
    const quote=(value)=>`"${String(value??``).replaceAll(`"`,`""`)}"`;
    const csv=[headers,...orderRows.map((item)=>[item.orderNumber,item.profile?.displayName||item.profile?.fullNameArabic,item.profile?.phone,item.slug,item.status,item.amountDue,item.currency,item.createdAt])].map((row)=>row.map(quote).join(`,`)).join(`\r\n`);
    downloadText(`\ufeff${csv}`,`contactme-orders-${new Date().toISOString().slice(0,10)}.csv`,`text/csv;charset=utf-8`);
  });
  loadOrders();
};

const detailItem = (label,value,dir=``) => `<div class="detail-item"><small>${label}</small><strong ${dir?`dir="${dir}"`:``}>${escapeHtml(value||`—`)}</strong></div>`;
let currentOrder;
const actionMap = Object.freeze({ start_payment_review:`بدء مراجعة الدفع`, verify_payment:`اعتماد الدفع`, reject_payment:`رفض الدفع`, start_profile_review:`بدء مراجعة المحتوى`, request_changes:`طلب تعديلات`, approve_profile:`اعتماد المحتوى`, publish_profile:`نشر البطاقة`, suspend_profile:`إيقاف البطاقة`, reactivate_profile:`إعادة تفعيل البطاقة`, reject_order:`رفض الطلب`, archive_order:`إلغاء وأرشفة الطلب` });
const availableActions = (status) => {
  const actions=[];
  if (status===`payment_claimed`) actions.push(`start_payment_review`);
  if ([`payment_claimed`,`payment_under_review`].includes(status)) actions.push(`verify_payment`,`reject_payment`);
  if (status===`payment_verified`) actions.push(`start_profile_review`);
  if ([`payment_verified`,`profile_under_review`,`changes_required`].includes(status)) actions.push(`request_changes`,`approve_profile`);
  if (status===`approved`) actions.push(`publish_profile`);
  if (status===`published`) actions.push(`suspend_profile`);
  if (status===`suspended`) actions.push(`reactivate_profile`);
  if ([`draft`,`submitted`,`awaiting_payment`,`payment_rejected`].includes(status)) actions.push(`archive_order`);
  if (![`published`,`suspended`,`rejected`,`cancelled`].includes(status)) actions.push(`reject_order`);
  return actions;
};
const orderDetailPage = async () => {
  const id=getQuery(`id`); if(!id){qs(`#order-detail`).innerHTML=`<div class="error-state">رقم الطلب غير موجود.</div>`;return;}
  const [orderSnap,auditSnap]=await Promise.all([
    getDoc(doc(db,`orders`,id)),getDocs(query(collection(db,`auditLogs`),where(`entityId`,`==`,id),orderBy(`timestamp`,`desc`),limit(30)))
  ]);
  if(!orderSnap.exists()){qs(`#order-detail`).innerHTML=`<div class="error-state">الطلب غير موجود.</div>`;return;}
  const baseOrder={id:orderSnap.id,...orderSnap.data()};
  const [statusSnap,paymentSnap]=await Promise.all([getDoc(doc(db,`orderStatus`,baseOrder.statusId)),getDoc(doc(db,`paymentClaims`,baseOrder.statusId))]);
  currentOrder={...baseOrder,status:statusSnap.exists()?statusSnap.data().status:baseOrder.status}; const p=currentOrder.profile||{}; const payment=paymentSnap.exists()?paymentSnap.data():null;
  qs(`#order-title`).textContent=`الطلب ${currentOrder.orderNumber}`;
  qs(`#order-detail`).innerHTML=`<div><section class="card detail-section"><div style="display:flex;justify-content:space-between;gap:12px;align-items:start"><div><span class="eyebrow">${escapeHtml(currentOrder.orderNumber)}</span><h2>${escapeHtml(p.displayName||p.fullNameArabic||`—`)}</h2></div>${badge(currentOrder.status)}</div><div class="detail-list">${detailItem(`الاسم بالعربية`,p.fullNameArabic)}${detailItem(`الاسم بالإنجليزية`,p.fullNameEnglish,`ltr`)}${detailItem(`المسمى`,p.jobTitleArabic)}${detailItem(`الشركة`,p.companyName)}${detailItem(`الهاتف`,p.phone,`ltr`)}${detailItem(`البريد`,p.email,`ltr`)}${detailItem(`الرابط`,currentOrder.slug,`ltr`)}${detailItem(`التصميم`,p.theme)}${detailItem(`الباقة`,currentOrder.packageId)}${detailItem(`المبلغ`,formatMoney(currentOrder.amountDue,currentOrder.currency))}</div>${p.shortBio?`<div style="margin-top:18px"><small class="muted">النبذة</small><p>${escapeHtml(p.shortBio)}</p></div>`:``}</section><section class="card detail-section"><h3>الدفع</h3>${payment?`<div class="detail-list">${detailItem(`اسم الدافع`,payment.payerName)}${detailItem(`الهاتف`,payment.payerPhone,`ltr`)}${detailItem(`المبلغ`,formatMoney(payment.amount,currentOrder.currency))}${detailItem(`التاريخ`,`${payment.paymentDate||``} ${payment.paymentTime||``}`)}${detailItem(`المرجع`,payment.reference,`ltr`)}</div>`:`<div class="empty-state">لم يرسل العميل تأكيد دفع بعد.</div>`}</section><section class="card detail-section"><h3>تعديل بيانات البطاقة وNFC</h3><form id="edit-order-form" class="form-grid"><div class="field"><label>الاسم الظاهر</label><input name="displayName" value="${escapeHtml(p.displayName||``)}" required></div><div class="field"><label>الاسم بالعربية</label><input name="fullNameArabic" value="${escapeHtml(p.fullNameArabic||``)}" required></div><div class="field"><label>المسمى</label><input name="jobTitleArabic" value="${escapeHtml(p.jobTitleArabic||``)}"></div><div class="field"><label>الشركة</label><input name="companyName" value="${escapeHtml(p.companyName||``)}"></div><div class="field"><label>الهاتف</label><input name="phone" value="${escapeHtml(p.phone||``)}" dir="ltr" required></div><div class="field"><label>البريد</label><input name="email" type="email" value="${escapeHtml(p.email||``)}" dir="ltr" required></div><div class="field"><label>الرابط</label><input name="slug" value="${escapeHtml(currentOrder.slug)}" dir="ltr" required></div><div class="field"><label>التصميم</label><select name="theme">${PROFILE_THEMES.map((theme)=>`<option value="${theme.id}" ${theme.id===p.theme?`selected`:``}>${theme.ar}</option>`).join(``)}</select></div><div class="field field-full"><label>النبذة</label><textarea name="shortBio" maxlength="300">${escapeHtml(p.shortBio||``)}</textarea></div><label class="check-row"><input name="nfcAssigned" type="checkbox" ${currentOrder.nfc?.assigned?`checked`:``}><span>تم تخصيص NFC</span></label><div class="field"><label>الرقم التسلسلي</label><input name="nfcSerial" value="${escapeHtml(currentOrder.nfc?.serialNumber||``)}" dir="ltr"></div><div class="field"><label>نوع NFC</label><input name="nfcType" value="${escapeHtml(currentOrder.nfc?.type||``)}"></div><div class="field"><label>تاريخ التخصيص</label><input name="nfcDate" type="date" value="${escapeHtml(currentOrder.nfc?.assignedDate||``)}"></div><div class="field"><label>حالة التسليم</label><select name="deliveryStatus"><option value="not_assigned">غير مخصص</option><option value="preparing" ${currentOrder.nfc?.deliveryStatus===`preparing`?`selected`:``}>قيد التجهيز</option><option value="ready" ${currentOrder.nfc?.deliveryStatus===`ready`?`selected`:``}>جاهز</option><option value="delivered" ${currentOrder.nfc?.deliveryStatus===`delivered`?`selected`:``}>تم التسليم</option></select></div><div class="field field-full"><label>ملاحظة التعديل</label><textarea name="note" maxlength="500"></textarea></div><button id="save-order-edit" class="btn btn-primary field-full" type="submit">حفظ التعديلات</button></form></section></div><aside><section class="card detail-section"><h3>الإجراءات</h3><div class="form-stack">${availableActions(currentOrder.status).map((action)=>`<button class="btn ${action===`publish_profile`||action===`verify_payment`?`btn-primary`:action.includes(`reject`)||action===`suspend_profile`||action===`archive_order`?`btn-danger`:`btn-ghost`}" data-action="${action}">${actionMap[action]}</button>`).join(``)}</div></section><section class="card detail-section"><h3>سجل التدقيق</h3><div class="audit-list">${auditSnap.empty?`<p class="muted">لا توجد أحداث.</p>`:auditSnap.docs.map((item)=>{const row=item.data();return`<div class="audit-item"><strong>${escapeHtml(row.action)}</strong><small class="muted" style="display:block">${formatDate(row.timestamp)} • ${escapeHtml(row.adminName||`System`)}</small>${row.note?`<p>${escapeHtml(row.note)}</p>`:``}</div>`}).join(``)}</div></section></aside>`;
  qs(`#edit-order-form [name="shortBio"]`).closest(`.field`).insertAdjacentHTML(`afterend`,`<div class="field field-full"><label>رابط الصورة الشخصية</label><input name="profilePhoto" type="url" value="${escapeHtml(p.profilePhoto||``)}" dir="ltr" placeholder="https://..."></div><div class="field field-full"><label>رابط شعار الشركة</label><input name="companyLogo" type="url" value="${escapeHtml(p.companyLogo||``)}" dir="ltr" placeholder="https://..."></div><div class="field field-full"><label>رابط صورة الغلاف</label><input name="coverImage" type="url" value="${escapeHtml(p.coverImage||``)}" dir="ltr" placeholder="https://..."></div>`);
  qsa(`[data-action]`).forEach((button)=>button.addEventListener(`click`,()=>{qs(`#action-name`).value=button.dataset.action;qs(`#action-title`).textContent=actionMap[button.dataset.action];qs(`#action-modal`).classList.add(`open`);}));
  qs(`#edit-order-form`).addEventListener(`submit`,submitOrderEdit);
  qs(`#action-form`).addEventListener(`submit`,submitAdminAction);
};
const submitOrderEdit=async(event)=>{event.preventDefault();if(!event.currentTarget.reportValidity())return;const formData=new FormData(event.currentTarget);const nextSlug=String(formData.get(`slug`)||``).trim().toLowerCase();if(nextSlug!==currentOrder.slug&&!confirm(`تغيير الرابط سيؤثر على الرابط النهائي. سيبقى الرابط القديم محولا للجديد. هل تريد المتابعة؟`))return;const button=qs(`#save-order-edit`);setBusy(button,true,`جاري الحفظ...`);try{await adminUpdateOrder({orderId:currentOrder.id,slug:nextSlug,profile:{displayName:formData.get(`displayName`),fullNameArabic:formData.get(`fullNameArabic`),jobTitleArabic:formData.get(`jobTitleArabic`),companyName:formData.get(`companyName`),phone:formData.get(`phone`),email:formData.get(`email`),shortBio:formData.get(`shortBio`),theme:formData.get(`theme`),profilePhoto:formData.get(`profilePhoto`),companyLogo:formData.get(`companyLogo`),coverImage:formData.get(`coverImage`)},nfc:{assigned:formData.get(`nfcAssigned`)===`on`,serialNumber:formData.get(`nfcSerial`),type:formData.get(`nfcType`),assignedDate:formData.get(`nfcDate`),deliveryStatus:formData.get(`deliveryStatus`)},note:formData.get(`note`)});toast(`تم حفظ التعديلات.`,`success`);location.reload();}catch(error){console.error(error);toast(error.message||`تعذر حفظ التعديلات.`,`error`);setBusy(button,false);}};
const submitAdminAction=async(event)=>{event.preventDefault();const button=qs(`#confirm-action`);setBusy(button,true,`جاري التنفيذ...`);try{await adminTransition({orderId:currentOrder.id,action:qs(`#action-name`).value,note:qs(`#action-note`).value,publicMessage:qs(`#public-message`).value});toast(`تم تنفيذ الإجراء.`,`success`);location.reload();}catch(error){console.error(error);toast(error.message||`فشل تنفيذ الإجراء.`,`error`);setBusy(button,false);}};

const profilesPage=async()=>{
  const snapshot=await getDocs(query(collection(db,`publicProfiles`),orderBy(`updatedAt`,`desc`),limit(60))); let rows=snapshot.docs.map((item)=>({slug:item.id,...item.data()}));
  const render=()=>{const term=qs(`#profile-search`).value.trim().toLowerCase(),status=qs(`#profile-status`).value;const filtered=rows.filter((item)=>(!status||item.status===status)&&(!term||`${item.slug} ${item.displayName||``} ${item.fullNameArabic||``}`.toLowerCase().includes(term)));qs(`#profiles-grid`).innerHTML=filtered.length?filtered.map((item)=>`<article class="card" style="padding:20px"><div style="display:flex;justify-content:space-between;gap:10px">${badge(item.status)}<span dir="ltr" class="muted">/${escapeHtml(item.slug)}</span></div><h3 style="margin-top:16px">${escapeHtml(item.displayName||item.fullNameArabic||item.fullNameEnglish||`—`)}</h3><p class="muted">${escapeHtml(item.jobTitleArabic||item.jobTitleEnglish||``)}</p><div style="display:flex;gap:8px"><a class="btn btn-primary" href="../profile.html?slug=${encodeURIComponent(item.slug)}" target="_blank">فتح</a><a class="btn btn-ghost" href="order.html?id=${encodeURIComponent(item.orderId)}">الطلب</a></div></article>`).join(``):`<div class="empty-state">لا توجد بطاقات مطابقة.</div>`;};
  qs(`#profile-search`).addEventListener(`input`,debounce(render,250));qs(`#profile-status`).addEventListener(`change`,render);render();
};
const analyticsPage=async()=>{
  const snapshot=await getDocs(query(collection(db,`profileAnalytics`),orderBy(`views`,`desc`),limit(100)));const rows=snapshot.docs.map((item)=>({slug:item.id,...item.data()}));const totals=rows.reduce((sum,item)=>({views:sum.views+Number(item.views||0),unique:sum.unique+Number(item.uniqueViews||0),actions:sum.actions+Number(item.totalActions||0)}),{views:0,unique:0,actions:0});
  qs(`#analytics-metrics`).innerHTML=[[`إجمالي المشاهدات`,totals.views],[`المشاهدات الفريدة`,totals.unique],[`إجمالي الإجراءات`,totals.actions],[`عدد البطاقات`,rows.length]].map(([label,value])=>`<article class="card metric-card"><span class="muted">${label}</span><div class="value">${value.toLocaleString(`ar-JO`)}</div></article>`).join(``);
  const events={call:0,whatsapp:0,email:0,save_contact:0,share:0,qr_open:0};rows.forEach((item)=>Object.keys(events).forEach((key)=>events[key]+=Number(item.events?.[key]||0)));qs(`#event-breakdown`).innerHTML=Object.entries(events).map(([key,value])=>`<div class="card" style="padding:16px;box-shadow:none"><small class="muted">${escapeHtml(key)}</small><strong style="display:block;font-size:1.4rem">${value.toLocaleString(`ar-JO`)}</strong></div>`).join(``);
  qs(`#analytics-body`).innerHTML=rows.map((item)=>`<tr><td dir="ltr">${escapeHtml(item.slug)}</td><td>${item.views||0}</td><td>${item.uniqueViews||0}</td><td>${item.events?.call||0}</td><td>${item.events?.whatsapp||0}</td><td>${item.events?.save_contact||0}</td></tr>`).join(``)||`<tr><td colspan="6"><div class="empty-state">لا توجد بيانات بعد.</div></td></tr>`;
};
const catalogDefaults={pricing:[{id:`basic`,nameAr:`الأساسية`,nameEn:`Basic`,price:15,currency:`JOD`,sortOrder:1,active:true},{id:`professional`,nameAr:`الاحترافية`,nameEn:`Professional`,price:25,currency:`JOD`,sortOrder:2,active:true,featured:true},{id:`premium`,nameAr:`المميزة`,nameEn:`Premium`,price:40,currency:`JOD`,sortOrder:3,active:true},{id:`company`,nameAr:`الشركات`,nameEn:`Company`,price:75,currency:`JOD`,sortOrder:4,active:true}],addons:[{id:`nfc-sticker`,nameAr:`ملصق NFC`,nameEn:`NFC Sticker`,price:5,currency:`JOD`,sortOrder:1,active:true},{id:`nfc-card`,nameAr:`بطاقة NFC`,nameEn:`NFC Card`,price:12,currency:`JOD`,sortOrder:2,active:true},{id:`custom-design`,nameAr:`تصميم خاص`,nameEn:`Custom Design`,price:15,currency:`JOD`,sortOrder:3,active:true},{id:`priority`,nameAr:`تنفيذ أولوية`,nameEn:`Priority`,price:8,currency:`JOD`,sortOrder:4,active:true}]};
const catalogCard=(type,item)=>`<form class="card form-grid catalog-form" data-catalog="${type}" style="padding:16px;box-shadow:none"><div class="field"><label>الرمز الإنجليزي</label><input name="id" value="${escapeHtml(item.id||``)}" pattern="[a-z0-9-]+" dir="ltr" required ${item.id?`readonly`:``}></div><div class="field"><label>الاسم بالعربية</label><input name="nameAr" value="${escapeHtml(item.nameAr||``)}" required></div><div class="field"><label>الاسم بالإنجليزية</label><input name="nameEn" value="${escapeHtml(item.nameEn||``)}" dir="ltr"></div><div class="field"><label>السعر</label><input name="price" type="number" min="0" step="0.01" value="${Number(item.price||0)}" required></div><div class="field"><label>العملة</label><input name="currency" maxlength="3" dir="ltr" value="${escapeHtml(item.currency||`JOD`)}" required></div><div class="field"><label>الترتيب</label><input name="sortOrder" type="number" value="${Number(item.sortOrder||0)}"></div><label class="check-row"><input name="active" type="checkbox" ${item.active!==false?`checked`:``}><span>مفعلة</span></label>${type===`pricing`?`<label class="check-row"><input name="featured" type="checkbox" ${item.featured?`checked`:``}><span>باقة مميزة</span></label>`:``}<button class="btn btn-primary field-full" type="submit">حفظ</button></form>`;
const wireCatalog=async(type)=>{
  const container=qs(`#${type}-editor`);let items=await adminListCatalog(type);if(!items.length){await Promise.all(catalogDefaults[type].map((item)=>adminSaveCatalogItem({collectionName:type,id:item.id,item})));items=await adminListCatalog(type);}
  const render=()=>{container.innerHTML=items.map((item)=>catalogCard(type,item)).join(``);qsa(`.catalog-form`,container).forEach((form)=>form.addEventListener(`submit`,async(event)=>{event.preventDefault();if(!form.reportValidity())return;const button=form.querySelector(`button[type="submit"]`);setBusy(button,true,`جاري الحفظ...`);try{const data=new FormData(form);await adminSaveCatalogItem({collectionName:type,id:data.get(`id`),item:{nameAr:data.get(`nameAr`),nameEn:data.get(`nameEn`),price:Number(data.get(`price`)),currency:data.get(`currency`),sortOrder:Number(data.get(`sortOrder`)),active:data.get(`active`)===`on`,featured:data.get(`featured`)===`on`}});toast(`تم حفظ السعر.`,`success`);await wireCatalog(type);}catch(error){console.error(error);toast(error.message||`تعذر حفظ السعر.`,`error`);setBusy(button,false);}}));};render();
  qs(`[data-add-catalog="${type}"]`).onclick=()=>{items.push({id:``,nameAr:``,nameEn:``,price:0,currency:`JOD`,sortOrder:items.length+1,active:true});render();container.lastElementChild?.scrollIntoView({behavior:`smooth`,block:`center`});};
};
const settingsPage=async()=>{
  if(adminProfile.role!==`super_admin`){qs(`#settings-form`).innerHTML=`<div class="error-state">هذه الصفحة متاحة للمدير الرئيسي فقط.</div>`;return;}
  const snapshot=await getDoc(doc(db,`settings`,`public`));const settings=snapshot.exists()?snapshot.data():APP_CONFIG;
  Object.entries(settings).forEach(([name,value])=>{const field=qs(`[name="${CSS.escape(name)}"]`);if(!field)return;if(field.type===`checkbox`)field.checked=Boolean(value);else field.value=value??``;});
  qs(`#settings-form`).addEventListener(`submit`,async(event)=>{event.preventDefault();const button=qs(`#save-settings`);setBusy(button,true,`جاري الحفظ...`);try{const data=Object.fromEntries(new FormData(event.currentTarget).entries());data.registrationOpen=qs(`[name="registrationOpen"]`).checked;data.maintenanceMode=qs(`[name="maintenanceMode"]`).checked;data.orderExpirationHours=Number(data.orderExpirationHours);data.slugReservationHours=Number(data.slugReservationHours);await updateSettings(data);toast(`تم حفظ الإعدادات.`,`success`);}catch(error){console.error(error);toast(`تعذر حفظ الإعدادات.`,`error`);}finally{setBusy(button,false);}});
  await Promise.all([wireCatalog(`pricing`),wireCatalog(`addons`)]);
};
const supportPage=async()=>{
  const snapshot=await getDocs(query(collection(db,`supportMessages`),orderBy(`createdAt`,`desc`),limit(100)));const rows=snapshot.docs.map((item)=>({id:item.id,...item.data()}));qs(`#support-body`).innerHTML=rows.length?rows.map((item)=>`<tr><td data-label="التذكرة" dir="ltr">${escapeHtml(item.ticketNumber)}</td><td data-label="الاسم">${escapeHtml(item.name)}</td><td data-label="التواصل"><a href="mailto:${escapeHtml(item.email)}" dir="ltr">${escapeHtml(item.email)}</a><br><small dir="ltr">${escapeHtml(item.phone||``)}</small></td><td data-label="الطلب" dir="ltr">${escapeHtml(item.orderNumber||`—`)}</td><td data-label="الرسالة" style="white-space:normal;min-width:260px">${escapeHtml(item.message)}</td><td data-label="الحالة">${badge(item.status)}</td><td data-label="التاريخ">${formatDate(item.createdAt)}</td><td><button class="btn btn-ghost" data-support-id="${item.id}" data-support-status="${escapeHtml(item.status)}">متابعة</button></td></tr>`).join(``):`<tr><td colspan="8"><div class="empty-state">لا توجد رسائل دعم.</div></td></tr>`;qsa(`[data-support-id]`).forEach((button)=>button.addEventListener(`click`,()=>{const form=qs(`#support-admin-form`);form.messageId.value=button.dataset.supportId;form.status.value=button.dataset.supportStatus;qs(`#support-modal`).classList.add(`open`);}));qs(`#support-admin-form`).addEventListener(`submit`,async(event)=>{event.preventDefault();const button=qs(`#save-support`);setBusy(button,true,`جاري الحفظ...`);try{await adminUpdateSupportMessage(Object.fromEntries(new FormData(event.currentTarget).entries()));toast(`تم تحديث رسالة الدعم.`,`success`);location.reload();}catch(error){console.error(error);toast(`تعذر تحديث الرسالة.`,`error`);setBusy(button,false);}});
};

wireChrome();
if (isLogin) loginPage();
else guard().then((admin)=>{if(!admin)return;({dashboard:dashboardPage,orders:ordersPage,[`order-detail`]:orderDetailPage,profiles:profilesPage,analytics:analyticsPage,settings:settingsPage,support:supportPage}[page]||(()=>{}))();});
