import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { getOpenAPIDocument } from '../src/config/openapi.js';

describe('OpenAPI 3.1 Setup', () => {
  it('generates a valid OpenAPI 3.1 document structure with /health path and security schemes', () => {
    const document = getOpenAPIDocument();

    expect(document.openapi).toBe('3.1.0');
    expect(document.info).toEqual(
      expect.objectContaining({
        title: 'QueueOS API',
        version: expect.any(String),
      }),
    );
    expect(document.paths).toHaveProperty('/health');
    expect(document.paths?.['/health']).toHaveProperty('get');
    expect(document.components?.securitySchemes).toHaveProperty('bearerAuth');
    expect(document.components?.schemas).toHaveProperty('SuccessResponse');
    expect(document.components?.schemas).toHaveProperty('ErrorResponse');
  });

  it('serves the OpenAPI specification as JSON via GET /api/v1/docs/openapi.json', async () => {
    const response = await request(app).get('/api/v1/docs/openapi.json');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/application\/json/);
    expect(response.body).toEqual(
      expect.objectContaining({
        openapi: '3.1.0',
        info: expect.objectContaining({
          title: 'QueueOS API',
        }),
      }),
    );
    expect(response.body.paths).toHaveProperty('/health');
  });
});

import {
  joinQueueBodySchema,
  staffTokenStatusBodySchema,
} from '../src/modules/token/token.validation.js';

describe('S2-09 OpenAPI Queue Endpoints', () => {
  it('registers all 8 public and staff queue paths with expected methods, security, and error codes', () => {
    const doc = getOpenAPIDocument();
    const paths = doc.paths as Record<string, Record<string, { security?: unknown[]; responses?: Record<string, unknown> }>>;

    expect(doc.components?.securitySchemes).toHaveProperty('cookieAuth');

    const publicPaths: Array<[string, 'get' | 'post', string[]]> = [
      ['/api/v1/public/branches/{branchId}/live-queue', 'get', ['200', '404', '429']],
      ['/api/v1/public/branches/{branchId}/queue/join', 'post', ['201', '400', '404', '409', '429']],
      ['/api/v1/public/queue/{tokenId}/status', 'post', ['200', '400', '404', '429']],
      ['/api/v1/public/queue/{tokenId}/cancel', 'post', ['200', '400', '404', '409', '429']],
    ];

    for (const [p, method, codes] of publicPaths) {
      const op = paths[p]?.[method];
      expect(op).toBeDefined();
      expect(op?.security).toBeUndefined();
      for (const code of codes) {
        expect(op?.responses).toHaveProperty(code);
      }
    }

    const staffPaths: Array<[string, 'get' | 'post' | 'patch', string[]]> = [
      ['/api/v1/branches/{branchId}/queue/current', 'get', ['200', '401', '403', '404']],
      ['/api/v1/branches/{branchId}/queue/call-next', 'post', ['200', '401', '403', '404', '409']],
      ['/api/v1/queue/{tokenId}/status', 'patch', ['200', '400', '401', '403', '404', '409']],
      ['/api/v1/staff/{staffId}', 'patch', ['200', '400', '401', '403', '404']],
    ];

    for (const [p, method, codes] of staffPaths) {
      const op = paths[p]?.[method];
      expect(op).toBeDefined();
      expect(op?.security).toEqual([{ cookieAuth: [] }]);
      for (const code of codes) {
        expect(op?.responses).toHaveProperty(code);
      }
    }

    for (const p of Object.keys(paths)) {
      expect(p).not.toContain('{phone}');
      expect(p).not.toContain('{join_code}');
    }
  });

  it('request schemas reject invalid phone and invalid status enum', () => {
    expect(
      joinQueueBodySchema.safeParse({
        name: 'Rakesh',
        phone: '12345',
        service_id: '507f1f77bcf86cd799439011',
        dpdp_consent: true,
      }).success,
    ).toBe(false);

    expect(
      staffTokenStatusBodySchema.safeParse({ status: 'invalid_status' }).success,
    ).toBe(false);
  });
});

describe('S3-00 OpenAPI Staff & Service Endpoints', () => {
  it('registers all 6 staff and service paths with expected methods, security, and error codes', () => {
    const doc = getOpenAPIDocument();
    const paths = doc.paths as Record<string, Record<string, { security?: unknown[]; responses?: Record<string, unknown> }>>;

    const protectedPaths: Array<[string, 'get' | 'post' | 'patch', string[]]> = [
      ['/api/v1/branches/{branchId}/staff', 'get', ['200', '400', '401', '403', '404']],
      ['/api/v1/branches/{branchId}/staff', 'post', ['201', '400', '401', '403', '404']],
      ['/api/v1/branches/{branchId}/services', 'get', ['200', '400', '401', '403', '404']],
      ['/api/v1/branches/{branchId}/services', 'post', ['201', '400', '401', '403', '404']],
      ['/api/v1/services/{serviceId}', 'patch', ['200', '400', '401', '403', '404']],
    ];

    for (const [p, method, codes] of protectedPaths) {
      const op = paths[p]?.[method];
      expect(op).toBeDefined();
      expect(op?.security).toEqual([{ cookieAuth: [] }]);
      for (const code of codes) {
        expect(op?.responses).toHaveProperty(code);
      }
    }

    const publicOp = paths['/api/v1/public/branches/{branchId}/services']?.['get'];
    expect(publicOp).toBeDefined();
    expect(publicOp?.security).toBeUndefined();
    expect(publicOp?.responses).toHaveProperty('200');
    expect(publicOp?.responses).toHaveProperty('400');
    expect(publicOp?.responses).toHaveProperty('404');

    for (const p of Object.keys(paths)) {
      expect(p).not.toContain('{phone}');
      expect(p).not.toContain('{join_code}');
    }
  });
});
