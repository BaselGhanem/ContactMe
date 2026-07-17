const { onCall, HttpsError } = require(`firebase-functions/v2/https`);
const { onSchedule } = require(`firebase-functions/v2/scheduler`);
const { defineSecret } = require(`firebase-functions/params`);
const { initializeApp } = require(`firebase-admin/app`);
const { getAuth } = require(`firebase-admin/auth`);
const { FieldValue, Timestamp, getFirestore } = require(`firebase-admin/firestore`);
const { getStorage } = require(`firebase-admin/storage`);
const crypto = require(`node:crypto`);

initializeApp({ storageBucket:`contact-39f81.firebasestorage.app`, projectId:`contact-39f81` });
const db = getFirestore();
const bucket = getStorage().bucket();
const BOOTSTRAP_ADMIN_CODE = defineSecret(`BOOTSTRAP_ADMIN_CODE`);
const REGION = `us-central1`;
const DEFAULT_BASE_URL = `https://baselghanem.github.io/ContactMe`;
const PUBLIC_OPTIONS = { region: REGION, cors: true, maxInstances: 20 };
const ADMIN_OPTIONS = { region: REGION, cors: true, maxInstances: 10 };
const RESERVED_SLUGS = new Set([`admin`,`login`,`logout`,`order`,`orders`,`payment`,`profile`,`profiles`,`settings`,`status`,`support`,`api`,`assets`,`functions`,`firebase`,`contact`,`about`,`privacy`,`terms`,`index`,`404`,`preview`]);
const ALLOWED_EVENTS = new Set([`view`,`call`,`whatsapp`,`email`,`website`,`location`,`booking`,`linkedin`,`instagram`,`facebook`,`tiktok`,`x`,`youtube`,`github`,`telegram`,`behance`,`dribbble`,`threads`,`save_contact`,`share`,`qr_open`,`qr_download`,`file_download`]);
const STATUS_ACTIONS = Object.freeze({
  start_payment_review: { from:[`payment_claimed`], to:`payment_under_review`, roles:[`super_admin`,`admin`] },
  verify_payment: { from:[`payment_claimed`,`payment_under_review`], to:`payment_verified`, roles:[`super_admin`,`admin`] },
  reject_payment: { from:[`payment_claimed`,`payment_under_review`], to:`payment_rejected`, roles:[`super_admin`,`admin`] },
  start_profile_review: { from:[`payment_verified`], to:`profile_under_review`, roles:[`super_admin`,`admin`,`reviewer`] },
  request_changes: { from:[`payment_verified`,`profile_under_review`,`changes_required`], to:`changes_required`, roles:[`super_admin`,`admin`,`reviewer`] },
  approve_profile: { from:[`payment_verified`,`profile_under_review`,`changes_required`], to:`approved`, roles:[`super_admin`,`admin`,`reviewer`] },
  publish_profile: { from:[`approved`], to:`published`, roles:[`super_admin`,`admin`] },
  suspend_profile: { from:[`published`], to:`suspended`, roles:[`super_admin`,`admin`] },
  reactivate_profile: { from:[`suspended`], to:`published`, roles:[`super_admin`,`admin`] },
  reject_order: { from:[`submitted`,`awaiting_payment`,`payment_claimed`,`payment_under_review`,`payment_verified`,`profile_under_review`,`changes_required`,`approved`], to:`rejected`, roles:[`super_admin`,`admin`] },
  archive_order: { from:[`draft`,`submitted`,`awaiting_payment`,`payment_rejected`], to:`cancelled`, roles:[`super_admin`,`admin`] }
});

