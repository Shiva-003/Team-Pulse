import type { NextFunction, Request, RequestHandler, Response } from 'express';

// Express 4 does not catch rejected promises, so pass them to next
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };
