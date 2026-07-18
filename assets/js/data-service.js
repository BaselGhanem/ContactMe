import {
  Timestamp, addDoc, arrayUnion, collection, doc, getCountFromServer, getDoc, getDocs,
  increment, limit, orderBy, query, runTransaction, serverTimestamp, setDoc, startAfter,
  updateDoc, where, writeBatch
} from "https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js";
import { auth, db, ensureCustomerSession } from "./firebase.js";
import { APP_CONFIG } from "./config.js";
import { sanitizeSlug } from "./utils.js";

const DEFAULT_PACKAGES = Object.freeze({ basic:15, professional:25, premium:40, company:75 });
const DEFAULT_ADDONS = Object.freeze({ [`nfc-sticker`]:5, [`nfc-card`]:12, [`custom-design`]:15, priority:8 });
const encoder = new TextEncoder();
const clean = (value, max = 500) => String(value ?? ``).trim().slice(0, max);
const token = () => [...crypto.getRandomValues(new Uint8Array(32))].map((value) => value.toString(16).padStart(2, `0`)).join(``);
const sha256 = async (value) => [...new Uint8Array(await crypto.subtle.digest(`SHA-256`, encoder.encode(String(value))))].map((item) => item.toString(16).padStart(2, `0`)).join(``);
const orderNumber = () => `CM-${new Date().getFullYear()}-${crypto.randomUUID().replaceAll(`-`, ``).slice(0, 8).toUpperCase()}`;
const requestNumber = (prefix) => `${prefix}-${new Date().getFullYear()}-${crypto.randomUUID().replaceAll(`-`, ``).slice(0, 8).toUpperCase()}`;
const nowMillis = () => Date.now();
const isExpired = (value) => value?.toMillis ? value.toMillis() <= nowMillis() : new Date(value || 0).getTime() <= nowMillis();
const adminIdentity = () => ({ uid:auth.currentUser?.uid || ``, email:auth.currentUser?.email || `` });

export const checkSlug = async (requestedSlug) => {
  const slug = sanitizeSlug(requestedSlug);
  const [profile, reservation] = await Promise.all([getDoc(doc(db, `publicProfiles`, slug)), getDoc(doc(db, `slugReservations`, slug))]);
  const reserved = reservation.exists() && !isExpired(reservation.data().expiresAt) && ![`expired`,`released`,`rejected`].includes(reservation.data().status);
  const available = !profile.exists() && !reserved;
  return { available, suggestions: available ? [] : [`${slug}-1`, `${slug}-jo`, `${slug}-card`] };
};

const commercialValue = async (packageId, addonIds) => {
  const packageSnap = await getDoc(doc(db, `pricing`, packageId));
  const packagePrice = packageSnap.exists() && packageSnap.data().active !== false ? Number(packageSnap.data().price || 0) : DEFAULT_PACKAGES[packageId];
  if (packagePrice === undefined) throw new Error(`الباقة المختارة غير متاحة.`);
  const addonSnaps = await Promise.all(addonIds.map((id) => getDoc(doc(db, `addons`, id))));
  const addonTotal = addonSnaps.reduce((sum, snapshot, index) => sum + (snapshot.exists() && snapshot.data().active !== false ? Number(snapshot.data().price || 0) : Number(DEFAULT_ADDONS[addonIds[index]] || 0)), 0);
  return { packagePrice, addonTotal, amountDue:Number((packagePrice + addonTotal).toFixed(2)) };
};