const text = (value, max = 500) => String(value ?? ``).trim().slice(0, max);
const hash = (value) => crypto.createHash(`sha256`).update(String(value)).digest(`hex`);
const randomToken = () => crypto.randomBytes(32).toString(`hex`);
const normalizeSlug = (value) => text(value, 50).normalize(`NFKD`).toLowerCase().replace(/[\u064B-\u065F\u0670]/g,``).replace(/[^a-z0-9\u0600-\u06ff\s-]/g,``).replace(/[\s_]+/g,`-`).replace(/-+/g,`-`).replace(/^-|-$/g,``);
const validSlug = (slug) => slug.length >= 3 && slug.length <= 50 && !RESERVED_SLUGS.has(slug) && /^[a-z0-9\u0600-\u06ff][a-z0-9\u0600-\u06ff-]+$/.test(slug);
const normalizedSearchTokens = (...values) => [...new Set(values.flatMap((value) => text(value,200).toLowerCase().split(/[\s@._+\-/]+/).filter((part) => part.length > 1)).concat(values.map((value) => text(value,200).toLowerCase()).filter(Boolean)))].slice(0,80);
const publicError = (code, message) => { throw new HttpsError(code, message); };
const requireAuth = (request) => { if (!request.auth?.uid) publicError(`unauthenticated`,`يجب إنشاء جلسة آمنة أولا.`); return request.auth.uid; };
const requireAdmin = async (request, allowedRoles = [`super_admin`,`admin`,`reviewer`,`support`]) => {
  const uid = requireAuth(request); const snap = await db.doc(`admins/${uid}`).get();
  if (!snap.exists || snap.data().active === false || !allowedRoles.includes(snap.data().role)) publicError(`permission-denied`,`لا تملك صلاحية تنفيذ هذا الإجراء.`);
  return { uid, email: request.auth.token.email || ``, ...snap.data() };
};
const tokenMatches = (raw, storedHash) => raw && storedHash && crypto.timingSafeEqual(Buffer.from(hash(raw)),Buffer.from(storedHash));
const serialize = (value) => {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(serialize);
  if (value && typeof value === `object`) return Object.fromEntries(Object.entries(value).map(([key,item]) => [key,serialize(item)]));
  return value;
};
const cleanUrl = (value) => { try { const url = new URL(text(value,1000)); return [`https:`,`http:`].includes(url.protocol) ? url.href : ``; } catch { return ``; } };
const cleanProfile = (input = {}) => ({
  fullNameArabic:text(input.fullNameArabic,80), fullNameEnglish:text(input.fullNameEnglish,80), displayName:text(input.displayName,60),
  city:text(input.city,50), country:text(input.country,50), language:[`ar`,`en`,`bilingual`].includes(input.language)?input.language:`ar`,
  jobTitleArabic:text(input.jobTitleArabic,80), jobTitleEnglish:text(input.jobTitleEnglish,80), companyName:text(input.companyName,100), department:text(input.department,80), industry:text(input.industry,80),
  yearsExperience:Math.max(0,Math.min(70,Number(input.yearsExperience||0))), shortBio:text(input.shortBio,300), longerIntroduction:text(input.longerIntroduction,2000),
  services:Array.isArray(input.services)?input.services.map((item)=>text(item,120)).filter(Boolean).slice(0,30):[],
  phone:text(input.phone,30), secondaryPhone:text(input.secondaryPhone,30), whatsapp:text(input.whatsapp,30), email:text(input.email,180).toLowerCase(), businessEmail:text(input.businessEmail,180).toLowerCase(), officeNumber:text(input.officeNumber,30),
  address:text(input.address,180), mapsLink:cleanUrl(input.mapsLink), website:cleanUrl(input.website), bookingLink:cleanUrl(input.bookingLink),
  socialLinks:Object.fromEntries(Object.entries(input.socialLinks||{}).map(([key,value])=>[text(key,30),cleanUrl(value)]).filter(([,value])=>value).slice(0,20)),
  theme:[`minimal-light`,`premium-dark`,`corporate-teal`,`executive-black`,`creative-gradient`,`elegant-personal`].includes(input.theme)?input.theme:`corporate-teal`,
  customColor:/^#[0-9a-f]{6}$/i.test(input.customColor)?input.customColor:`#099999`, buttonShape:[`rounded`,`square`,`pill`].includes(input.buttonShape)?input.buttonShape:`rounded`,
  profilePhoto:cleanUrl(input.profilePhoto),companyLogo:cleanUrl(input.companyLogo),coverImage:cleanUrl(input.coverImage),
  files:Array.isArray(input.files)?input.files.map((item)=>({label:text(item?.label,100),url:cleanUrl(item?.url),type:text(item?.type,30)})).filter((item)=>item.url).slice(0,20):[]
});
const notificationWrites = (batch, { type, orderId = ``, customerEmail = ``, customerPhone = ``, title, message, audience = `admin` }) => {
  const ref = db.collection(`notifications`).doc(); batch.set(ref,{type,orderId,title,message,audience,read:false,createdAt:FieldValue.serverTimestamp()});
  if (customerEmail) batch.set(db.collection(`notificationOutbox`).doc(),{channel:`email`,to:customerEmail,type,title,message,orderId,status:`pending`,createdAt:FieldValue.serverTimestamp()});
  if (customerPhone) batch.set(db.collection(`notificationOutbox`).doc(),{channel:`whatsapp_future`,to:customerPhone,type,title,message,orderId,status:`queued_future`,createdAt:FieldValue.serverTimestamp()});
};
const auditWrite = (batch,{action,entityType,entityId,previousValue=null,newValue=null,admin=null,note=``}) => batch.set(db.collection(`auditLogs`).doc(),{action,entityType,entityId,previousValue,newValue,adminUid:admin?.uid||`system`,adminName:admin?.name||`System`,note:text(note,500),timestamp:FieldValue.serverTimestamp()});

exports.checkSlug = onCall(PUBLIC_OPTIONS, async (request) => {
  const slug = normalizeSlug(request.data?.slug);
  if (!validSlug(slug)) return { available:false, reason:`invalid`, suggestions:[] };
  const [profile,reservation] = await Promise.all([db.doc(`publicProfiles/${slug}`).get(),db.doc(`slugReservations/${slug}`).get()]);
  const activeReservation = reservation.exists && reservation.data().expiresAt?.toMillis() > Date.now() && ![`expired`,`released`,`rejected`].includes(reservation.data().status);
  const available = !profile.exists && !activeReservation;
  return { available, suggestions: available ? [] : [`${slug}-1`,`${slug}-jo`,`${slug}-card`].filter(validSlug) };
});

