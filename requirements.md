# TMO Farms requirements

## Authentication and authorization

- Only Firebase Authentication accounts with a matching Firestore document at `admins/{uid}` may sign in to the farm app and access farm data.
- The `{uid}` document ID must exactly match the Firebase Authentication UID. Membership in the `admins` collection grants Admin access; the app does not consult `users` or require a `role` field.
- Profile display name may be stored as `name` or `displayName`; if absent, the app uses the email prefix.
- Provision Admin profile documents through the Firebase Console or a trusted Admin SDK. The client must not be able to grant Admin membership.
- Firestore farm collections and Firebase Storage receipts are restricted to authenticated accounts present in `admins/{uid}`. Non-admin Firebase accounts are denied access.