export const createOrder = async ({ profile, slug:requestedSlug, packageId, addonIds = [], referralSlug = ``, customerNotes = ``, consents }) => {
  const user = await ensureCustomerSession();
  const slug = sanitizeSlug(requestedSlug);
  const number = orderNumber();
  const trackingToken = token();
  const editToken = token();
  const statusId = await sha256(`${number}:${trackingToken}`);
  const editAccessId = await sha256(`${slug}:${editToken}`);
  const orderRef = doc(collection(db, `orders`));
  const reservationRef = doc(db, `slugReservations`, slug);
  const statusRef = doc(db, `orderStatus`, statusId);
  const settingsSnap = await getDoc(doc(db, `settings`, `public`));
  const settings = settingsSnap.exists() ? settingsSnap.data() : {};
  if (settings.registrationOpen === false || settings.maintenanceMode === true) throw new Error(`استقبال الطلبات متوقف مؤقتا.`);
  const prices = await commercialValue(packageId, addonIds);
  const expiresAt = Timestamp.fromMillis(nowMillis() + Number(settings.slugReservationHours || 72) * 3600000);
  const finalProfile = { ...profile, profilePhoto:``, companyLogo:``, coverImage:`` };
  await runTransaction(db, async (transaction) => {
    const [reservation, publicProfile] = await Promise.all([transaction.get(reservationRef), transaction.get(doc(db, `publicProfiles`, slug))]);
    const occupied = publicProfile.exists() || (reservation.exists() && !isExpired(reservation.data().expiresAt) && ![`expired`,`released`,`rejected`].includes(reservation.data().status));
    if (occupied) throw new Error(`الرابط مستخدم أو محجوز حاليا.`);
    transaction.set(orderRef, {
      orderNumber:number, customerUid:user.uid, statusId, editAccessId, slug, profile:finalProfile,
      packageId, addonIds, ...prices, currency:settings.currency || APP_CONFIG.currency,
      status:`awaiting_payment`, paymentVerified:false, adminApproved:false, profileStatus:`pending`,
      referralSlug:sanitizeSlug(referralSlug), customerNotes:clean(customerNotes), consents,
      searchText:`${number} ${finalProfile.fullNameArabic || ``} ${finalProfile.fullNameEnglish || ``} ${finalProfile.displayName || ``} ${finalProfile.phone || ``} ${finalProfile.email || ``} ${slug}`.toLowerCase(),
      createdAt:serverTimestamp(), updatedAt:serverTimestamp(), archived:false
    });
    transaction.set(reservationRef, { slug, orderId:orderRef.id, ownerUid:user.uid, status:`reserved`, expiresAt, createdAt:serverTimestamp() });
    transaction.set(statusRef, { orderId:orderRef.id, orderNumber:number, ownerUid:user.uid, slug, status:`awaiting_payment`, amountDue:prices.amountDue, currency:settings.currency || APP_CONFIG.currency, cliqAlias:settings.cliqAlias || APP_CONFIG.cliqAlias, expiresAt, updatedAt:serverTimestamp() });
  });
  return { orderId:orderRef.id, orderNumber:number, trackingToken, editToken, statusId, amountDue:prices.amountDue, currency:settings.currency || APP_CONFIG.currency, cliqAlias:settings.cliqAlias || APP_CONFIG.cliqAlias };
};

export const resolveStatusId = (number, trackingToken) => sha256(`${clean(number, 40).toUpperCase()}:${clean(trackingToken, 100)}`);
export const getOrderStatus = async (number, trackingToken) => {
  const statusId = await resolveStatusId(number, trackingToken);
  const snapshot = await getDoc(doc(db, `orderStatus`, statusId));
  if (!snapshot.exists() || snapshot.data().orderNumber !== clean(number, 40).toUpperCase()) throw new Error(`الطلب غير موجود أو رمز التتبع غير صحيح.`);
  const data = snapshot.data();
  return { ...data, statusId, profileUrl:data.status === `published` ? `${APP_CONFIG.profileBaseUrl}/${data.slug}/` : `` };
};
export const getOrderForPayment = getOrderStatus;

export const submitPaymentClaim = async ({ number, trackingToken, claim }) => {
  const status = await getOrderStatus(number, trackingToken);
  if (![`awaiting_payment`,`payment_rejected`,`payment_claimed`].includes(status.status)) throw new Error(`لا يمكن تأكيد الدفع في حالة الطلب الحالية.`);
  const batch = writeBatch(db);
  batch.set(doc(db, `paymentClaims`, status.statusId), { ...claim, orderId:status.orderId, orderNumber:status.orderNumber, statusId:status.statusId, status:`claimed`, updatedAt:serverTimestamp(), createdAt:serverTimestamp() }, { merge:true });
  batch.update(doc(db, `orderStatus`, status.statusId), { status:`payment_claimed`, updatedAt:serverTimestamp(), publicMessage:`تم استلام تأكيد الدفع وجار مراجعته.` });
  await batch.commit();
  return { message:`تم استلام تأكيدك، وسيتم التحقق من الدفع قبل تفعيل البطاقة.` };
};