exports.createOrder = onCall(PUBLIC_OPTIONS, async (request) => {
  const customerUid = requireAuth(request); const input = request.data || {}; const profile = cleanProfile(input.profile || {}); const slug = normalizeSlug(input.slug);
  if (!profile.fullNameArabic || !profile.displayName || !profile.jobTitleArabic || !profile.phone || !profile.email || !profile.shortBio) publicError(`invalid-argument`,`المعلومات الأساسية غير مكتملة.`);
  if (!validSlug(slug)) publicError(`invalid-argument`,`الرابط المقترح غير صالح.`);
  if (!input.consents?.accuracy || !input.consents?.publish || !input.consents?.terms) publicError(`failed-precondition`,`يجب قبول الموافقات المطلوبة.`);
  const settingsSnap = await db.doc(`settings/public`).get(); const settings = settingsSnap.data() || {};
  if (settings.registrationOpen === false || settings.maintenanceMode === true) publicError(`unavailable`,`استقبال الطلبات متوقف مؤقتا.`);
  const packageId = text(input.packageId,40); const packageSnap = await db.doc(`pricing/${packageId}`).get();
  const fallback = { basic:15,professional:25,premium:40,company:75 }; const packagePrice = packageSnap.exists && packageSnap.data().active !== false ? Number(packageSnap.data().price||0) : fallback[packageId];
  if (packagePrice === undefined) publicError(`invalid-argument`,`الباقة المختارة غير متاحة.`);
  const addonIds = Array.isArray(input.addonIds) ? [...new Set(input.addonIds.map((id)=>text(id,40)))].slice(0,20) : [];
  const addonSnaps = await Promise.all(addonIds.map((id)=>db.doc(`addons/${id}`).get()));
  const addonTotal = addonSnaps.reduce((sum,snap)=>sum+(snap.exists&&snap.data().active!==false?Number(snap.data().price||0):0),0);
  const amountDue = Number((packagePrice+addonTotal).toFixed(2)); const trackingToken=randomToken(); const editToken=randomToken(); const orderRef=db.collection(`orders`).doc();
  const reservationRef=db.doc(`slugReservations/${slug}`); const counterRef=db.doc(`counters/orderNumbers`); const now=Timestamp.now(); const expiryHours=Number(settings.slugReservationHours||72);
  const orderNumber = await db.runTransaction(async (transaction) => {
    const [reservation,profileExisting,counter]=await Promise.all([transaction.get(reservationRef),transaction.get(db.doc(`publicProfiles/${slug}`)),transaction.get(counterRef)]);
    const occupied=profileExisting.exists||(reservation.exists&&reservation.data().expiresAt?.toMillis()>Date.now()&&!Array.from([`expired`,`released`,`rejected`]).includes(reservation.data().status));
    if(occupied) publicError(`already-exists`,`الرابط مستخدم أو محجوز حاليا.`);
    const year=new Date().getUTCFullYear(); const current=counter.exists&&counter.data().year===year?Number(counter.data().value||0):0; const next=current+1; const number=`CM-${year}-${String(next).padStart(6,`0`)}`;
    transaction.set(counterRef,{year,value:next,updatedAt:now});
    transaction.set(reservationRef,{slug,orderId:orderRef.id,customerUid,status:`reserved`,createdAt:now,expiresAt:Timestamp.fromMillis(Date.now()+expiryHours*3600000)});
    transaction.set(orderRef,{orderNumber:number,customerUid,slug,profile,packageId,addonIds,packagePrice,addonTotal,amountDue,currency:text(settings.currency||`JOD`,3),status:`awaiting_payment`,paymentVerified:false,adminApproved:false,profileStatus:`pending`,trackingTokenHash:hash(trackingToken),editTokenHash:hash(editToken),referralSlug:normalizeSlug(input.referralSlug),customerNotes:text(input.customerNotes,500),consents:{accuracy:true,publish:true,terms:true,acceptedAt:now},searchTokens:normalizedSearchTokens(number,profile.fullNameArabic,profile.fullNameEnglish,profile.displayName,profile.phone,profile.email,slug),createdAt:now,updatedAt:now,statusHistory:[{status:`awaiting_payment`,at:now,by:`customer`}],archived:false});
    return number;
  });
  const batch=db.batch(); notificationWrites(batch,{type:`new_order`,orderId:orderRef.id,title:`طلب جديد ${orderNumber}`,message:`تم استلام طلب بطاقة جديد من ${profile.displayName}.`});
  const baseUrl=String(settings.baseUrl||DEFAULT_BASE_URL).replace(/\/$/,``);batch.set(db.collection(`notificationOutbox`).doc(),{channel:`email`,to:profile.email,type:`order_submitted`,title:`تم استلام طلبك ${orderNumber}`,message:`تابع طلبك من الرابط الآمن واحفظ رمز التعديل.`,orderId:orderRef.id,status:`pending`,secureLinks:{status:`${baseUrl}/status.html?order=${encodeURIComponent(orderNumber)}&token=${encodeURIComponent(trackingToken)}`,changeRequest:`${baseUrl}/change-request.html?slug=${encodeURIComponent(slug)}&token=${encodeURIComponent(editToken)}`},createdAt:FieldValue.serverTimestamp()});
  auditWrite(batch,{action:`order_created`,entityType:`order`,entityId:orderRef.id,newValue:{status:`awaiting_payment`}}); await batch.commit();
  return {orderId:orderRef.id,orderNumber,trackingToken,editToken,amountDue,currency:text(settings.currency||`JOD`,3),cliqAlias:text(settings.cliqAlias||`BASEL09`,50)};
});

exports.attachOrderUploads = onCall(PUBLIC_OPTIONS, async (request) => {
  const uid=requireAuth(request); const orderId=text(request.data?.orderId,100); const snap=await db.doc(`orders/${orderId}`).get();
  if(!snap.exists||snap.data().customerUid!==uid||!tokenMatches(request.data?.trackingToken,snap.data().trackingTokenHash)) publicError(`permission-denied`,`تعذر ربط الملفات بهذا الطلب.`);
  const allowed={}; for(const [key,url] of Object.entries(request.data?.uploads||{})){if([`profilePhoto`,`companyLogo`].includes(key)&&text(url,1500).includes(encodeURIComponent(`orders/${orderId}/`)))allowed[key]=text(url,1500);}
  await snap.ref.update({[`profile.profilePhoto`]:allowed.profilePhoto||FieldValue.delete(),[`profile.companyLogo`]:allowed.companyLogo||FieldValue.delete(),updatedAt:FieldValue.serverTimestamp()}); return {success:true};
});

