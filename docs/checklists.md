# Deployment checklist

- Keep Firebase on Spark and do not attach billing.
- Enable Email/Password and Anonymous authentication.
- Create Firestore in Production mode.
- Deploy only `firestore:rules` and `firestore:indexes`.
- Create the first Authentication user and `admins/{uid}` document manually.
- In admin settings, save platform settings, packages, and add-ons.
- Enable GitHub Pages with GitHub Actions and add the Pages domain to Firebase authorized domains.
- Test order creation, payment data, admin approval, profile publication, tracking, and WhatsApp image link.
- Confirm there are no file inputs, Storage rules, Functions deployments, or billing secrets.
