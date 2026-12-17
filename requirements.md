# TMO Farms requirements

## Authentication and authorization

- Only Firebase Authentication accounts with a matching Firestore document at `admins/{uid}` may sign in to the farm app and access farm data.
- The `{uid}` document ID must exactly match the Firebase Authentication UID. Membership in the `admins` collection grants Admin access; the app does not consult `users` or require a `role` field.
- Profile display name may be stored as `name` or `displayName`; if absent, the app uses the email prefix.
- Provision Admin profile documents through the Firebase Console or a trusted Admin SDK. The client must not be able to grant Admin membership.
- Firestore farm collections and Firebase Storage receipts are restricted to authenticated accounts present in `admins/{uid}`. Non-admin Firebase accounts are denied access.

## Farm logs

- The Farm Logs workspace has separate Labour and Mortality records, stored in Firestore collections named `labour` and `mortality`.
- Labour entries record worker/crew, task, date, hours, optional batch, and notes. Labour payment amounts remain in the Expenses log under the existing Labour category to avoid double-counting farm costs; Labour-category expenses do not create inventory stock.
- Mortality entries record date, active batch, whole-number bird count, cause, and optional notes. Saving one atomically increments `batches/{batchId}.deadChicks`; remaining birds are `totalChicks - deadChicks` and cannot fall below zero.
- Existing batches without a `deadChicks` field are treated as having no recorded losses. Only active batches accept new mortality records.
- Dashboard and batch views use remaining birds for current flock counts, while preserving the original chicks-placed count.

## Expense categories

- External heat-source expenses are recorded under a dedicated `External Heat Source` category with Charcoal and Gas as the product choices.
- Charcoal is measured in bags and priced per bag; Gas is measured in kilograms and priced per kg. The expense total is quantity multiplied by that unit price.