const getOrderByNumberAndToken = async (orderNumber,trackingToken) => {
  const snapshot=await db.collection(`orders`).where(`orderNumber`,`==`,text(orderNumber,30).toUpperCase()).limit(1).get(); if(snapshot.empty) publicError(`not-found`,`الطلب غير موجود.`);
  const doc=snapshot.docs[0]; if(!tokenMatches(trackingToken,doc.data().trackingTokenHash)) publicError(`permission-denied`,`رمز التتبع غير صحيح.`); return doc;
};
exports.getOrderForPayment = onCall(PUBLIC_OPTIONS, async (request) => { const doc=await getOrderByNumberAndToken(request.data?.orderNumber,request.data?.trackingToken); const data=doc.data(); const settings=(await db.doc(`settings/public`).get()).data()||{}; return {orderNumber:data.orderNumber,amountDue:data.amountDue,currency:data.currency,status:data.status,cliqAlias:settings.cliqAlias||`BASEL09`,paymentInstructions:settings.paymentInstructions||``}; });
exports.getOrderStatus = onCall(PUBLIC_OPTIONS, async (request) => { const doc=await getOrderByNumberAndToken(request.data?.orderNumber,request.data?.trackingToken); const data=doc.data(); const settings=(await db.doc(`settings/public`).get()).data()||{}; return serialize({orderNumber:data.orderNumber,status:data.status,updatedAt:data.updatedAt,publicMessage:data.publicMessage||``,profileUrl:data.status===`published`?`${String(settings.baseUrl||DEFAULT_BASE_URL).replace(/\/$/,``)}/${data.slug}/`:``}); });

exports.submitPaymentClaim = onCall({ ...PUBLIC_OPTIONS, memory:`512MiB` }, async (request) => {
  const input=request.data||{}; const orderDoc=await getOrderByNumberAndToken(input.orderNumber,input.trackingToken); const order=orderDoc.data();
  if(![`awaiting_payment`,`payment_rejected`,`payment_claimed`].includes(order.status)) publicError(`failed-precondition`,`لا يمكن إرسال تأكيد دفع في حالة الطلب الحالية.`);
  const amount=Number(input.amount); if(!Number.isFinite(amount)||amount<=0) publicError(`invalid-argument`,`قيمة الدفع غير صحيحة.`);
  let proofPath=``; let proofUrl=``; const proofData=text(input.proofData,7500000);
  if(proofData){const match=proofData.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);if(!match)publicError(`invalid-argument`,`صيغة إثبات الدفع غير مدعومة.`);const buffer=Buffer.from(match[2],`base64`);if(buffer.length>5*1024*1024)publicError(`invalid-argument`,`حجم إثبات الدفع يتجاوز 5MB.`);const ext={[`image/jpeg`]:`jpg`,[`image/png`]:`png`,[`image/webp`]:`webp`}[match[1]];proofPath=`orders/${orderDoc.id}/payment-proof/${Date.now()}.${ext}`;const token=crypto.randomUUID();await bucket.file(proofPath).save(buffer,{contentType:match[1],resumable:false,metadata:{metadata:{firebaseStorageDownloadTokens:token}}});proofUrl=`https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(proofPath)}?alt=media&token=${token}`;}
  const paymentRef=db.collection(`payments`).doc(); const batch=db.batch(); batch.set(paymentRef,{orderId:orderDoc.id,orderNumber:order.orderNumber,payerName:text(input.payerName,100),payerPhone:text(input.payerPhone,30),amount,paymentDate:text(input.paymentDate,20),paymentTime:text(input.paymentTime,20),reference:text(input.reference,80),notes:text(input.notes,500),proofPath,proofUrl,status:`claimed`,createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});batch.update(orderDoc.ref,{status:`payment_claimed`,paymentClaimId:paymentRef.id,updatedAt:FieldValue.serverTimestamp(),statusHistory:FieldValue.arrayUnion({status:`payment_claimed`,at:Timestamp.now(),by:`customer`})});notificationWrites(batch,{type:`payment_claimed`,orderId:orderDoc.id,title:`تأكيد دفع ${order.orderNumber}`,message:`أرسل العميل تأكيد دفع بقيمة ${amount} ${order.currency}.`});auditWrite(batch,{action:`payment_claimed`,entityType:`order`,entityId:orderDoc.id,newValue:{amount,reference:text(input.reference,80)}});await batch.commit();return{success:true,message:`تم استلام تأكيدك، وسيتم التحقق من الدفع قبل تفعيل البطاقة.`};
});

exports.submitChangeRequest = onCall(PUBLIC_OPTIONS, async (request) => {
  const input=request.data||{}; const slug=normalizeSlug(input.profileSlug); const profileSnap=await db.doc(`profiles/${slug}`).get(); if(!profileSnap.exists)publicError(`not-found`,`البطاقة غير موجودة.`); const privateProfile=profileSnap.data();
  if(!tokenMatches(input.editToken,privateProfile.editTokenHash))publicError(`permission-denied`,`رمز التعديل غير صحيح.`); const allowedTypes=new Set([`phone`,`socialLinks`,`jobTitle`,`bio`,`photo`,`companyLogo`,`theme`,`files`,`address`,`website`]);const changeType=text(input.changeType,40);if(!allowedTypes.has(changeType))publicError(`invalid-argument`,`نوع التعديل غير مدعوم.`);
  const counterRef=db.doc(`counters/changeRequests`);const requestRef=db.collection(`changeRequests`).doc();const requestNumber=await db.runTransaction(async(tx)=>{const counter=await tx.get(counterRef);const next=Number(counter.data()?.value||0)+1;tx.set(counterRef,{value:next,updatedAt:FieldValue.serverTimestamp()},{merge:true});const number=`CR-${new Date().getUTCFullYear()}-${String(next).padStart(6,`0`)}`;tx.set(requestRef,{requestNumber:number,profileSlug:slug,orderId:privateProfile.orderId,changeType,oldValue:privateProfile.publicData?.[changeType]??null,newValue:text(input.newValue,1500),reason:text(input.reason,500),status:`submitted`,createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});return number;});const batch=db.batch();notificationWrites(batch,{type:`change_request`,orderId:privateProfile.orderId,title:`طلب تعديل ${requestNumber}`,message:`وصل طلب تعديل جديد للبطاقة ${slug}.`});auditWrite(batch,{action:`change_request_submitted`,entityType:`changeRequest`,entityId:requestRef.id,newValue:{changeType}});await batch.commit();return{success:true,requestNumber};
});

