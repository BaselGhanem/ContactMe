# Firestore collections

| Collection | Purpose | Public access |
|---|---|---|
| `orders` | Private order and profile draft | Customer creates; admins read/update |
| `orderStatus` | Minimal tracking record addressed by a capability ID | Exact-document read; admins control workflow |
| `paymentClaims` | Payer name, phone, amount, date, reference, and notes | Customer submits; admins review |
| `slugReservations` | Temporary slug ownership | Exact-document read; transactional customer create |
| `publicProfiles` | Published/suspended profile data | Published exact-document read |
| `profileAccess` | Hashed edit-token capability | Exact-document read only |
| `changeRequests` | Customer-requested profile changes | Customer creates; admins review |
| `supportMessages` | Support tickets | Customer creates; admins review |
| `pricing` / `addons` | Editable packages and extras | Active items public; super admin writes |
| `settings/public` | Public brand and payment settings | Public read; super admin writes |
| `profileAnalytics` / `analyticsVisitors` | Aggregate profile events | Anonymous-authenticated events; admins read |
| `admins` | Admin allow-list and role | User reads own record; Console creates first admin |
| `auditLogs` | Administrative action history | Admin read/create |

Images are not stored in Firebase. Customers send profile images through WhatsApp; admins save public image URLs inside the profile draft. Payment confirmation contains no proof image.
