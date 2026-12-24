import type { WorkerStatus } from './data';

// Pending is retained as a legacy status; registrations now receive immediate access.
export const hasWorkerAccess = (status: unknown): status is WorkerStatus => status === 'approved' || status === 'pending';