exports.submitSupportMessage = onCall(PUBLIC_OPTIONS, async (request) => {
  const input=request.data||{};const name=text(input.name,100),email=text(input.email,180).toLowerCase(),phone=text(input.phone,30),message=text(input.message,1500),orderNumber=text(input.orderNumber,30).toUpperCase();if(!name||!email.includes(`@`)||message.length<5)publicError(`invalid-argument`,`بيانات الرسالة غير مكتملة.`);let orderId=``;if(orderNumber){const orderDoc=await getOrderByNumberAndToken(orderNumber,input.trackingToken);orderId=orderDoc.id;}
  const counterRef=db.doc(`counters/supportMessages`),messageRef=db.collection(`supportMessages`).doc();const ticketNumber=await db.runTransaction(async(tx)=>{const counter=await tx.get(counterRef);const next=Number(counter.data()?.value||0)+1;tx.set(counterRef,{value:next,updatedAt:FieldValue.serverTimestamp()},{merge:true});const ticket=`SUP-${new Date().getUTCFullYear()}-${String(next).padStart(6,`0`)}`;tx.set(messageRef,{ticketNumber,name,email,phone,message,orderNumber,orderId,status:`open`,createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});return ticket;});const batch=db.batch();notificationWrites(batch,{type:`support_message`,orderId,title:`رسالة دعم ${ticketNumber}`,message:`رسالة دعم جديدة من ${name}.`});auditWrite(batch,{action:`support_message_submitted`,entityType:`supportMessage`,entityId:messageRef.id,newValue:{ticketNumber,orderId}});await batch.commit();return{success:true,ticketNumber};
});

exports.adminDashboardMetrics = onCall(ADMIN_OPTIONS, async (request) => { await requireAdmin(request); const counts=await Promise.all([db.collection(`orders`).where(`status`,`==`,`submitted`).count().get(),db.collection(`orders`).where(`status`,`==`,`awaiting_payment`).count().get(),db.collection(`orders`).where(`status`,`==`,`payment_claimed`).count().get(),db.collection(`publicProfiles`).where(`status`,`==`,`published`).count().get()]);return{newOrders:counts[0].data().count,awaitingPayment:counts[1].data().count,paymentClaimed:counts[2].data().count,publishedProfiles:counts[3].data().count}; });

exports.adminUpdateSupportMessage = onCall(ADMIN_OPTIONS, async (request) => {const admin=await requireAdmin(request);const messageId=text(request.data?.messageId,100),status=text(request.data?.status,30),internalNote=text(request.data?.internalNote,1000);if(![`open`,`in_progress`,`resolved`,`closed`].includes(status))publicError(`invalid-argument`,`حالة التذكرة غير صالحة.`);const ref=db.doc(`supportMessages/${messageId}`),snapshot=await ref.get();if(!snapshot.exists)publicError(`not-found`,`رسالة الدعم غير موجودة.`);const batch=db.batch();batch.update(ref,{status,internalNote,updatedAt:FieldValue.serverTimestamp(),updatedBy:admin.uid});auditWrite(batch,{action:`support_message_updated`,entityType:`supportMessage`,entityId:messageId,previousValue:{status:snapshot.data().status},newValue:{status},admin,note:internalNote});await batch.commit();return{success:true};});

exports.adminListOrders = onCall(ADMIN_OPTIONS, async (request) => {
  await requireAdmin(request);const input=request.data||{};const size=Math.max(1,Math.min(50,Number(input.pageSize||25)));let q=db.collection(`orders`).orderBy(`createdAt`,`desc`);
  if(input.status)q=q.where(`status`,`==`,text(input.status,40));if(input.theme)q=q.where(`profile.theme`,`==`,text(input.theme,50));if(input.search)q=q.where(`searchTokens`,`array-contains`,text(input.search,200).toLowerCase());if(input.from)q=q.where(`createdAt`,`>=`,Timestamp.fromDate(new Date(`${input.from}T00:00:00Z`)));if(input.to)q=q.where(`createdAt`,`<=`,Timestamp.fromDate(new Date(`${input.to}T23:59:59Z`)));
  if(input.pageToken){try{const decoded=JSON.parse(Buffer.from(input.pageToken,`base64url`).toString(`utf8`));q=q.startAfter(Timestamp.fromMillis(decoded.millis));}catch{publicError(`invalid-argument`,`رمز الصفحة غير صالح.`);}}
  const snapshot=await q.limit(size+1).get();const docs=snapshot.docs.slice(0,size);const hasMore=snapshot.docs.length>size;const last=docs.at(-1);return{orders:docs.map((doc)=>serialize({id:doc.id,...doc.data()})),nextPageToken:hasMore&&last?Buffer.from(JSON.stringify({millis:last.data().createdAt.toMillis()})).toString(`base64url`):``};
});

