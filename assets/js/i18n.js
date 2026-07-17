export const TRANSLATIONS = Object.freeze({
  ar: Object.freeze({
    call: `اتصال`, whatsapp: `واتساب`, email: `بريد إلكتروني`,
    saveContact: `احفظني في جهات الاتصال`, share: `مشاركة البطاقة`,
    copyLink: `نسخ الرابط`, copied: `تم النسخ`, qr: `رمز QR`,
    unavailable: `هذه البطاقة غير متاحة حاليا.`, notFound: `لم يتم العثور على البطاقة.`,
    retry: `إعادة المحاولة`, loading: `جاري التحميل...`, website: `الموقع الإلكتروني`,
    location: `الموقع`, booking: `حجز موعد`, download: `تحميل`, services: `الخدمات`,
    portfolio: `الملفات والأعمال`, poweredBy: `صممت بواسطة Contact Me`
  }),
  en: Object.freeze({
    call: `Call`, whatsapp: `WhatsApp`, email: `Email`, saveContact: `Save Contact`,
    share: `Share Profile`, copyLink: `Copy Link`, copied: `Copied`, qr: `QR Code`,
    unavailable: `This profile is currently unavailable.`, notFound: `Profile not found.`,
    retry: `Retry`, loading: `Loading...`, website: `Website`, location: `Location`,
    booking: `Book`, download: `Download`, services: `Services`, portfolio: `Portfolio`,
    poweredBy: `Powered by Contact Me`
  })
});

export const t = (language, key) => TRANSLATIONS[language]?.[key] || TRANSLATIONS.ar[key] || key;

