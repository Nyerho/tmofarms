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
3. Create the first account in Firebase Authentication. In Firestore Console or with a trusted Admin SDK tool, create `users/{uid}` for that account with a `name` and `role: "Admin"`. Add each worker with a matching Auth UID and `role: "Worker"`. The application denies access to accounts without a valid role profile.
4. Add the deployed site's domain to Firebase Authentication's authorized domains. Review the Firebase API key's allowed APIs and HTTP referrers in Google Cloud Console.
5. Review and deploy the included rules with `firebase deploy --only firestore:rules,storage`. The rules require authenticated farm-member profiles, reserve record deletion for Admin, enforce non-negative inventory, and limit receipt uploads to authenticated image files under 10 MB. Test the rules with the Firebase Emulator Suite before using live farm data.

Collections used by the app are `expenses`, `inventory`, `batches`, and `usage`; receipts are stored under `receipts/{uid}/`. A new or empty farm starts with empty collections. This app will not seed sample data or import an old browser-local demo snapshot into Firestore.

## Deploy to Vercel

Import the private GitHub repository into a new Vercel project. Use the **Vite** framework preset, build command `pnpm build`, and output directory `dist`. Add the required Firebase `VITE_*` variables under Project Settings → Environment Variables for the environments you deploy, then redeploy. `vercel.json` includes an SPA rewrite so app routes refresh correctly.

The Firebase web configuration is delivered to the browser and is not a server secret. Protect user data with Authentication, Firestore and Storage rules, and authorized domains; never put Admin SDK credentials in client-side variables.