const publicProfileFromOrder = (order, status = `published`) => ({...order.profile,slug:order.slug,orderId:order.id,status,verified:true,analyticsEnabled:true,publishedAt:order.publishedAt||FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp(),referralEnabled:true,files:order.profile.files||[]});
exports.adminTransition = onCall(ADMIN_OPTIONS, async (request) => {
  const input=request.data||{};const action=text(input.action,40);const definition=STATUS_ACTIONS[action];if(!definition)publicError(`invalid-argument`,`الإجراء غير معروف.`);const admin=await requireAdmin(request,definition.roles);const orderRef=db.doc(`orders/${text(input.orderId,100)}`);const orderSnap=await orderRef.get();if(!orderSnap.exists)publicError(`not-found`,`الطلب غير موجود.`);const order={id:orderSnap.id,...orderSnap.data()};if(!definition.from.includes(order.status))publicError(`failed-precondition`,`لا يمكن تنفيذ الإجراء في حالة الطلب الحالية.`);
  if(action===`publish_profile`&&(!order.paymentVerified||!order.adminApproved))publicError(`failed-precondition`,`يجب التحقق من الدفع واعتماد المحتوى قبل النشر.`);
  const now=Timestamp.now();const batch=db.batch();const update={status:definition.to,updatedAt:FieldValue.serverTimestamp(),publicMessage:text(input.publicMessage,500),statusHistory:FieldValue.arrayUnion({status:definition.to,at:now,by:admin.uid})};
  if(action===`verify_payment`){update.paymentVerified=true;update.paymentVerifiedAt=FieldValue.serverTimestamp();update.paymentVerifiedBy=admin.uid;const paymentQuery=await db.collection(`payments`).where(`orderId`,`==`,order.id).orderBy(`createdAt`,`desc`).limit(1).get();if(!paymentQuery.empty)batch.update(paymentQuery.docs[0].ref,{status:`verified`,verifiedAt:FieldValue.serverTimestamp(),verifiedBy:admin.uid,verificationNote:text(input.note,500)});}
  if(action===`reject_payment`){update.paymentVerified=false;const paymentQuery=await db.collection(`payments`).where(`orderId`,`==`,order.id).orderBy(`createdAt`,`desc`).limit(1).get();if(!paymentQuery.empty)batch.update(paymentQuery.docs[0].ref,{status:`rejected`,rejectedAt:FieldValue.serverTimestamp(),rejectedBy:admin.uid,verificationNote:text(input.note,500)});}
  if(action===`approve_profile`){update.adminApproved=true;update.adminApprovedAt=FieldValue.serverTimestamp();update.adminApprovedBy=admin.uid;update.profileStatus=`active`;}
  if(action===`publish_profile`){update.publishedAt=FieldValue.serverTimestamp();update.profileStatus=`active`;const publicData=publicProfileFromOrder(order);batch.set(db.doc(`publicProfiles/${order.slug}`),publicData,{merge:true});batch.set(db.doc(`profiles/${order.slug}`),{orderId:order.id,slug:order.slug,status:`published`,editTokenHash:order.editTokenHash,publicData,createdAt:order.createdAt,updatedAt:FieldValue.serverTimestamp()},{merge:true});batch.update(db.doc(`slugReservations/${order.slug}`),{status:`published`,publishedAt:FieldValue.serverTimestamp(),expiresAt:Timestamp.fromMillis(Date.now()+100*365*24*3600000)});}
  if(action===`suspend_profile`){update.profileStatus=`suspended`;update.suspendedAt=FieldValue.serverTimestamp();update.suspendedBy=admin.uid;batch.update(db.doc(`publicProfiles/${order.slug}`),{status:`suspended`,updatedAt:FieldValue.serverTimestamp()});batch.update(db.doc(`profiles/${order.slug}`),{status:`suspended`,updatedAt:FieldValue.serverTimestamp()});}
  if(action===`reactivate_profile`){update.profileStatus=`active`;update.reactivatedAt=FieldValue.serverTimestamp();update.reactivatedBy=admin.uid;batch.update(db.doc(`publicProfiles/${order.slug}`),{status:`published`,updatedAt:FieldValue.serverTimestamp()});batch.update(db.doc(`profiles/${order.slug}`),{status:`published`,updatedAt:FieldValue.serverTimestamp()});}
  if(action===`archive_order`){update.archived=true;const reservationRef=db.doc(`slugReservations/${order.slug}`);const reservation=await reservationRef.get();if(reservation.exists&&reservation.data().status===`reserved`)batch.update(reservationRef,{status:`released`,releasedAt:FieldValue.serverTimestamp(),releasedBy:admin.uid});}
  batch.update(orderRef,update);auditWrite(batch,{action,entityType:`order`,entityId:order.id,previousValue:{status:order.status},newValue:{status:definition.to},admin,note:input.note});notificationWrites(batch,{type:action,orderId:order.id,customerEmail:order.profile.email,customerPhone:order.profile.phone,title:`تحديث الطلب ${order.orderNumber}`,message:text(input.publicMessage,500)||`تم تحديث حالة طلبك إلى ${definition.to}.`,audience:`customer`});await batch.commit();return{success:true,status:definition.to};
});

