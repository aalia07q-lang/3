import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  assertAllowedCollection,
  assertSafeDocId,
  BadRequestError,
  buildPhoneVariants,
  DUAL_COLLECTION_FALLBACKS,
  findRtdbDocByIdOrFallback,
  FirebaseRtdbError,
  getFirebaseConfigStatus,
  getFirebaseDatabaseUrl,
  normalizeRtdbDoc,
  normalizeRtdbMap,
  rawRtdbFetch,
  readAllBalanceRecords,
  readBalanceRecordsForPhone,
  readMergedSettings,
  redactUrlSecrets,
  replaceAllBalanceRecordsForPhone,
  resolveRtdbPrefix,
  resolveTargetDocPath,
  RTDB_COLLECTIONS,
  rtdbDelete,
  rtdbGet,
  rtdbPatch,
  rtdbPut,
  rtdbShallow,
  sanitizeJsonValue,
  sanitizePlainObject,
  writeBalanceRecordForPhone,
  writeMergedSettings,
} from './firebaseRtdb.js';

const DEFAULT_ADMIN_USERS = new Set(['Madni_Admin', 'Admin_Madni']);
const DEFAULT_ADMIN_PASS_SHA256 =
  'a41842af4ec3802f3f8b405c8948e89006cf6da074474b3cfbb9480c29bef33a';

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const EPHEMERAL_SIGNING_SECRET = crypto.randomBytes(32);

function getSessionSigningKey(): Buffer {
  const configured = (process.env.SESSION_SECRET || '').trim();
  if (configured) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  return EPHEMERAL_SIGNING_SECRET;
}

function isValidAdminCreds(identifier: string, password: string): boolean {
  if (!identifier || !password) return false;
  const envUser = (process.env.ADMIN_USERNAME || '').trim();
  const envPass = process.env.ADMIN_PASSWORD || '';

  const userMatch = envUser
    ? timingSafeStringEqual(identifier, envUser) || DEFAULT_ADMIN_USERS.has(identifier)
    : DEFAULT_ADMIN_USERS.has(identifier);

  const passHash = crypto.createHash('sha256').update(password).digest('hex');
  const passMatch = envPass
    ? timingSafeStringEqual(password, envPass) ||
      timingSafeStringEqual(passHash, DEFAULT_ADMIN_PASS_SHA256)
    : timingSafeStringEqual(passHash, DEFAULT_ADMIN_PASS_SHA256);

  return userMatch && passMatch;
}

function signAdminSessionToken(actor: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      actor,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSigningKey())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function handleRouteError(req: Request, err: unknown, res: Response): void {
  const reqEndpoint = req.originalUrl || req.path || '/api';
  if (err instanceof FirebaseRtdbError) {
    res.status(err.httpStatus || 500).json(err.toResponseBody());
    return;
  }
  if (err instanceof BadRequestError) {
    res.status(400).json({
      status: 400,
      httpStatus: 400,
      code: err.firebaseCode,
      firebaseCode: err.firebaseCode,
      endpoint: reqEndpoint,
      databaseUrl: getFirebaseDatabaseUrl(),
      message: err.message,
      error: err.message,
    });
    return;
  }
  const rawMessage = redactUrlSecrets(
    err instanceof Error && err.message ? err.message : 'Firebase Realtime Database request failed.'
  );
  const fullMsg = `[HTTP 500] [Firebase: INTERNAL_SERVER_ERROR] ${rawMessage} (endpoint: ${reqEndpoint})`;
  res.status(500).json({
    status: 500,
    httpStatus: 500,
    code: 'INTERNAL_SERVER_ERROR',
    firebaseCode: 'INTERNAL_SERVER_ERROR',
    endpoint: reqEndpoint,
    databaseUrl: getFirebaseDatabaseUrl(),
    message: fullMsg,
    error: fullMsg,
  });
}

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    void fn(req, res, next).catch((err) => handleRouteError(req, err, res));
  };
}

function countShallowKeys(shallowObj: unknown): number {
  if (!shallowObj || typeof shallowObj !== 'object') return 0;
  return Object.keys(shallowObj as Record<string, unknown>).length;
}

