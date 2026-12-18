import express, { Router } from 'express';
import { authenticate, requireRole } from '../../src/modules/auth/auth.middleware.js';
import { verifyOrigin } from '../../src/modules/auth/csrf.middleware.js';
import { requireTenant, scopeToTenant } from '../../src/modules/auth/tenant.middleware.js';
import { errorHandler, TryError } from '../../src/utils/error.js';
import { sendSuccess } from '../../src/utils/response.js';

export interface MockRecord {
  _id: string;
  tenant_id: string;
  name: string;
}

export interface MockModel {
  findOne: (query: Record<string, unknown>) => Promise<MockRecord | null>;
}

/**
 * Test-only Express app mounting protected routes.
 * NOT mounted in `src/app.ts`; remove after S1-03 lands real protected routes.
 */
export function createProtectedTestApp(mockModel: MockModel) {
  const app = express();
  app.use(express.json());

  const router = Router();

  router.get(
    '/protected/me',
    verifyOrigin,
    authenticate,
    requireRole('owner', 'staff'),
    requireTenant,
    (req, res) => {
      sendSuccess(res, {
        message: 'OK',
        data: { user: req.user, tenantId: req.tenantId },
      });
    },
  );

  router.get(
    '/protected/owner-only',
    verifyOrigin,
    authenticate,
    requireRole('owner'),
    requireTenant,
    (req, res) => {
      sendSuccess(res, { message: 'OK', data: { user: req.user } });
    },
  );

  router.post(
    '/protected/records/:id',
    verifyOrigin,
    authenticate,
    requireRole('owner', 'staff'),
    requireTenant,
    async (req, res, next) => {
      const record = await mockModel.findOne(
        scopeToTenant(req.tenantId!, { _id: req.params['id'] }),
      );

      if (!record) {
        next(TryError('Record not found', 404, 'NOT_FOUND'));
        return;
      }

      sendSuccess(res, { message: 'Record fetched', data: { record } });
    },
  );

  app.use('/api/v1', router);
  app.use(errorHandler);

  return app;
}