exports.adminUpdateOrder = onCall(ADMIN_OPTIONS, async (request) => {
  const admin=await requireAdmin(request,[`super_admin`,`admin`]);const input=request.data||{};const orderRef=db.doc(`orders/${text(input.orderId,100)}`);const initial=await orderRef.get();if(!initial.exists)publicError(`not-found`,`الطلب غير موجود.`);const before={id:initial.id,...initial.data()};const updatedProfile=cleanProfile({...before.profile,...(input.profile||{})});
  if(!updatedProfile.fullNameArabic||!updatedProfile.displayName||!updatedProfile.phone||!updatedProfile.email)publicError(`invalid-argument`,`البيانات الأساسية لا يمكن أن تكون فارغة.`);const nextSlug=normalizeSlug(input.slug||before.slug);if(!validSlug(nextSlug))publicError(`invalid-argument`,`الرابط الجديد غير صالح.`);
  const nfc={assigned:Boolean(input.nfc?.assigned),serialNumber:text(input.nfc?.serialNumber,100),type:text(input.nfc?.type,60),assignedDate:text(input.nfc?.assignedDate,20),deliveryStatus:text(input.nfc?.deliveryStatus,40),notes:text(input.nfc?.notes,500)};
  await db.runTransaction(async(tx)=>{
    const fresh=await tx.get(orderRef);if(!fresh.exists)publicError(`not-found`,`الطلب غير موجود.`);const current={id:fresh.id,...fresh.data()};
    if(nextSlug!==current.slug){const newReservationRef=db.doc(`slugReservations/${nextSlug}`),newPublicRef=db.doc(`publicProfiles/${nextSlug}`),oldPublicRef=db.doc(`publicProfiles/${current.slug}`),oldPrivateRef=db.doc(`profiles/${current.slug}`);const refs=[tx.get(newReservationRef),tx.get(newPublicRef)];if([`published`,`suspended`].includes(current.status))refs.push(tx.get(oldPublicRef),tx.get(oldPrivateRef));const [reservation,publicExisting,oldPublic,oldPrivate]=await Promise.all(refs);const occupied=publicExisting.exists||(reservation.exists&&reservation.data().orderId!==current.id&&reservation.data().expiresAt?.toMillis()>Date.now()&&!Array.from([`expired`,`released`,`rejected`]).includes(reservation.data().status));if(occupied)publicError(`already-exists`,`الرابط الجديد مستخدم أو محجوز.`);
      tx.set(newReservationRef,{slug:nextSlug,orderId:current.id,customerUid:current.customerUid,status:current.status===`published`?`published`:`reserved`,createdAt:FieldValue.serverTimestamp(),expiresAt:current.status===`published`?Timestamp.fromMillis(Date.now()+100*365*24*3600000):Timestamp.fromMillis(Date.now()+72*3600000)});
      tx.set(db.doc(`slugReservations/${current.slug}`),{status:`redirected`,redirectTo:nextSlug,redirectedAt:FieldValue.serverTimestamp(),redirectedBy:admin.uid},{merge:true});
      if([`published`,`suspended`].includes(current.status)){const publicData={...(oldPublic.data()||publicProfileFromOrder({...current,profile:updatedProfile})),...updatedProfile,slug:nextSlug,updatedAt:FieldValue.serverTimestamp()};tx.set(newPublicRef,publicData,{merge:true});tx.set(db.doc(`profiles/${nextSlug}`),{...(oldPrivate.data()||{}),slug:nextSlug,orderId:current.id,status:current.status,editTokenHash:current.editTokenHash,publicData,updatedAt:FieldValue.serverTimestamp()},{merge:true});tx.set(oldPublicRef,{slug:current.slug,status:`redirect`,redirectTo:nextSlug,updatedAt:FieldValue.serverTimestamp()});tx.set(oldPrivateRef,{status:`redirect`,redirectTo:nextSlug,updatedAt:FieldValue.serverTimestamp()},{merge:true});}
    } else if([`published`,`suspended`].includes(current.status)){const publicData={...publicProfileFromOrder({...current,profile:updatedProfile}),...updatedProfile,nfc,status:current.status,updatedAt:FieldValue.serverTimestamp()};tx.set(db.doc(`publicProfiles/${current.slug}`),publicData,{merge:true});tx.set(db.doc(`profiles/${current.slug}`),{publicData,updatedAt:FieldValue.serverTimestamp()},{merge:true});}
    tx.update(orderRef,{slug:nextSlug,profile:updatedProfile,nfc,searchTokens:normalizedSearchTokens(current.orderNumber,updatedProfile.fullNameArabic,updatedProfile.fullNameEnglish,updatedProfile.displayName,updatedProfile.phone,updatedProfile.email,nextSlug),updatedAt:FieldValue.serverTimestamp()});
  });
  const batch=db.batch();auditWrite(batch,{action:`order_data_changed`,entityType:`order`,entityId:before.id,previousValue:{slug:before.slug,profile:before.profile,nfc:before.nfc||null},newValue:{slug:nextSlug,profile:updatedProfile,nfc},admin,note:input.note});await batch.commit();return{success:true,slug:nextSlug};
});

exports.trackProfileEvent = onCall({ ...PUBLIC_OPTIONS, maxInstances:50 }, async (request) => {
  const slug=normalizeSlug(request.data?.slug),eventName=text(request.data?.eventName,40),visitorHash=hash(text(request.data?.visitorId,100));if(!validSlug(slug)||!ALLOWED_EVENTS.has(eventName)||!visitorHash)return{accepted:false};const profile=await db.doc(`publicProfiles/${slug}`).get();if(!profile.exists||profile.data().status!==`published`||profile.data().analyticsEnabled===false)return{accepted:false};
  const day=new Date().toISOString().slice(0,10);const markerRef=db.doc(`analyticsVisitors/${slug}_${day}_${visitorHash.slice(0,24)}`),analyticsRef=db.doc(`profileAnalytics/${slug}`);await db.runTransaction(async(tx)=>{const marker=await tx.get(markerRef);const unique=!marker.exists;if(unique)tx.set(markerRef,{slug,day,createdAt:FieldValue.serverTimestamp()});const update={slug,updatedAt:FieldValue.serverTimestamp(),[`events.${eventName}`]:FieldValue.increment(1)};if(eventName===`view`)update.views=FieldValue.increment(1);else update.totalActions=FieldValue.increment(1);if(unique&&eventName===`view`)update.uniqueViews=FieldValue.increment(1);tx.set(analyticsRef,update,{merge:true});});return{accepted:true};
});