export const submitChangeRequest = async ({ profileSlug, editToken, changeType, newValue, reason }) => {
  const slug = sanitizeSlug(profileSlug);
  const accessId = await sha256(`${slug}:${clean(editToken, 100)}`);
  const access = await getDoc(doc(db, `profileAccess`, accessId));
  if (!access.exists() || access.data().slug !== slug) throw new Error(`رمز التعديل غير صحيح.`);
  const number = requestNumber(`CR`);
  await addDoc(collection(db, `changeRequests`), { requestNumber:number, accessId, profileSlug:slug, orderId:access.data().orderId, changeType:clean(changeType, 40), newValue:clean(newValue, 1500), reason:clean(reason, 500), status:`submitted`, createdAt:serverTimestamp(), updatedAt:serverTimestamp() });
  return { requestNumber:number };
};

export const submitSupportMessage = async (input) => {
  let statusId = ``;
  if (input.orderNumber) statusId = (await getOrderStatus(input.orderNumber, input.trackingToken)).statusId;
  const number = requestNumber(`SUP`);
  await addDoc(collection(db, `supportMessages`), { ticketNumber:number, name:clean(input.name,100), email:clean(input.email,180).toLowerCase(), phone:clean(input.phone,30), message:clean(input.message,1500), orderNumber:clean(input.orderNumber,40).toUpperCase(), statusId, status:`open`, createdAt:serverTimestamp(), updatedAt:serverTimestamp() });
  return { ticketNumber:number };
};

export const trackProfileEvent = async ({ slug, eventName }) => {
  const user = await ensureCustomerSession();
  const day = new Date().toISOString().slice(0, 10);
  const markerRef = doc(db, `analyticsVisitors`, `${slug}_${day}_${user.uid}`);
  const analyticsRef = doc(db, `profileAnalytics`, slug);
  await runTransaction(db, async (transaction) => {
    const marker = await transaction.get(markerRef);
    if (!marker.exists()) transaction.set(markerRef, { slug, day, ownerUid:user.uid, createdAt:serverTimestamp() });
    const updates = { slug, updatedAt:serverTimestamp(), [`events.${eventName}`]:increment(1) };
    if (eventName === `view`) updates.views = increment(1); else updates.totalActions = increment(1);
    if (!marker.exists() && eventName === `view`) updates.uniqueViews = increment(1);
    transaction.set(analyticsRef, updates, { merge:true });
  });
};

export const adminDashboardMetrics = async () => {
  const count = async (collectionName, field, value) => (await getCountFromServer(query(collection(db, collectionName), where(field, `==`, value)))).data().count;
  const [newOrders, awaitingPayment, paymentClaimed, publishedProfiles] = await Promise.all([
    count(`orderStatus`,`status`,`submitted`), count(`orderStatus`,`status`,`awaiting_payment`), count(`orderStatus`,`status`,`payment_claimed`), count(`publicProfiles`,`status`,`published`)
  ]);
  return { newOrders, awaitingPayment, paymentClaimed, publishedProfiles };
};

export const adminListOrders = async ({ search = ``, status = ``, theme = ``, from = ``, to = ``, pageToken = ``, pageSize = 25 }) => {
  const constraints = [orderBy(`createdAt`, `desc`)];
  if (from) constraints.push(where(`createdAt`, `>=`, Timestamp.fromDate(new Date(`${from}T00:00:00`))));
  if (to) constraints.push(where(`createdAt`, `<=`, Timestamp.fromDate(new Date(`${to}T23:59:59`))));
  if (pageToken) constraints.push(startAfter(Timestamp.fromMillis(Number(pageToken))));
  constraints.push(limit(Math.min(50, pageSize * 2)));
  const snapshot = await getDocs(query(collection(db, `orders`), ...constraints));
  const combined = await Promise.all(snapshot.docs.map(async (item) => {
    const row = { id:item.id, ...item.data() };
    const statusSnap = await getDoc(doc(db, `orderStatus`, row.statusId));
    return { ...row, status:statusSnap.exists() ? statusSnap.data().status : row.status };
  }));
  const term = search.toLowerCase();
  const filtered = combined.filter((item) => (!status || item.status === status) && (!theme || item.profile?.theme === theme) && (!term || item.searchText?.includes(term))).slice(0, pageSize);
  const last = snapshot.docs.at(-1);
  return { orders:filtered, nextPageToken:snapshot.docs.length >= pageSize * 2 && last?.data().createdAt ? String(last.data().createdAt.toMillis()) : `` };
};

