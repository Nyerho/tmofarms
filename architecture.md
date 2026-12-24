# TMO Farms architecture

## Application

- Static single-page application built with React, TypeScript, and Vite. `src/App.tsx` composes the authenticated workspace; `src/data.ts` defines farm records; `src/farmLogic.ts` contains shared stock and flock calculations.
- Firebase Authentication provides email/password accounts. Firestore persists farm records and role profiles; Firebase Storage stores optional expense receipt images.
- The existing green farm-operations visual system is retained; role changes add navigation and controls without changing the overall design.

## Roles and authorization

- Admin is granted only by an `admins/{uid}` Firestore profile. Admins can read and manage farm data and approve or revoke workers.
- Worker self-registration creates `users/{uid}` with a pending status. Only an Admin can approve the profile. Pending accounts cannot access farm records.
- Approved workers use a separate read-only application view and can read all farm collections and receipt images. They cannot modify farm data or Admin settings.
- Firestore and Storage security rules enforce role access independently of client-side navigation and hidden controls. Worker approval is performed through Admin-authorized Firestore writes.

## Build and deployment

- Vite emits static assets to `dist`; the repository's production build is `pnpm build`. The app uses browser-safe Firebase configuration supplied through Vite environment variables; there is no custom application server.