exports.updateSettings = onCall(ADMIN_OPTIONS, async (request) => {const admin=await requireAdmin(request,[`super_admin`]);const input=request.data?.settings||{};const baseUrl=cleanUrl(input.baseUrl)||DEFAULT_BASE_URL;const settings={brandName:text(input.brandName,80),baseUrl:baseUrl.replace(/\/$/,``),primaryColor:/^#[0-9a-f]{6}$/i.test(input.primaryColor)?input.primaryColor:`#099999`,cliqAlias:text(input.cliqAlias,50),currency:text(input.currency,3).toUpperCase(),supportNumber:text(input.supportNumber,30),supportEmail:text(input.supportEmail,180).toLowerCase(),orderExpirationHours:Math.max(1,Math.min(720,Number(input.orderExpirationHours||72))),slugReservationHours:Math.max(1,Math.min(720,Number(input.slugReservationHours||72))),paymentInstructions:text(input.paymentInstructions,1500),registrationOpen:Boolean(input.registrationOpen),maintenanceMode:Boolean(input.maintenanceMode),updatedAt:FieldValue.serverTimestamp(),updatedBy:admin.uid};const previous=(await db.doc(`settings/public`).get()).data()||null;const batch=db.batch();batch.set(db.doc(`settings/public`),settings,{merge:true});auditWrite(batch,{action:`settings_changed`,entityType:`settings`,entityId:`public`,previousValue:previous,newValue:settings,admin});await batch.commit();return{success:true};});

exports.bootstrapAdmin = onCall({ ...ADMIN_OPTIONS, secrets:[BOOTSTRAP_ADMIN_CODE], maxInstances:1 }, async (request) => {
  const code=text(request.data?.bootstrapCode,200);if(!code||!BOOTSTRAP_ADMIN_CODE.value()||!tokenMatches(code,hash(BOOTSTRAP_ADMIN_CODE.value())))publicError(`permission-denied`,`رمز التهيئة غير صحيح.`);const existing=await db.collection(`admins`).limit(1).get();if(!existing.empty)publicError(`already-exists`,`تم إنشاء مدير للنظام مسبقا.`);const email=text(request.data?.email,180).toLowerCase(),password=text(request.data?.password,200),name=text(request.data?.name,100);if(!email.includes(`@`)||password.length<10||!name)publicError(`invalid-argument`,`بيانات المدير غير مكتملة أو كلمة المرور ضعيفة.`);const user=await getAuth().createUser({email,password,displayName:name,emailVerified:false});await getAuth().setCustomUserClaims(user.uid,{admin:true,role:`super_admin`});const batch=db.batch();batch.set(db.doc(`admins/${user.uid}`),{name,email,role:`super_admin`,active:true,createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});batch.set(db.doc(`settings/public`),{brandName:`Contact Me`,baseUrl:DEFAULT_BASE_URL,primaryColor:`#099999`,cliqAlias:`BASEL09`,currency:`JOD`,supportNumber:`+962798054014`,supportEmail:`baselghanem21@gmail.com`,registrationOpen:true,maintenanceMode:false,orderExpirationHours:72,slugReservationHours:72,paymentInstructions:`حوّل المبلغ عبر CliQ واكتب رقم الطلب في ملاحظات الحوالة إن أمكن.`,createdAt:FieldValue.serverTimestamp()});
  const pricing=[{id:`basic`,nameAr:`الأساسية`,price:15,sortOrder:1},{id:`professional`,nameAr:`الاحترافية`,price:25,sortOrder:2,featured:true},{id:`premium`,nameAr:`المميزة`,price:40,sortOrder:3},{id:`company`,nameAr:`الشركات`,price:75,sortOrder:4}];pricing.forEach((item)=>batch.set(db.doc(`pricing/${item.id}`),{...item,currency:`JOD`,active:true,createdAt:FieldValue.serverTimestamp()}));const addons=[{id:`nfc-sticker`,nameAr:`ملصق NFC`,price:5,sortOrder:1},{id:`nfc-card`,nameAr:`بطاقة NFC`,price:12,sortOrder:2},{id:`custom-design`,nameAr:`تصميم خاص`,price:15,sortOrder:3},{id:`priority`,nameAr:`تنفيذ أولوية`,price:8,sortOrder:4}];addons.forEach((item)=>batch.set(db.doc(`addons/${item.id}`),{...item,currency:`JOD`,active:true,createdAt:FieldValue.serverTimestamp()}));auditWrite(batch,{action:`system_bootstrapped`,entityType:`admin`,entityId:user.uid,newValue:{role:`super_admin`},admin:{uid:user.uid,name}});await batch.commit();return{success:true};
});

exports.expireAbandonedOrders = onSchedule({ region:REGION, schedule:`every 60 minutes`, timeZone:`Asia/Amman`, maxInstances:1 }, async () => {
  const expiredReservations=await db.collection(`slugReservations`).where(`status`,`==`,`reserved`).where(`expiresAt`,`<=`,Timestamp.now()).limit(300).get();
  if(expiredReservations.empty)return;
  const batch=db.batch();
  for(const reservation of expiredReservations.docs){
    const data=reservation.data();batch.update(reservation.ref,{status:`expired`,expiredAt:FieldValue.serverTimestamp()});
    if(data.orderId){const orderRef=db.doc(`orders/${data.orderId}`);const orderSnap=await orderRef.get();if(orderSnap.exists&&[`submitted`,`awaiting_payment`,`payment_rejected`].includes(orderSnap.data().status)){batch.update(orderRef,{status:`expired`,updatedAt:FieldValue.serverTimestamp(),statusHistory:FieldValue.arrayUnion({status:`expired`,at:Timestamp.now(),by:`system`})});auditWrite(batch,{action:`order_expired`,entityType:`order`,entityId:data.orderId,previousValue:{status:orderSnap.data().status},newValue:{status:`expired`}});}}
  }
  await batch.commit();
});