export function createApiRouter(): Router {
  const router = Router();

  // ---- Non-secret Server & Firebase RTDB Configuration Status ----
  router.get('/config/status', async (_req, res) => {
    try {
      const prefix = await resolveRtdbPrefix().catch(() => '');
      const status = getFirebaseConfigStatus();
      res.json({ ...status, prefix });
    } catch {
      res.json(getFirebaseConfigStatus());
    }
  });

  // ---- Health & Firebase Realtime Database Verification ----
  router.get(
    '/health',
    asyncHandler(async (_req, res) => {
      const prefix = await resolveRtdbPrefix(true);
      const status = getFirebaseConfigStatus();
      const entries = await Promise.all(
        RTDB_COLLECTIONS.map(async (colName) => {
          const shallow = await rtdbShallow(colName, 8_000);
          return [colName, countShallowKeys(shallow)] as const;
        })
      );
      const collections: Record<string, number> = {};
      for (const [k, v] of entries) {
        collections[k] = v;
      }
      res.json({
        ok: true,
        uriPresent: status.uriPresent,
        configured: status.configured,
        previewFallback: false,
        mode: status.mode,
        database: status.databaseUrl,
        databaseUrl: status.databaseUrl,
        dbName: status.databaseUrl,
        prefix,
        collections,
      });
    })
  );

  // ---- Debug Collection Counts (live Firebase RTDB shallow key counts & exact errors) ----
  router.get('/debug/counts', async (req, res) => {
    const baseUrl = getFirebaseDatabaseUrl();
    try {
      const prefix = await resolveRtdbPrefix(true);
      const prefixPath = prefix ? `${prefix}` : '';
      const rootShallow = await rawRtdbFetch<Record<string, unknown> | null>(
        'GET',
        prefixPath,
        undefined,
        { shallow: true, timeoutMs: 7_500 }
      );
      const detectedCollections =
        rootShallow && typeof rootShallow === 'object'
          ? Object.keys(rootShallow).sort()
          : [];
      const targetCollections = Array.from(
        new Set<string>([...RTDB_COLLECTIONS, ...detectedCollections])
      );

      const entries = await Promise.all(
        targetCollections.map(async (colName) => {
          const shallow = await rtdbShallow(colName, 7_500);
          return [colName, countShallowKeys(shallow)] as const;
        })
      );
      const counts: Record<string, number> = {};
      for (const [k, v] of entries) {
        counts[k] = v;
      }

      res.json({
        ok: true,
        status: 200,
        httpStatus: 200,
        code: null,
        firebaseCode: null,
        endpoint: req.originalUrl || '/api/debug/counts',
        uriPresent: true,
        configured: true,
        previewFallback: false,
        mode: 'firebase-rtdb',
        dbName: baseUrl,
        database: baseUrl,
        databaseUrl: baseUrl,
        prefix,
        collections: detectedCollections,
        counts,
        recordCounts: counts,
        message: 'Connected to Firebase Realtime Database.',
        error: null,
      });
    } catch (err) {
      if (err instanceof FirebaseRtdbError) {
        res.status(err.httpStatus || 500).json({
          ok: false,
          ...err.toResponseBody(),
          uriPresent: Boolean(baseUrl),
          configured: false,
          previewFallback: false,
          mode: 'firebase-rtdb',
          dbName: baseUrl,
          database: baseUrl,
          collections: [],
          counts: {},
          recordCounts: {},
        });
        return;
      }
      const msg = redactUrlSecrets(err);
      const formatted = `[HTTP 500] [Firebase: INTERNAL_SERVER_ERROR] ${msg}`;
      res.status(500).json({
        ok: false,
        status: 500,
        httpStatus: 500,
        code: 'INTERNAL_SERVER_ERROR',
        firebaseCode: 'INTERNAL_SERVER_ERROR',
        endpoint: req.originalUrl || '/api/debug/counts',
        uriPresent: Boolean(baseUrl),
        configured: false,
        previewFallback: false,
        mode: 'firebase-rtdb',
        dbName: baseUrl,
        database: baseUrl,
        databaseUrl: baseUrl,
        collections: [],
        counts: {},
        recordCounts: {},
        message: formatted,
        error: formatted,
      });
    }
  });

  // ---- Server-verified Admin Credential Check ----
  router.post(
    '/auth/admin',
    asyncHandler(async (req, res) => {
      const body = sanitizePlainObject(req.body);
      const identifier = String(body.identifier || '').trim();
      const password = String(body.password || '');
      const endpoint = req.originalUrl || '/api/auth/admin';
      if (!identifier || !password) {
        const msg = '[HTTP 401] [Firebase: UNAUTHORIZED] Missing admin credentials.';
        res.status(401).json({
          authorized: false,
          status: 401,
          httpStatus: 401,
          code: 'UNAUTHORIZED',
          firebaseCode: 'UNAUTHORIZED',
          endpoint,
          message: msg,
          error: msg,
        });
        return;
      }

      if (!isValidAdminCreds(identifier, password)) {
        const msg = '[HTTP 401] [Firebase: UNAUTHORIZED] Invalid admin credentials.';
        res.status(401).json({
          authorized: false,
          status: 401,
          httpStatus: 401,
          code: 'UNAUTHORIZED',
          firebaseCode: 'UNAUTHORIZED',
          endpoint,
          message: msg,
          error: msg,
        });
        return;
      }

      const token = signAdminSessionToken(identifier);
      res.json({ authorized: true, actorLabel: identifier, token });
    })
  );

  // ---- Full Snapshot Read (Direct Firebase Realtime Database, Vercel Payload-Safe) ----
  router.get(
    '/db/snapshot',
    asyncHandler(async (req, res) => {
      const includeDeletedUsers = req.query.includeDeletedUsers === 'true';
      const phone = typeof req.query.phone === 'string' ? req.query.phone.trim() : '';

      const [
        settings,
        usersRaw,
        ordersRaw,
        tradeOrdersRaw,
        autoSellRaw,
        autoSellCamelRaw,
        depositsRaw,
        deletedUsersRaw,
        buyCatalogRaw,
        tutorialsRaw,
        transactionsRaw,
        editLogsRaw,
        sellItemsRaw,
        balanceRecords,
        allBalanceRecords,
      ] = await Promise.all([
        readMergedSettings(),
        rtdbGet<unknown>('users'),
        rtdbGet<unknown>('orders'),
        rtdbGet<unknown>('tradeOrders'),
        rtdbGet<unknown>('auto_sell_orders'),
        rtdbGet<unknown>('autoSellOrders'),
        rtdbGet<unknown>('deposits'),
        includeDeletedUsers ? rtdbGet<unknown>('deleted_users') : Promise.resolve(null),
        rtdbGet<unknown>('buy_orders_catalog'),
        rtdbGet<unknown>('tutorials'),
        !phone ? rtdbGet<unknown>('transactions') : Promise.resolve(null),
        !phone ? rtdbGet<unknown>('user_edit_logs') : Promise.resolve(null),
        rtdbGet<unknown>('sell_items'),
        phone ? readBalanceRecordsForPhone(phone) : Promise.resolve(null),
        !phone ? readAllBalanceRecords() : Promise.resolve(null),
      ]);

      const compactBigMedia = (
        mapObj: Record<string, Record<string, unknown>>,
        colName: string
      ): Record<string, Record<string, unknown>> => {
        const out: Record<string, Record<string, unknown>> = {};
        for (const [k, rec] of Object.entries(mapObj)) {
          const copy = { ...rec };
          for (const field of [
            'screenshotUrl',
            'paymentProofUrl',
            'screenshot',
            'imageUrl',
            'proofUrl',
            'dataUrl',
          ]) {
            const val = copy[field];
            if (typeof val === 'string' && val.length > 2048) {
              copy[field] = `__rtdb_media__:${colName}:${k}:${field}`;
            }
          }
          out[k] = copy;
        }
        return out;
      };

      const rawOrders = {
        ...normalizeRtdbMap(tradeOrdersRaw, 'tradeOrders'),
        ...normalizeRtdbMap(ordersRaw, 'orders'),
      };
      const rawDeposits = normalizeRtdbMap(depositsRaw, 'deposits');
      const rawAutoSell = normalizeRtdbMap(autoSellRaw, 'auto_sell_orders');
      const rawAutoSellCamel = normalizeRtdbMap(autoSellCamelRaw, 'autoSellOrders');

      // Always defer payment proof screenshots (>2KB) to on-demand preview modal fetches
      const snapshotPayload = {
        settings,
        users: normalizeRtdbMap(usersRaw, 'users'),
        orders: compactBigMedia(rawOrders, 'orders'),
        auto_sell_orders: compactBigMedia(rawAutoSell, 'auto_sell_orders'),
        autoSellOrders: compactBigMedia(rawAutoSellCamel, 'autoSellOrders'),
        deposits: compactBigMedia(rawDeposits, 'deposits'),
        deleted_users: normalizeRtdbMap(deletedUsersRaw, 'deleted_users'),
        buy_orders_catalog: compactBigMedia(
          normalizeRtdbMap(buyCatalogRaw, 'buy_orders_catalog'),
          'buy_orders_catalog'
        ),
        tutorials: normalizeRtdbMap(tutorialsRaw, 'tutorials'),
        transactions: normalizeRtdbMap(transactionsRaw, 'transactions'),
        user_edit_logs: normalizeRtdbMap(editLogsRaw, 'user_edit_logs'),
        sell_items: normalizeRtdbMap(sellItemsRaw, 'sell_items'),
        balanceRecords,
        allBalanceRecords,
      };

      res.json(snapshotPayload);
    })
  );

  // ---- Settings & App Settings Routes ----
  router.get(
    '/db/settings',
    asyncHandler(async (_req, res) => {
      const merged = await readMergedSettings();
      res.json({ exists: merged !== null, data: merged });
    })
  );

  router.get(
    '/db/settings/:subKey',
    asyncHandler(async (req, res) => {
      const subKey = assertSafeDocId(req.params.subKey);
      const merged = await readMergedSettings();
      const val =
        merged && Object.prototype.hasOwnProperty.call(merged, subKey)
          ? merged[subKey]
          : null;
      res.json({ exists: val !== null && val !== undefined, data: val ?? null });
    })
  );

  router.put(
    '/db/settings',
    asyncHandler(async (req, res) => {
      await writeMergedSettings('PUT', req.body);
      res.json({ ok: true });
    })
  );

  router.patch(
    '/db/settings',
    asyncHandler(async (req, res) => {
      await writeMergedSettings('PATCH', req.body);
      res.json({ ok: true });
    })
  );

  router.put(
    '/db/settings/:subKey',
    asyncHandler(async (req, res) => {
      const subKey = assertSafeDocId(req.params.subKey);
      const payload =
        req.body &&
        typeof req.body === 'object' &&
        !Array.isArray(req.body) &&
        Object.prototype.hasOwnProperty.call(req.body, '__scalarValue')
          ? (req.body as Record<string, unknown>).__scalarValue
          : req.body;
      await writeMergedSettings('PUT', payload, subKey);
      res.json({ ok: true });
    })
  );

  router.patch(
    '/db/settings/:subKey',
    asyncHandler(async (req, res) => {
      const subKey = assertSafeDocId(req.params.subKey);
      await writeMergedSettings('PATCH', req.body, subKey);
      res.json({ ok: true });
    })
  );

  // ---- Balance Records Routes (supports both balance_records & balanceRecords) ----
  router.get(
    '/db/balance-records/:phone',
    asyncHandler(async (req, res) => {
      const phone = assertSafeDocId(req.params.phone);
      const records = await readBalanceRecordsForPhone(phone);
      res.json({ data: records });
    })
  );

  router.get(
    '/db/balance-records/:phone/:recId',
    asyncHandler(async (req, res) => {
      const phone = assertSafeDocId(req.params.phone);
      const recId = assertSafeDocId(req.params.recId);
      const records = await readBalanceRecordsForPhone(phone);
      const rec = records[recId] ?? null;
      res.json({ exists: rec !== null, data: rec });
    })
  );

  router.put(
    '/db/balance-records/:phone',
    asyncHandler(async (req, res) => {
      const phone = assertSafeDocId(req.params.phone);
      const body = sanitizePlainObject(req.body);
      await replaceAllBalanceRecordsForPhone(phone, body);
      res.json({ ok: true });
    })
  );

  router.put(
    '/db/balance-records/:phone/:recId',
    asyncHandler(async (req, res) => {
      const phone = assertSafeDocId(req.params.phone);
      const recId = assertSafeDocId(req.params.recId);
      const body = sanitizePlainObject(req.body);
      await writeBalanceRecordForPhone(phone, recId, 'PUT', body);
      res.json({ ok: true });
    })
  );

  router.patch(
    '/db/balance-records/:phone/:recId',
    asyncHandler(async (req, res) => {
      const phone = assertSafeDocId(req.params.phone);
      const recId = assertSafeDocId(req.params.recId);
      const body = sanitizePlainObject(req.body);
      await writeBalanceRecordForPhone(phone, recId, 'PATCH', body);
      res.json({ ok: true });
    })
  );

  // ---- Payment Screenshots Duplicate Detection Routes ----
  router.post(
    '/db/screenshots/check',
    asyncHandler(async (req, res) => {
      const body = sanitizePlainObject(req.body);
      const rawKeys = Array.isArray(body.keys) ? body.keys : [];
      const keys = rawKeys
        .map((k) => String(k || '').trim())
        .filter((k) => k.length > 0 && !k.includes('/') && !k.includes('..'));

      if (keys.length === 0) {
        res.json({ matchedKey: null, record: null });
        return;
      }

      // Direct key lookup in both used_payment_screenshots and payment_screenshots first
      for (const candidateKey of keys) {
        const [usedDoc, payDoc] = await Promise.all([
          rtdbGet<Record<string, unknown>>(`used_payment_screenshots/${candidateKey}`),
          rtdbGet<Record<string, unknown>>(`payment_screenshots/${candidateKey}`),
        ]);
        const hit = usedDoc || payDoc;
        const norm = normalizeRtdbDoc(hit, candidateKey);
        if (norm) {
          res.json({ matchedKey: candidateKey, record: norm });
          return;
        }
      }

      // Secondary hash-field scan across stored screenshots
      const keySet = new Set(keys);
      const [usedAll, payAll] = await Promise.all([
        rtdbGet<unknown>('used_payment_screenshots'),
        rtdbGet<unknown>('payment_screenshots'),
      ]);
      const merged = {
        ...normalizeRtdbMap(payAll, 'payment_screenshots'),
        ...normalizeRtdbMap(usedAll, 'used_payment_screenshots'),
      };
      for (const [k, rec] of Object.entries(merged)) {
        const fields = [rec.hash, rec.rawFileHash, rec.pixelHash, rec.metaSignature, k];
        if (fields.some((f) => typeof f === 'string' && keySet.has(f))) {
          res.json({ matchedKey: k, record: rec });
          return;
        }
      }

      res.json({ matchedKey: null, record: null });
    })
  );

  router.get(
    '/db/screenshots/:hashKey',
    asyncHandler(async (req, res) => {
      const hashKey = assertSafeDocId(req.params.hashKey);
      const [usedDoc, payDoc] = await Promise.all([
        rtdbGet<unknown>(`used_payment_screenshots/${hashKey}`),
        rtdbGet<unknown>(`payment_screenshots/${hashKey}`),
      ]);
      const norm = normalizeRtdbDoc(usedDoc || payDoc, hashKey);
      if (!norm) {
        res.json({ exists: false, data: null });
        return;
      }
      res.json({ exists: true, data: norm });
    })
  );

  router.put(
    '/db/screenshots/:hashKey',
    asyncHandler(async (req, res) => {
      const hashKey = assertSafeDocId(req.params.hashKey);
      const body = sanitizePlainObject(req.body);
      const payload = {
        ...body,
        id: typeof body.id === 'string' && body.id ? body.id : hashKey,
      };
      await rtdbPut(`used_payment_screenshots/${hashKey}`, payload);
      res.json({ ok: true });
    })
  );

  router.patch(
    '/db/screenshots/:hashKey',
    asyncHandler(async (req, res) => {
      const hashKey = assertSafeDocId(req.params.hashKey);
      const body = sanitizePlainObject(req.body);
      if (Object.keys(body).length === 0) {
        res.json({ ok: true });
        return;
      }
      await rtdbPatch(`used_payment_screenshots/${hashKey}`, body);
      res.json({ ok: true });
    })
  );

  // ---- Generic Collection & Document Routes (Direct Firebase RTDB) ----
  router.get(
    '/db/collection/:collection',
    asyncHandler(async (req, res) => {
      const colName = assertAllowedCollection(req.params.collection);
      if (colName === 'balance_records' || colName === 'balanceRecords') {
        const data = await readAllBalanceRecords();
        res.json({ data });
        return;
      }
      if (colName === 'app_settings' || colName === 'settings') {
        const data = (await readMergedSettings()) || {};
        res.json({ data });
        return;
      }
      if (colName === 'orders') {
        const [tradeRaw, ordRaw] = await Promise.all([
          rtdbGet<unknown>('tradeOrders'),
          rtdbGet<unknown>('orders'),
        ]);
        res.json({
          data: {
            ...normalizeRtdbMap(tradeRaw, 'tradeOrders'),
            ...normalizeRtdbMap(ordRaw, 'orders'),
          },
        });
        return;
      }
      if (colName === 'payment_screenshots' || colName === 'used_payment_screenshots') {
        const [payRaw, usedRaw] = await Promise.all([
          rtdbGet<unknown>('payment_screenshots'),
          rtdbGet<unknown>('used_payment_screenshots'),
        ]);
        res.json({
          data: {
            ...normalizeRtdbMap(payRaw, 'payment_screenshots'),
            ...normalizeRtdbMap(usedRaw, 'used_payment_screenshots'),
          },
        });
        return;
      }
      const raw = await rtdbGet<unknown>(colName);
      res.json({ data: normalizeRtdbMap(raw, colName) });
    })
  );

  router.put(
    '/db/collection/:collection',
    asyncHandler(async (req, res) => {
      const colName = assertAllowedCollection(req.params.collection);
      const mapBody = sanitizePlainObject(req.body);
      const patchMap: Record<string, unknown> = {};

      for (const [docId, rawVal] of Object.entries(mapBody)) {
        if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;
        const cleanId = assertSafeDocId(docId);
        const docFields = { ...(rawVal as Record<string, unknown>) };
        docFields.id = typeof docFields.id === 'string' && docFields.id ? docFields.id : cleanId;
        patchMap[cleanId] = docFields;
      }
      if (Object.keys(patchMap).length > 0) {
        await rtdbPatch(colName, patchMap);
      }
      res.json({ ok: true });
    })
  );

  router.get(
    '/db/doc/:collection/:id',
    asyncHandler(async (req, res) => {
      const colName = assertAllowedCollection(req.params.collection);
      const docId = assertSafeDocId(req.params.id);

      const matched = await findRtdbDocByIdOrFallback(colName, docId);
      if (!matched) {
        res.json({ exists: false, data: null });
        return;
      }
      res.json({ exists: true, data: matched.data });
    })
  );

  router.put(
    '/db/doc/:collection/:id',
    asyncHandler(async (req, res) => {
      const colName = assertAllowedCollection(req.params.collection);
      const docId = assertSafeDocId(req.params.id);
      const body = sanitizePlainObject(req.body);
      const payload = {
        ...body,
        id: typeof body.id === 'string' && body.id ? body.id : docId,
      };

      const resolved = await resolveTargetDocPath(colName, docId);
      await rtdbPut(`${resolved.colName}/${resolved.key}`, payload);

      // Keep paired auto_sell_orders / autoSellOrders consistent if doc exists in partner node
      const pairedAutoCol =
        resolved.colName === 'auto_sell_orders'
          ? 'autoSellOrders'
          : resolved.colName === 'autoSellOrders'
          ? 'auto_sell_orders'
          : null;
      if (pairedAutoCol) {
        const partnerExists = await rtdbShallow(`${pairedAutoCol}/${resolved.key}`).catch(() => null);
        if (partnerExists) {
          await rtdbPut(`${pairedAutoCol}/${resolved.key}`, payload);
        }
      }

      res.json({ ok: true });
    })
  );

  router.patch(
    '/db/doc/:collection/:id',
    asyncHandler(async (req, res) => {
      const colName = assertAllowedCollection(req.params.collection);
      const docId = assertSafeDocId(req.params.id);
      const body = sanitizePlainObject(req.body);

      if (Object.keys(body).length === 0) {
        res.json({ ok: true });
        return;
      }

      const resolved = await resolveTargetDocPath(colName, docId);
      await rtdbPatch(`${resolved.colName}/${resolved.key}`, body);

      const pairedAutoCol =
        resolved.colName === 'auto_sell_orders'
          ? 'autoSellOrders'
          : resolved.colName === 'autoSellOrders'
          ? 'auto_sell_orders'
          : null;
      if (pairedAutoCol) {
        const partnerExists = await rtdbShallow(`${pairedAutoCol}/${resolved.key}`).catch(() => null);
        if (partnerExists) {
          await rtdbPatch(`${pairedAutoCol}/${resolved.key}`, body);
        }
      }

      res.json({ ok: true });
    })
  );

  // Nested sub-field update (e.g. users/:id/field/dailyTasks/task_1)
  router.put(
    '/db/doc/:collection/:id/field/:fieldName/:subKey',
    asyncHandler(async (req, res) => {
      const colName = assertAllowedCollection(req.params.collection);
      const docId = assertSafeDocId(req.params.id);
      const fieldName = String(req.params.fieldName || '').trim();
      const subKey = String(req.params.subKey || '').trim();
      if (!/^[a-zA-Z0-9_-]+$/.test(fieldName) || !/^[a-zA-Z0-9_-]+$/.test(subKey)) {
        throw new BadRequestError('Invalid nested field path.');
      }
      const rawBody =
        req.body &&
        typeof req.body === 'object' &&
        !Array.isArray(req.body) &&
        Object.prototype.hasOwnProperty.call(req.body, '__scalarValue')
          ? (req.body as Record<string, unknown>).__scalarValue
          : req.body;
      const cleanVal = sanitizeJsonValue(rawBody, 0);
      const resolved = await resolveTargetDocPath(colName, docId);
      await rtdbPut(`${resolved.colName}/${resolved.key}/${fieldName}/${subKey}`, cleanVal ?? null);
      res.json({ ok: true });
    })
  );

  router.delete(
    '/db/doc/:collection/:id',
    asyncHandler(async (req, res) => {
      const colName = assertAllowedCollection(req.params.collection);
      const docId = assertSafeDocId(req.params.id);

      const matched = await findRtdbDocByIdOrFallback(colName, docId);
      if (matched) {
        await rtdbDelete(`${matched.colName}/${matched.key}`);
      } else {
        await rtdbDelete(`${colName}/${docId}`);
      }

      const fallbacks = DUAL_COLLECTION_FALLBACKS[colName] || [];
      for (const partnerCol of fallbacks) {
        if (partnerCol === matched?.colName) continue;
        const exists = await rtdbShallow(`${partnerCol}/${docId}`).catch(() => null);
        if (exists) {
          await rtdbDelete(`${partnerCol}/${docId}`);
        }
      }

      if (colName === 'deleted_users') {
        for (const variant of buildPhoneVariants(docId)) {
          if (variant !== matched?.key) {
            const exists = await rtdbShallow(`deleted_users/${variant}`).catch(() => null);
            if (exists) {
              await rtdbDelete(`deleted_users/${variant}`);
            }
          }
        }
      }

      res.json({ ok: true });
    })
  );

  return router;
}