const actionDefinitions = Object.freeze({
  start_payment_review:{from:[`payment_claimed`],to:`payment_under_review`}, verify_payment:{from:[`payment_claimed`,`payment_under_review`],to:`payment_verified`},
  reject_payment:{from:[`payment_claimed`,`payment_under_review`],to:`payment_rejected`}, start_profile_review:{from:[`payment_verified`],to:`profile_under_review`},
  request_changes:{from:[`payment_verified`,`profile_under_review`,`changes_required`],to:`changes_required`}, approve_profile:{from:[`payment_verified`,`profile_under_review`,`changes_required`],to:`approved`},
  publish_profile:{from:[`approved`],to:`published`}, suspend_profile:{from:[`published`],to:`suspended`}, reactivate_profile:{from:[`suspended`],to:`published`},
  reject_order:{from:[`submitted`,`awaiting_payment`,`payment_claimed`,`payment_under_review`,`payment_verified`,`profile_under_review`,`changes_required`,`approved`],to:`rejected`},
  archive_order:{from:[`draft`,`submitted`,`awaiting_payment`,`payment_rejected`],to:`cancelled`}
});
const audit = (batch, action, entityId, previousValue, newValue, note = ``) => batch.set(doc(collection(db, `auditLogs`)), { action, entityType:`order`, entityId, previousValue, newValue, adminUid:auth.currentUser.uid, adminEmail:auth.currentUser.email || ``, note:clean(note,500), timestamp:serverTimestamp() });

export const adminTransition = async ({ orderId, action, note = ``, publicMessage = `` }) => {
  const definition = actionDefinitions[action];
  if (!definition) throw new Error(`الإجراء غير معروف.`);
  const orderRef = doc(db, `orders`, orderId);
  const orderSnap = await getDoc(orderRef);
  if (!orderSnap.exists()) throw new Error(`الطلب غير موجود.`);
  const order = { id:orderSnap.id, ...orderSnap.data() };
  const statusRef = doc(db, `orderStatus`, order.statusId);
  const statusSnap = await getDoc(statusRef);
  const currentStatus = statusSnap.data()?.status || order.status;
  if (!definition.from.includes(currentStatus)) throw new Error(`لا يمكن تنفيذ الإجراء في الحالة الحالية.`);
  if (action === `publish_profile` && (!order.paymentVerified || !order.adminApproved)) throw new Error(`يجب اعتماد الدفع والمحتوى أولا.`);
  const batch = writeBatch(db);
  const orderUpdate = { status:definition.to, updatedAt:serverTimestamp(), publicMessage:clean(publicMessage,500) };
  if (action === `verify_payment`) { orderUpdate.paymentVerified = true; orderUpdate.paymentVerifiedAt = serverTimestamp(); orderUpdate.paymentVerifiedBy = auth.currentUser.uid; batch.set(doc(db, `paymentClaims`, order.statusId), { status:`verified`, verifiedAt:serverTimestamp(), verifiedBy:auth.currentUser.uid }, { merge:true }); }
  if (action === `reject_payment`) { orderUpdate.paymentVerified = false; batch.set(doc(db, `paymentClaims`, order.statusId), { status:`rejected`, rejectedAt:serverTimestamp(), rejectedBy:auth.currentUser.uid }, { merge:true }); }
  if (action === `approve_profile`) { orderUpdate.adminApproved = true; orderUpdate.adminApprovedAt = serverTimestamp(); orderUpdate.adminApprovedBy = auth.currentUser.uid; }
  if (action === `archive_order`) orderUpdate.archived = true;
  batch.update(orderRef, orderUpdate);
  batch.update(statusRef, { status:definition.to, publicMessage:clean(publicMessage,500), updatedAt:serverTimestamp() });
  if (action === `publish_profile`) {
    const publicData = { ...order.profile, slug:order.slug, orderId:order.id, status:`published`, verified:true, analyticsEnabled:true, publishedAt:serverTimestamp(), updatedAt:serverTimestamp(), referralEnabled:true };
    batch.set(doc(db, `publicProfiles`, order.slug), publicData, { merge:true });
    batch.set(doc(db, `profileAccess`, order.editAccessId), { slug:order.slug, orderId:order.id, active:true, createdAt:serverTimestamp() });
    batch.set(doc(db, `slugReservations`, order.slug), { status:`published`, expiresAt:Timestamp.fromMillis(nowMillis() + 100 * 365 * 86400000), updatedAt:serverTimestamp() }, { merge:true });
  }
  if (action === `suspend_profile`) batch.update(doc(db, `publicProfiles`, order.slug), { status:`suspended`, updatedAt:serverTimestamp() });
  if (action === `reactivate_profile`) batch.update(doc(db, `publicProfiles`, order.slug), { status:`published`, updatedAt:serverTimestamp() });
  audit(batch, action, orderId, { status:currentStatus }, { status:definition.to }, note);
  await batch.commit();
  return { status:definition.to };
};

