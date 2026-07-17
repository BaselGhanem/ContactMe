# Firestore schema

| Collection | Document key | Purpose | Public read |
|---|---|---|---|
| `admins` | Firebase Auth UID | Admin identity, role, active state | No |
| `orders` | Auto ID | Private customer submission, workflow, token hashes | No |
| `profiles` | Slug | Private profile record and edit-token hash | No |
| `publicProfiles` | Slug | Sanitized published profile renderer data | Published/suspended document only |
| `slugReservations` | Slug | Temporary or permanent ownership | No |
| `payments` | Auto ID | Payment claim and verification | No |
| `changeRequests` | Auto ID | Old/new value approval queue | No |
| `notifications` | Auto ID | In-app notification feed | Admin only |
| `notificationOutbox` | Auto ID | Email and future WhatsApp delivery queue | Super admin only |
| `profileAnalytics` | Slug | Aggregated counters | Admin only |
| `analyticsVisitors` | Slug/day/hash | Anonymous unique-view marker | No |
| `pricing` | Package ID | Package price and capabilities | Active packages |
| `addons` | Add-on ID | Optional order extras | Active add-ons |
| `settings` | `public` | Public operational configuration | Yes |
| `auditLogs` | Auto ID | Immutable administrative history | Admin only |
| `counters` | Counter name | Sequential business numbers | No |

All sensitive writes are performed by Cloud Functions using the Admin SDK. Frontend clients cannot change payment, approval, publication, or role fields.

