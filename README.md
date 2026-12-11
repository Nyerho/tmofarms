# TMO Farms — Poultry Farm Logbook

Mobile-first farm operations app built with React, Vite, Tailwind CSS, Firebase-ready services, Recharts, Tesseract.js, jsPDF and SheetJS.

## Run locally

```bash
pnpm install
pnpm dev
```

Without Firebase environment variables the app runs in local demo mode and keeps edits in browser `localStorage`. Demo sign-in: **owner@tmofarms.com / farm2025**. Use **worker@tmofarms.com / farm2025** to preview worker permissions. These demo credentials are only for local mode.

## Firebase setup

Create a Firebase Web app, enable Email/Password in Authentication, create Firestore and Storage, then set the `VITE_FIREBASE_*` variables from `.env.example` in your local environment or Vercel Project Settings. Never commit a real `.env` file. Create a `users/{uid}` profile document for every signed-in user with `name` and `role` (`Admin` or `Worker`). **Set up the first Admin profile in the Firebase Console before deploying the supplied rules**; client-side role controls are not a security boundary.

If all farm collections are empty at first sign-in, the app seeds the requested sample records (Batch 1, Starter Feed, and related sample expenses) into Firestore. Remove those sample records when ready to enter live farm data. Collections used: `expenses`, `inventory`, `batches`, and `usage`; receipt uploads are stored under `receipts/{uid}/`.

Starter security policies are in `firestore.rules` and `storage.rules`; `firebase.json` points the Firebase CLI at those files. Review and deploy them with `firebase deploy --only firestore:rules,storage`. They require Firestore role profiles, restrict record access to `Admin` and `Worker`, reserve deletion for Admin, enforce non-negative inventory, and limit receipts to authenticated image uploads under 10 MB. Review the policies for your own farm operations before production use.

## Deploy to Vercel

Import this project into Vercel. Framework preset: **Vite**; build command: `pnpm build` (or `npm run build`); output directory: `dist`. Add the Firebase `VITE_FIREBASE_*` environment variables under Vercel Project Settings → Environment Variables and redeploy. `vercel.json` includes an SPA rewrite so app routes refresh correctly.

`VITE_FIREBASE_MEASUREMENT_ID` is optional; set it to enable Firebase Analytics in supported browsers. The Firebase web configuration is delivered to the browser, so protect Firestore and Storage with the included rules and configure Authentication and authorized domains in Firebase Console.
