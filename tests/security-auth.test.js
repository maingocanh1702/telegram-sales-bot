import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

process.env.BOT_TOKEN = 'test:0000000000000000000000000000000';
process.env.ADMIN_TELEGRAM_ID = '123456789';
process.env.BANK_CODE = 'OCB';
process.env.BANK_ACCOUNT_NO = '000000';
process.env.ADMIN_API_KEY = 'admin_secret_key_for_unit_test_123456';
process.env.SEPAY_API_KEY = 'sepay_secret_key_for_unit_test_654321';
process.env.SEPAY_WEBHOOK_API_KEY = 'sepay_secret_key_for_unit_test_654321';
process.env.WEBHOOK_PATH = '/webhook/test-secret-path';

const { verifySepayAuthHeader, setupWebhookHandler } = require('../src/handlers/webhookHandler');
const { setupAdminAPI } = require('../src/handlers/adminAPI');

function createMockRes() {
    const res = {
        statusCode: 200,
        body: null,
        status(code) { this.statusCode = code; return this; },
        json(data) { this.body = data; return this; },
    };
    return res;
}

describe('Security Auth (R3-04): Webhook Apikey & Admin Header-Only', () => {
    it('accepts valid Authorization: Apikey header (case-insensitive scheme)', () => {
        expect(verifySepayAuthHeader('Apikey sepay_secret_key_for_unit_test_654321', 'sepay_secret_key_for_unit_test_654321')).toBe(true);
        expect(verifySepayAuthHeader('apikey sepay_secret_key_for_unit_test_654321', 'sepay_secret_key_for_unit_test_654321')).toBe(true);
    });

    it('rejects missing, wrong, empty, or Bearer headers on webhook auth', () => {
        expect(verifySepayAuthHeader(undefined, 'secret')).toBe(false);
        expect(verifySepayAuthHeader('', 'secret')).toBe(false);
        expect(verifySepayAuthHeader('Bearer secret', 'secret')).toBe(false);
        expect(verifySepayAuthHeader('Apikey wrong', 'secret')).toBe(false);
        expect(verifySepayAuthHeader('Apikey secret', '')).toBe(false);
    });

    it('enforces header-only x-api-key on /api/admin (rejects ?apiKey= and SEPAY_API_KEY)', () => {
        let adminMiddleware = null;
        const fakeApp = {
            use(prefix, fn) { if (prefix === '/api/admin') adminMiddleware = fn; },
            get() {}, post() {}, put() {}, delete() {},
        };
        setupAdminAPI(fakeApp, null);
        expect(typeof adminMiddleware).toBe('function');

        // 1. Query param ?apiKey= must be rejected with 401
        let calledNext = false;
        const resQuery = createMockRes();
        adminMiddleware(
            { headers: {}, query: { apiKey: 'admin_secret_key_for_unit_test_123456' } },
            resQuery,
            () => { calledNext = true; }
        );
        expect(calledNext).toBe(false);
        expect(resQuery.statusCode).toBe(401);

        // 2. SEPAY_API_KEY must be rejected with 401 on admin routes
        const resSepay = createMockRes();
        adminMiddleware(
            { headers: { 'x-api-key': 'sepay_secret_key_for_unit_test_654321' }, query: {} },
            resSepay,
            () => { calledNext = true; }
        );
        expect(calledNext).toBe(false);
        expect(resSepay.statusCode).toBe(401);

        // 3. Valid x-api-key header calls next()
        const resValid = createMockRes();
        adminMiddleware(
            { headers: { 'x-api-key': 'admin_secret_key_for_unit_test_123456' }, query: {} },
            resValid,
            () => { calledNext = true; }
        );
        expect(calledNext).toBe(true);
    });

    it('enforces Authorization: Apikey on SePay webhook handler', async () => {
        let webhookHandler = null;
        const fakeApp = {
            post(path, fn) { if (path === '/webhook/test-secret-path') webhookHandler = fn; },
        };
        setupWebhookHandler(fakeApp, null);
        expect(typeof webhookHandler).toBe('function');

        // Missing header -> 401
        const resNoAuth = createMockRes();
        await webhookHandler({ headers: {}, body: { transferType: 'out' } }, resNoAuth);
        expect(resNoAuth.statusCode).toBe(401);

        // Valid Apikey header -> 200
        const resValid = createMockRes();
        await webhookHandler(
            { headers: { authorization: 'Apikey sepay_secret_key_for_unit_test_654321' }, body: { transferType: 'out' } },
            resValid
        );
        expect(resValid.statusCode).toBe(200);
        expect(resValid.body).toEqual({ success: true });
    });
});