export const adminUpdateOrder = async ({ orderId, slug:nextSlugRaw, profile, nfc, note }) => {
  const orderRef = doc(db, `orders`, orderId);
  const snapshot = await getDoc(orderRef);
  if (!snapshot.exists()) throw new Error(`الطلب غير موجود.`);
  const before = snapshot.data();
  const nextSlug = sanitizeSlug(nextSlugRaw);
  if (nextSlug !== before.slug && (await checkSlug(nextSlug)).available === false) throw new Error(`الرابط الجديد مستخدم.`);
  const nextProfile = { ...before.profile, ...profile };
  const batch = writeBatch(db);
  batch.update(orderRef, { slug:nextSlug, profile:nextProfile, nfc, searchText:`${before.orderNumber} ${nextProfile.fullNameArabic} ${nextProfile.displayName} ${nextProfile.phone} ${nextProfile.email} ${nextSlug}`.toLowerCase(), updatedAt:serverTimestamp() });
  batch.update(doc(db, `orderStatus`, before.statusId), { slug:nextSlug, updatedAt:serverTimestamp() });
  if ([`published`,`suspended`].includes(before.status)) {
    batch.set(doc(db, `publicProfiles`, nextSlug), { ...nextProfile, nfc, slug:nextSlug, orderId, status:before.status, updatedAt:serverTimestamp() }, { merge:true });
    if (nextSlug !== before.slug) batch.set(doc(db, `publicProfiles`, before.slug), { slug:before.slug, status:`redirect`, redirectTo:nextSlug, updatedAt:serverTimestamp() });
  }
  audit(batch, `order_data_changed`, orderId, { slug:before.slug }, { slug:nextSlug }, note);
  await batch.commit();
  return { slug:nextSlug };
};

export const updateSettings = async (settings) => {
  const batch = writeBatch(db);
  batch.set(doc(db, `settings`, `public`), { ...settings, updatedAt:serverTimestamp(), updatedBy:auth.currentUser.uid }, { merge:true });
  batch.set(doc(collection(db, `auditLogs`)), { action:`settings_changed`, entityType:`settings`, entityId:`public`, newValue:settings, ...adminIdentity(), timestamp:serverTimestamp() });
  await batch.commit();
};

export const adminListCatalog = async (collectionName) => {
  if (![ `pricing`, `addons` ].includes(collectionName)) throw new Error(`نوع التسعير غير صالح.`);
  const snapshot = await getDocs(query(collection(db, collectionName), orderBy(`sortOrder`, `asc`)));
  return snapshot.docs.map((item) => ({ id:item.id, ...item.data() }));
};

export const adminSaveCatalogItem = async ({ collectionName, id, item }) => {
  if (![ `pricing`, `addons` ].includes(collectionName)) throw new Error(`نوع التسعير غير صالح.`);
  const cleanId = clean(id, 60).toLowerCase().replace(/[^a-z0-9-]/g, `-`).replace(/^-+|-+$/g, ``);
  if (!cleanId) throw new Error(`اكتب رمزا صالحا بالإنجليزية.`);
  const data = {
    nameAr:clean(item.nameAr, 100), nameEn:clean(item.nameEn, 100),
    price:Math.max(0, Number(item.price || 0)), currency:clean(item.currency || APP_CONFIG.currency, 3).toUpperCase(),
    sortOrder:Number(item.sortOrder || 0), active:Boolean(item.active),
    updatedAt:serverTimestamp(), updatedBy:auth.currentUser.uid
  };
  if (collectionName === `pricing`) data.featured = Boolean(item.featured);
  await setDoc(doc(db, collectionName, cleanId), data, { merge:true });
  return { id:cleanId, ...data };
};

export const adminUpdateSupportMessage = async ({ messageId, status, internalNote }) => updateDoc(doc(db, `supportMessages`, messageId), { status, internalNote:clean(internalNote,1000), updatedAt:serverTimestamp(), updatedBy:auth.currentUser.uid });
