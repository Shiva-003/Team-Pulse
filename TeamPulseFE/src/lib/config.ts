// Same origin under /api, so the httpOnly SameSite=Strict refresh cookie works without CORS setup.
export const API_BASE: string = import.meta.env.VITE_API_BASE ?? '/api';

export const NOTIFICATION_POLL_MS = 30_000;
export const TOAST_MS = 5_000;
