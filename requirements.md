# TMO Farms requirements

## Authentication and authorization

- Admins sign in with Firebase Authentication and are identified solely by a Firestore document at `admins/{uid}` whose ID matches the Firebase Auth UID. Admin profiles are provisioned through the Firebase Console or a trusted Admin SDK; clients cannot create or grant Admin membership.
- Workers register their own email and password. Registration creates a `users/{uid}` profile with `status: pending`; workers have no farm-data access until an Admin approves them.
- Admins can review pending worker accounts on the Users page and approve or revoke access. Worker status is controlled by Admin-only writes; a worker cannot approve themselves or change their role/status.
- Approved workers sign in using their own Firebase Authentication account and see a separate read-only view. They may read all farm collections, including expenses and sales, and view receipt images, but cannot create, edit, delete, clear data, approve users, or change settings.
- Firestore and Storage rules are authoritative: Admins retain farm-data CRUD; approved workers receive read-only farm-data access; pending/unapproved accounts receive no farm-data access.
- Profile display name may be stored as `name` or `displayName`; if absent, the app uses the email prefix.

## Farm logs

- The Farm Logs workspace has separate Labour and Mortality records, stored in Firestore collections named `labour` and `mortality`; approved workers can view these records read-only.
- Labour entries record worker/crew, task, date, hours, optional batch, and notes. Labour payment amounts remain in the Expenses log under the existing Labour category to avoid double-counting farm costs; Labour-category expenses do not create inventory stock.
- Mortality entries record date, active batch, whole-number bird count, cause, and optional notes. Saving one atomically increments `batches/{batchId}.deadChicks`; remaining birds are `totalChicks - deadChicks` and cannot fall below zero.
- Existing batches without a `deadChicks` field are treated as having no recorded losses. Only active batches accept new mortality records.
- Dashboard and batch views use remaining birds for current flock counts, while preserving the original chicks-placed count.

## Expense categories

- External heat-source expenses are recorded under a dedicated `External Heat Source` category with Charcoal and Gas as the product choices.
- Charcoal is measured in bags and priced per bag; Gas is measured in kilograms and priced per kg. The expense total is quantity multiplied by that unit price.

## Batch sales

- Admins can record full or partial sales against an active batch, including a backdated sale date, whole-bird quantity, price per bird, calculated total income, and optional buyer/notes.
- Sales are saved as batch-linked records. Saving a sale atomically increments the batch sold-bird counter, prevents selling more birds than remain after mortality and earlier sales, and marks a batch Sold when no birds remain.
- Remaining birds are `totalChicks - deadChicks - soldChicks`, clamped at zero. Older batches without a `soldChicks` field are treated as having no recorded sales.
- The Sales view shows transaction history, income totals, and per-batch sold and remaining counts.

## Historical records and data clearing

- Admins can enter historical dates for expenses, stock additions, inventory usage, batch start dates, labour logs, and mortality logs. Admins can edit any saved expense in place from the Expenses log, including its category-specific details and date, so a correction does not require deleting and recreating the record.
- Saving an expense edit updates the existing Firestore expense and recalculates its total; inventory quantities are reconciled when the edit changes a stock-tracked item, quantity, or category. Only Admins see and can submit the edit action.
- Admin-only Settings presents clear controls prominently for Expenses, Inventory, Batches, Usage, Labour, Mortality, Sales, or all farm records.
- On the first clear action, an Admin creates a clear password of at least eight characters. Persist only a salted PBKDF2 password hash and salt in the Admin-only Firestore document `adminSettings/clearDataPassword`; require the password for every subsequent clear and provide password-change and Firebase-account-reauthenticated recovery flows.
- Snapshot read failures remain visible with per-collection error details and a retry action. Settings displays the configured Firebase project ID so a successful empty read can be checked against the project containing existing records.
- Clearing Mortality resets all batch `deadChicks` counters to zero. Clearing Sales removes sales history and resets sold counters; clearing Expenses also removes receipt image files but does not alter the existing inventory balance snapshot. Clearing Usage deletes usage history but does not alter current stock. Clearing Inventory leaves usage history; clearing Batches also removes linked sales while retaining expenses and other logs.
- Clearing all farm data removes all seven farm collections and receipt files, but preserves `admins` documents and Firebase Authentication accounts. Farm-data deletion is not atomic across Firestore and Storage; failures are reported so an Admin can inspect and retry.
