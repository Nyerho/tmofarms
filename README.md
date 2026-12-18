# TMO Farms — Poultry Farm Logbook

Mobile-first farm operations app built with React, Vite, Firebase Authentication, Cloud Firestore, Cloud Storage, Recharts, Tesseract.js, jsPDF and SheetJS.

## Run locally

```bash
pnpm install
pnpm dev
```

The app requires Firebase configuration to sign in or access farm data. Without the required `VITE_FIREBASE_*` values, sign-in is disabled and the app shows no farm records. The app does not create or display demo records and does not persist farm records in browser storage.

## Firebase production setup

1. Create a Firebase Web app, enable Email/Password in Authentication, and create Firestore and Storage.
2. Set the required variables from `.env.example` in the local environment or the hosting provider. `VITE_FIREBASE_MEASUREMENT_ID` is optional and enables Analytics in supported browsers. Never commit `.env` files, service-account keys, or other server credentials.
3. Create each authorized account in Firebase Authentication. For every administrator, create a Firestore document in `admins` whose document ID is exactly that account's Firebase Auth UID. Add a `name` string (or `displayName`) for the profile. The app treats membership in `admins/{uid}` as Admin access; it does not use the `users` collection or a `role` field. Provision these documents in the Firebase Console or with a trusted Admin SDK tool; client-side writes are denied.
4. Add the deployed site's domain to Firebase Authentication's authorized domains. Review the Firebase API key's allowed APIs and HTTP referrers in Google Cloud Console.
5. Review and deploy the included rules with `firebase deploy --only firestore:rules,storage`. The rules require an authenticated UID with an `admins/{uid}` document for all farm data and receipt access, enforce non-negative inventory, allow that Admin-only role to access the clear-password settings document, limit receipt uploads to image files under 10 MB, and allow Admins to delete receipts during a farm-data reset. Test the rules with the Firebase Emulator Suite before using live farm data.

Collections used by the app are `expenses`, `inventory`, `batches`, `usage`, `labour`, and `mortality`; receipts are stored under `receipts/{uid}/`. Publish the updated Firestore and Storage rules before using password setup or reset operations. On first use, an Admin sets a persistent clear password; the app stores only a salted PBKDF2 hash in `adminSettings/clearDataPassword` and requires that password for each clear. Admins can change it or recover it after reauthenticating with their Firebase account password. The Settings page also shows the configured Firebase project ID; compare it with the Firebase Console project that contains the missing records. Read errors identify the affected collection(s) and include a retry action. Labour logs record workers, tasks, and hours; record labour pay in Expenses under the Labour category to keep financial reports accurate. Mortality records atomically update each batch's `deadChicks` count, which is subtracted from chicks placed to display birds remaining. Admins can backdate all farm records, including manual stock additions. Settings includes prominent clears for each collection and a password-confirmed full reset; deleting mortality also zeros batch mortality counters, clearing Expenses removes receipts, and the full reset preserves Admin profiles and Firebase Auth accounts. A new or empty farm starts with empty collections. This app will not seed sample data or import an old browser-local demo snapshot into Firestore.

## Deploy to Vercel

Import the private GitHub repository into a new Vercel project. Use the **Vite** framework preset, build command `pnpm build`, and output directory `dist`. Add the required Firebase `VITE_*` variables under Project Settings → Environment Variables for the environments you deploy, then redeploy. `vercel.json` includes an SPA rewrite so app routes refresh correctly.

The Firebase web configuration is delivered to the browser and is not a server secret. Protect user data with Authentication, Firestore and Storage rules, and authorized domains; never put Admin SDK credentials in client-side variables.
