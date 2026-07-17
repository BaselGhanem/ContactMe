# Testing checklist

- Enable Email/Password and Anonymous Authentication.
- Submit a complete Arabic, English, and bilingual order.
- Refresh every wizard step and confirm draft restoration; reselect files after refresh.
- Try reserved, unsafe, existing, expired, and concurrent slugs.
- Confirm a customer cannot read another order or payment document.
- Upload JPG, PNG, WEBP, oversize image, PDF, and executable files.
- Submit a payment claim with and without proof; confirm no automatic publication.
- Verify and reject payment as each role; verify support and reviewer are blocked where required.
- Request changes, approve content, publish, suspend, and reactivate.
- Open a clean slug URL directly and through QR/NFC on iPhone and Android.
- Download VCF and QR PNG; scan the printed QR at multiple sizes.
- Test Arabic RTL, English LTR, keyboard navigation, screen reader labels, and reduced motion.
- Test admin pagination, filters, CSV export, mobile cards, and empty/error/loading states.
- Confirm private payment proof URLs never appear in public profile documents.
- Confirm audit log entries exist for every sensitive action.

# Security checklist

- Keep `BOOTSTRAP_ADMIN_CODE` only in Firebase Functions Secret Manager.
- Delete or rotate the bootstrap secret after the first administrator is created.
- Require MFA for privileged Google and GitHub accounts.
- Never commit service-account JSON or GitHub tokens.
- Configure App Check before high-volume commercial launch.
- Review Firestore and Storage denied-request logs.
- Apply least privilege to service accounts and GitHub Actions.
- Set billing and usage alerts in Google Cloud.
- Review notification outbox access and third-party email/WhatsApp processors.
- Define retention periods for rejected orders, proof images, and analytics markers.
- Export audit and financial records before any retention cleanup.

# Launch checklist

- Replace sample prices and confirm CliQ alias.
- Publish legal text reviewed for the operating business and Jordanian law.
- Deploy rules, indexes, Functions, and Storage rules.
- Create the first administrator and test every role.
- Configure GitHub Pages source as GitHub Actions and enforce HTTPS.
- Verify the Pages URL and all clean slug routes.
- Add support response hours and refund workflow.
- Test two real CliQ transfers with unique order references.
- Program and test NFC stickers/cards with the final HTTPS profile URL only.
- Configure monitoring, budget alerts, backups, and incident contacts.

