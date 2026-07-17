# Contact Me

Commercial NFC/QR digital business-card platform built with vanilla HTML, CSS, JavaScript, Firebase, and GitHub Pages.

## Production architecture

- GitHub Pages serves one static application and one reusable profile renderer.
- Clean profile requests such as `/ContactMe/maya-haddad/` are handled by `404.html`, which extracts the slug, loads `profile.html`, and restores the clean URL with the History API.
- `publicProfiles/{slug}` contains only approved public fields. Orders, payments, edit tokens, admin notes, and audit records remain in private collections.
- Anonymous Firebase Authentication gives a new customer a scoped upload identity. Admins use Email/Password Authentication and an `admins` role document.
- Cloud Functions reserve slugs, create sequential order numbers, validate tracking tokens, process payment claims, enforce admin transitions, publish profiles, and aggregate privacy-respecting analytics.
- The customer cannot approve a payment or publish a profile. Publication requires `paymentVerified`, `adminApproved`, an owned slug, and active profile status.

## Local structure

```text
index.html / order.html / payment.html / profile.html / status.html
admin/                    Admin login, dashboard, orders, profiles, analytics, settings
assets/css/               Design system and page styles
assets/js/                Firebase client, flows, renderer, admin application
functions/                Firebase Cloud Functions
firestore.rules           Firestore authorization
storage.rules             File authorization and validation
firestore.indexes.json    Required compound indexes
.github/workflows/        Pages and backend deployment
docs/                     Schemas, test data, security and launch checklists
```

## 1. Firebase console setup

Project: `contact-39f81`

1. Upgrade the Firebase project to the Blaze plan; Functions and outbound notification integrations require billing.
2. In Authentication → Sign-in method, enable:
   - Email/Password
   - Anonymous
3. Create Cloud Firestore in production mode.
4. Enable Firebase Storage.
5. Add these authorized domains in Authentication:
   - `baselghanem.github.io`
   - the future custom domain
   - `localhost` for local testing
6. Install Node.js 22 and Firebase CLI locally.

```bash
npm install --global firebase-tools
firebase login
cd functions
npm ci
cd ..
```

## 2. Set the first-admin secret

Choose a long one-time code. Do not place it in any file or frontend setting.

```bash
firebase functions:secrets:set BOOTSTRAP_ADMIN_CODE --project contact-39f81
```

Deploy the backend:

```bash
firebase deploy --only functions,firestore:rules,firestore:indexes,storage --project contact-39f81
```

Open `/admin/login.html`, expand “إعداد أول مدير”, and enter the one-time code with the admin name, email, and a strong password. This operation works only while the `admins` collection is empty. It also seeds public settings, four packages, and four add-ons.

After successful setup, rotate or delete the bootstrap secret:

```bash
firebase functions:secrets:destroy BOOTSTRAP_ADMIN_CODE --project contact-39f81
```

If you destroy it, future Functions deployments may require temporarily setting it again because `bootstrapAdmin` declares the secret dependency. The endpoint still refuses to create another admin after the first document exists.

## 3. GitHub Pages

Repository: `BaselGhanem/ContactMe`

1. Open Settings → Pages.
2. Under Build and deployment, choose **GitHub Actions**.
3. Push to `main`, or run the “Deploy GitHub Pages” workflow manually.
4. The public URL is `https://baselghanem.github.io/ContactMe/`.

The Pages workflow copies frontend assets only. Backend source, rules, and documentation remain in the repository but are not included in the deployed website.

## 4. GitHub Actions backend deployment

Create a least-privilege Google service account with permissions to deploy Firebase Functions, Firestore rules/indexes, and Storage rules. Download its JSON once and store the full JSON in the repository secret:

`FIREBASE_SERVICE_ACCOUNT_CONTACT_39F81`

Do not commit the JSON. Run the “Deploy Firebase Backend” workflow manually after setting the secret. Manual dispatch prevents a frontend change from redeploying privileged infrastructure automatically.

## 5. Brand, price, and domain

Static defaults are centralized in `assets/js/config.js`. Operational values are stored in `settings/public`, `pricing`, and `addons`, and can be changed by the super admin.

Before accepting payments, confirm:

- CliQ alias: `BASEL09`
- Currency: `JOD`
- Package and add-on prices
- Support phone and email
- Registration status and payment instructions

## 6. Custom domain

1. Choose the final domain, for example `contactme.jo`.
2. Add it in GitHub Settings → Pages → Custom domain.
3. Create the DNS records GitHub displays for the selected apex or subdomain setup.
4. Wait for DNS verification, then enable **Enforce HTTPS**.
5. Add a `CNAME` file containing the exact domain.
6. Change `baseUrl`, `profileBaseUrl`, and `domain` once in `assets/js/config.js`.
7. Update Authentication authorized domains, `robots.txt`, `sitemap.xml`, and the profile URL returned by `getOrderStatus` in `functions/index.js`.

Do not configure the domain until it is owned and its exact DNS target is known.

## 7. NFC programming

Use an NFC writer such as NFC Tools:

1. Select Write → Add a record → URL/URI.
2. Enter only the final HTTPS public URL, for example `https://baselghanem.github.io/ContactMe/maya-haddad/`.
3. Write the tag and test it on both iPhone and Android before locking it.
4. Lock a tag only after the URL has been verified; locking is usually permanent.

The visitor does not need an application. The tag stores only the public URL and no customer secret.

## 8. Notifications

Functions create dashboard notifications and records in `notificationOutbox`. Email delivery can be connected to Firebase Trigger Email or a Cloud Function provider. `whatsapp_future` records are deliberately not sent until an approved WhatsApp Business API provider is configured. No private provider credentials belong in frontend code.

## 9. Test and launch

Use [docs/checklists.md](docs/checklists.md). Example non-real data is in [docs/sample-data.json](docs/sample-data.json), and collection ownership is documented in [docs/firestore-schema.md](docs/firestore-schema.md).

## Important operational notes

- Firebase Web API keys are public application identifiers. Security is enforced through Authentication, Firestore/Storage rules, App Check, and server-side validation.
- Payment proof links are capability URLs visible only in private admin data. Treat them as sensitive and define a retention policy.
- For commercial scale, enable App Check, billing alerts, scheduled cleanup of expired reservations, automated backups, and a reviewed legal/privacy policy.
