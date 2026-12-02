import type { Response } from 'express';

// success shape: { success: true, data, message? }
export const ApiResponse = {
  ok<T>(res: Response, data: T, message?: string, status = 200): Response {
    return res.status(status).json({ success: true, data, ...(message ? { message } : {}) });
  },
  created<T>(res: Response, data: T, message?: string): Response {
    return ApiResponse.ok(res, data, message, 201);
  },
};
