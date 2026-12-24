import type { WorkerStatus } from './data';

export const hasApprovedWorkerAccess = (status: unknown): status is WorkerStatus & 'approved' => status === 'approved';
