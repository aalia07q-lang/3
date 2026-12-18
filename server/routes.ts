import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import type { Db, Document, Filter } from 'mongodb';
import {
  assertAllowedCollection,
  assertSafeDocId,
  BadRequestError,
  buildMongoPatchUpdate,
  buildPhoneVariants,
  docsToKeyedMap,
  docToRecord,
  EXISTING_MIGRATED_COLLECTIONS,
  getDb,
  getDbName,
  getEffectiveDbName,
  getMongoConfigStatus,
  idFilter,
  MongoConfigError,
  readAllBalanceRecords,
  readBalanceRecordsForPhone,
  readMergedSettings,
  redactMongoError,
  replaceAllBalanceRecordsForPhone,
  sanitizeJsonValue,
  sanitizePlainObject,
  writeBalanceRecordForPhone,
  writeMergedSettings,
} from './mongo.js';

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

function handleRouteError(err: unknown, res: Response): void {
  if (err instanceof MongoConfigError) {
    res.status(503).json({ error: err.message, code: 'MONGODB_NOT_CONFIGURED' });
    return;
  }
  if (err instanceof BadRequestError) {
    res.status(400).json({ error: err.message, code: 'BAD_REQUEST' });
    return;
  }
  const message =
    err instanceof Error && err.message
      ? err.message
      : 'Database operation failed.';
  const isConnError =
    /ECONNREFUSED|ETIMEDOUT|ENOTFOUND|ServerSelectionError|MongoNetworkError|authentication failed/i.test(
      message
    );
  res.status(isConnError ? 503 : 500).json({
    error: isConnError
      ? `MongoDB Atlas connection failed (${getDbName()}): ${message}`
      : message,
    code: isConnError ? 'MONGODB_UNAVAILABLE' : 'INTERNAL_ERROR',
  });
}

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    void fn(req, res, next).catch((err) => handleRouteError(err, res));
  };
}

const DUAL_COLLECTION_FALLBACKS: Record<string, string> = {
  auto_sell_orders: 'autoSellOrders',
  autoSellOrders: 'auto_sell_orders',
  balance_records: 'balanceRecords',
  balanceRecords: 'balance_records',
  app_settings: 'settings',
  settings: 'app_settings',
};

async function findDocByIdOrFallback(
  db: Db,
  collectionName: string,
  docId: string
): Promise<{ colName: string; doc: Document } | null> {
  const candidates = [collectionName];
  const paired = DUAL_COLLECTION_FALLBACKS[collectionName];
  if (paired) candidates.push(paired);

  for (const colName of candidates) {
    const col = db.collection(colName);
    const byObjectOrStringId = await col.findOne(idFilter(docId));
    if (byObjectOrStringId) return { colName, doc: byObjectOrStringId };

    const byFieldId = await col.findOne({ id: docId });
    if (byFieldId) return { colName, doc: byFieldId };

    if (colName === 'users' || colName === 'deleted_users') {
      const variants = buildPhoneVariants(docId);
      const byPhoneOrUid = await col.findOne({
        $or: [
          { _id: { $in: variants } },
          { id: { $in: variants } },
          { phone: { $in: variants } },
          { userPhone: { $in: variants } },
          { uid: docId },
          { userId: docId },
        ],
      } as unknown as Filter<Document>);
      if (byPhoneOrUid) return { colName, doc: byPhoneOrUid };
    }
  }

  return null;
}

async function resolveTargetFilter(
  db: Db,
  collectionName: string,
  docId: string
): Promise<{ colName: string; filter: Filter<Document> }> {
  const matched = await findDocByIdOrFallback(db, collectionName, docId);
  if (matched) {
    return {
      colName: matched.colName,
      filter: { _id: matched.doc._id } as Filter<Document>,
    };
  }

  return {
    colName: collectionName,
    filter: { _id: docId } as unknown as Filter<Document>,
  };
}

export function createApiRouter(): Router {
  const router = Router();

  // ---- Non-secret Server & Env Configuration Status ----
  router.get('/config/status', (_req, res) => {
    const status = getMongoConfigStatus();
    res.json(status);
  });

  // ---- Health & MongoDB Atlas Verification (all 11 collections) ----
  router.get(
    '/health',
    asyncHandler(async (_req, res) => {
      const config = getMongoConfigStatus();
      const db = await getDb();
      await db.command({ ping: 1 });
      const dbName = await getEffectiveDbName();
      const countsEntries = await Promise.all(
        EXISTING_MIGRATED_COLLECTIONS.map(async (colName) => {
          const count = await db.collection(colName).estimatedDocumentCount();
          return [colName, count] as const;
        })
      );
      const collections: Record<string, number> = {};
      for (const [k, v] of countsEntries) {
        collections[k] = v;
      }
      res.json({
        ok: true,
        uriPresent: config.uriPresent,
        configured: config.configured,
        previewFallback: config.previewFallback,
        mode: config.mode,
        dbName,
        database: dbName,
        collections,
      });
    })
  );

  // ---- Debug Collection Counts (non-secret Atlas connectivity & collection diagnostics) ----
  router.get('/debug/counts', async (_req, res) => {
    const config = getMongoConfigStatus();
    if (config.mode === 'unconfigured') {
      res.json({
        ok: false,
        uriPresent: config.uriPresent,
        configured: false,
        previewFallback: false,
        mode: config.mode,
        dbName: config.database,
        database: config.database,
        collections: [],
        counts: {},
        recordCounts: {},
        error:
          config.issue ||
          `MONGODB_URI is not set on the server for database "${config.database}".`,
      });
      return;
    }

    try {
      const db = await getDb();
      await db.command({ ping: 1 });
      const dbName = await getEffectiveDbName();

      let collections: string[] = [...EXISTING_MIGRATED_COLLECTIONS];
      if (config.mode === 'mongodb-atlas' && typeof db.listCollections === 'function') {
        const listed = await db.listCollections().toArray();
        collections = listed
          .map((c) => String(c.name || '').trim())
          .filter(Boolean)
          .sort();
      }

      const targetCollections = Array.from(
        new Set<string>([...EXISTING_MIGRATED_COLLECTIONS, ...collections])
      );

      const entries = await Promise.all(
        targetCollections.map(async (colName) => {
          const col = db.collection(colName);
          const [rawCount, docs] = await Promise.all([
            col.countDocuments({}),
            col.find({}).toArray(),
          ]);
          const unpackedCount =
            colName === 'app_settings' || colName === 'settings'
              ? docs.length
              : Object.keys(docsToKeyedMap(docs, colName)).length;
          return { colName, rawCount, unpackedCount };
        })
      );

      const counts: Record<string, number> = {};
      const recordCounts: Record<string, number> = {};
      for (const item of entries) {
        counts[item.colName] = item.rawCount;
        recordCounts[item.colName] = item.unpackedCount;
      }

      res.json({
        ok: true,
        uriPresent: config.uriPresent,
        configured: config.configured,
        previewFallback: config.previewFallback,
        mode: config.mode,
        dbName,
        database: dbName,
        collections,
        counts,
        recordCounts,
        error: null,
      });
    } catch (err) {
      res.json({
        ok: false,
        uriPresent: config.uriPresent,
        configured: config.configured,
        previewFallback: config.previewFallback,
        mode: config.mode,
        dbName: getDbName(),
        database: getDbName(),
        collections: [],
        counts: {},
        recordCounts: {},
        error: redactMongoError(err),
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
      if (!identifier || !password) {
        res.status(401).json({ authorized: false, error: 'Missing credentials.' });
        return;
      }

      if (!isValidAdminCreds(identifier, password)) {
        res.status(401).json({ authorized: false, error: 'Invalid admin credentials.' });
        return;
      }

      const token = signAdminSessionToken(identifier);
      res.json({ authorized: true, actorLabel: identifier, token });
    })
  );

  // ---- Full Snapshot Read (Direct MongoDB Atlas Cluster0 "UnlimitedPay") ----
  router.get(
    '/db/snapshot',
    asyncHandler(async (req, res) => {
      const includeDeletedUsers = req.query.includeDeletedUsers === 'true';
      const phone = typeof req.query.phone === 'string' ? req.query.phone.trim() : '';

      const db = await getDb();

      const [
        settings,
        userDocs,
        orderDocs,
        autoSellDocs,
        autoSellCamelDocs,
        depositDocs,
        deletedUserDocs,
        buyCatalogDocs,
        tutorialDocs,
        transactionDocs,
        editLogDocs,
        sellItemDocs,
        screenshotDocs,
        balanceRecords,
        allBalanceRecords,
      ] = await Promise.all([
        readMergedSettings(db),
        db.collection('users').find({}).toArray(),
        db.collection('orders').find({}).toArray(),
        db.collection('auto_sell_orders').find({}).toArray(),
        db.collection('autoSellOrders').find({}).toArray(),
        db.collection('deposits').find({}).toArray(),
        includeDeletedUsers
          ? db.collection('deleted_users').find({}).toArray()
          : Promise.resolve([] as Document[]),
        db.collection('buy_orders_catalog').find({}).toArray(),
        db.collection('tutorials').find({}).toArray(),
        db.collection('transactions').find({}).toArray(),
        db.collection('user_edit_logs').find({}).toArray(),
        db.collection('sell_items').find({}).toArray(),
        db.collection('payment_screenshots').find({}).toArray(),
        phone
          ? readBalanceRecordsForPhone(db, phone)
          : Promise.resolve(null as Record<string, Record<string, unknown>> | null),
        !phone
          ? readAllBalanceRecords(db)
          : Promise.resolve(null as Record<string, Record<string, unknown>> | null),
      ]);

      res.json({
        settings,
        users: docsToKeyedMap(userDocs, 'users'),
        orders: docsToKeyedMap(orderDocs, 'orders'),
        auto_sell_orders: docsToKeyedMap(autoSellDocs, 'auto_sell_orders'),
        autoSellOrders: docsToKeyedMap(autoSellCamelDocs, 'autoSellOrders'),
        deposits: docsToKeyedMap(depositDocs, 'deposits'),
        deleted_users: docsToKeyedMap(deletedUserDocs, 'deleted_users'),
        buy_orders_catalog: docsToKeyedMap(buyCatalogDocs, 'buy_orders_catalog'),
        tutorials: docsToKeyedMap(tutorialDocs, 'tutorials'),
        transactions: docsToKeyedMap(transactionDocs, 'transactions'),
        user_edit_logs: docsToKeyedMap(editLogDocs, 'user_edit_logs'),
        sell_items: docsToKeyedMap(sellItemDocs, 'sell_items'),
        payment_screenshots: docsToKeyedMap(screenshotDocs, 'payment_screenshots'),
        balanceRecords,
        allBalanceRecords,
      });
    })
  );

  // ---- Settings & App Settings Routes ----
  router.get(
    '/db/settings',
    asyncHandler(async (_req, res) => {
      const db = await getDb();
      const merged = await readMergedSettings(db);
      res.json({ exists: merged !== null, data: merged });
    })
  );

  router.get(
    '/db/settings/:subKey',
    asyncHandler(async (req, res) => {
      const subKey = assertSafeDocId(req.params.subKey);
      const db = await getDb();
      const merged = await readMergedSettings(db);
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
      const db = await getDb();
      await writeMergedSettings(db, 'PUT', req.body);
      res.json({ ok: true });
    })
  );

  router.patch(
    '/db/settings',
    asyncHandler(async (req, res) => {
      const db = await getDb();
      await writeMergedSettings(db, 'PATCH', req.body);
      res.json({ ok: true });
    })
  );

  router.put(
    '/db/settings/:subKey',
    asyncHandler(async (req, res) => {
      const subKey = assertSafeDocId(req.params.subKey);
      const db = await getDb();
      const payload =
        req.body &&
        typeof req.body === 'object' &&
        !Array.isArray(req.body) &&
        Object.prototype.hasOwnProperty.call(req.body, '__scalarValue')
          ? (req.body as Record<string, unknown>).__scalarValue
          : req.body;
      await writeMergedSettings(db, 'PUT', payload, subKey);
      res.json({ ok: true });
    })
  );

  router.patch(
    '/db/settings/:subKey',
    asyncHandler(async (req, res) => {
      const subKey = assertSafeDocId(req.params.subKey);
      const db = await getDb();
      await writeMergedSettings(db, 'PATCH', req.body, subKey);
      res.json({ ok: true });
    })
  );

  // ---- Balance Records Routes (supports both balance_records & balanceRecords) ----
  router.get(
    '/db/balance-records/:phone',
    asyncHandler(async (req, res) => {
      const phone = assertSafeDocId(req.params.phone);
      const db = await getDb();
      const records = await readBalanceRecordsForPhone(db, phone);
      res.json({ data: records });
    })
  );

  router.get(
    '/db/balance-records/:phone/:recId',
    asyncHandler(async (req, res) => {
      const phone = assertSafeDocId(req.params.phone);
      const recId = assertSafeDocId(req.params.recId);
      const db = await getDb();
      const records = await readBalanceRecordsForPhone(db, phone);
      const rec = records[recId] ?? null;
      res.json({ exists: rec !== null, data: rec });
    })
  );

  router.put(
    '/db/balance-records/:phone',
    asyncHandler(async (req, res) => {
      const phone = assertSafeDocId(req.params.phone);
      const db = await getDb();
      const body = sanitizePlainObject(req.body);
      await replaceAllBalanceRecordsForPhone(db, phone, body);
      res.json({ ok: true });
    })
  );

  router.put(
    '/db/balance-records/:phone/:recId',
    asyncHandler(async (req, res) => {
      const phone = assertSafeDocId(req.params.phone);
      const recId = assertSafeDocId(req.params.recId);
      const db = await getDb();
      const body = sanitizePlainObject(req.body);
      await writeBalanceRecordForPhone(db, phone, recId, 'PUT', body);
      res.json({ ok: true });
    })
  );

  router.patch(
    '/db/balance-records/:phone/:recId',
    asyncHandler(async (req, res) => {
      const phone = assertSafeDocId(req.params.phone);
      const recId = assertSafeDocId(req.params.recId);
      const db = await getDb();
      const body = sanitizePlainObject(req.body);
      await writeBalanceRecordForPhone(db, phone, recId, 'PATCH', body);
      res.json({ ok: true });
    })
  );

  // ---- Payment Screenshots Duplicate Detection Routes (collection: payment_screenshots) ----
  router.post(
    '/db/screenshots/check',
    asyncHandler(async (req, res) => {
      const body = sanitizePlainObject(req.body);
      const rawKeys = Array.isArray(body.keys) ? body.keys : [];
      const keys = rawKeys
        .map((k) => String(k || '').trim())
        .filter((k) => k.length > 0 && !k.startsWith('$') && !k.includes('\0'));

      if (keys.length === 0) {
        res.json({ matchedKey: null, record: null });
        return;
      }

      const db = await getDb();
      const col = db.collection('payment_screenshots');
      const docs = await col
        .find({
          $or: [
            { _id: { $in: keys } },
            { hash: { $in: keys } },
            { rawFileHash: { $in: keys } },
            { pixelHash: { $in: keys } },
            { metaSignature: { $in: keys } },
          ],
        } as unknown as Filter<Document>)
        .limit(5)
        .toArray();

      if (docs.length === 0) {
        res.json({ matchedKey: null, record: null });
        return;
      }

      const matched = docToRecord(docs[0]);
      res.json({
        matchedKey: String(matched._id || matched.hash || keys[0]),
        record: matched,
      });
    })
  );

  router.get(
    '/db/screenshots/:hashKey',
    asyncHandler(async (req, res) => {
      const hashKey = assertSafeDocId(req.params.hashKey);
      const db = await getDb();
      const doc = await db.collection('payment_screenshots').findOne(idFilter(hashKey));
      if (!doc) {
        res.json({ exists: false, data: null });
        return;
      }
      res.json({ exists: true, data: docToRecord(doc) });
    })
  );

  router.put(
    '/db/screenshots/:hashKey',
    asyncHandler(async (req, res) => {
      const hashKey = assertSafeDocId(req.params.hashKey);
      const body = sanitizePlainObject(req.body);
      delete body._id;
      const db = await getDb();
      const { filter } = await resolveTargetFilter(db, 'payment_screenshots', hashKey);
      await db.collection('payment_screenshots').updateOne(
        filter,
        { $set: { ...body, id: typeof body.id === 'string' && body.id ? body.id : hashKey } },
        { upsert: true }
      );
      res.json({ ok: true });
    })
  );

  router.patch(
    '/db/screenshots/:hashKey',
    asyncHandler(async (req, res) => {
      const hashKey = assertSafeDocId(req.params.hashKey);
      const body = sanitizePlainObject(req.body);
      const updateDoc = buildMongoPatchUpdate(body);
      if (!updateDoc.$set && !updateDoc.$unset) {
        res.json({ ok: true });
        return;
      }
      const db = await getDb();
      const { filter } = await resolveTargetFilter(db, 'payment_screenshots', hashKey);
      await db.collection('payment_screenshots').updateOne(filter, updateDoc, { upsert: true });
      res.json({ ok: true });
    })
  );

  // ---- Generic Collection & Document Routes by _id ----
  router.get(
    '/db/collection/:collection',
    asyncHandler(async (req, res) => {
      const colName = assertAllowedCollection(req.params.collection);
      const db = await getDb();
      if (colName === 'balance_records' || colName === 'balanceRecords') {
        const data = await readAllBalanceRecords(db);
        res.json({ data });
        return;
      }
      if (colName === 'app_settings' || colName === 'settings') {
        const data = (await readMergedSettings(db)) || {};
        res.json({ data });
        return;
      }
      const docs = await db.collection(colName).find({}).toArray();
      res.json({ data: docsToKeyedMap(docs, colName) });
    })
  );

  router.put(
    '/db/collection/:collection',
    asyncHandler(async (req, res) => {
      const colName = assertAllowedCollection(req.params.collection);
      const mapBody = sanitizePlainObject(req.body);
      const db = await getDb();
      const col = db.collection(colName);

      for (const [docId, rawVal] of Object.entries(mapBody)) {
        if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;
        const cleanId = assertSafeDocId(docId);
        const docFields = { ...(rawVal as Record<string, unknown>) };
        delete docFields._id;
        docFields.id = typeof docFields.id === 'string' && docFields.id ? docFields.id : cleanId;
        const { filter } = await resolveTargetFilter(db, colName, cleanId);
        await col.updateOne(filter, { $set: docFields }, { upsert: true });
      }
      res.json({ ok: true });
    })
  );

  router.get(
    '/db/doc/:collection/:id',
    asyncHandler(async (req, res) => {
      const colName = assertAllowedCollection(req.params.collection);
      const docId = assertSafeDocId(req.params.id);
      const db = await getDb();

      const matched = await findDocByIdOrFallback(db, colName, docId);
      if (!matched) {
        res.json({ exists: false, data: null });
        return;
      }
      res.json({ exists: true, data: docToRecord(matched.doc) });
    })
  );

  router.put(
    '/db/doc/:collection/:id',
    asyncHandler(async (req, res) => {
      const colName = assertAllowedCollection(req.params.collection);
      const docId = assertSafeDocId(req.params.id);
      const body = sanitizePlainObject(req.body);
      delete body._id;
      const payload = {
        ...body,
        id: typeof body.id === 'string' && body.id ? body.id : docId,
      };

      const db = await getDb();
      const { colName: resolvedCol, filter } = await resolveTargetFilter(db, colName, docId);
      await db.collection(resolvedCol).updateOne(filter, { $set: payload }, { upsert: true });

      // If dual collection auto_sell_orders / autoSellOrders existed in both, keep consistent
      const pairedAutoSellCol =
        resolvedCol === 'auto_sell_orders'
          ? 'autoSellOrders'
          : resolvedCol === 'autoSellOrders'
          ? 'auto_sell_orders'
          : null;
      if (pairedAutoSellCol) {
        const pairedExisting = await db
          .collection(pairedAutoSellCol)
          .findOne(idFilter(docId), { projection: { _id: 1 } });
        if (pairedExisting) {
          await db
            .collection(pairedAutoSellCol)
            .updateOne({ _id: pairedExisting._id } as Filter<Document>, { $set: payload });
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
      const updateDoc = buildMongoPatchUpdate(body);

      if (!updateDoc.$set && !updateDoc.$unset) {
        res.json({ ok: true });
        return;
      }

      const db = await getDb();
      const { colName: resolvedCol, filter } = await resolveTargetFilter(db, colName, docId);
      await db.collection(resolvedCol).updateOne(filter, updateDoc, { upsert: true });

      const pairedAutoSellCol =
        resolvedCol === 'auto_sell_orders'
          ? 'autoSellOrders'
          : resolvedCol === 'autoSellOrders'
          ? 'auto_sell_orders'
          : null;
      if (pairedAutoSellCol) {
        const pairedExisting = await db
          .collection(pairedAutoSellCol)
          .findOne(idFilter(docId), { projection: { _id: 1 } });
        if (pairedExisting) {
          await db
            .collection(pairedAutoSellCol)
            .updateOne({ _id: pairedExisting._id } as Filter<Document>, updateDoc);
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
      const cleanVal = sanitizeJsonValue(req.body, 0);
      const db = await getDb();
      const { colName: resolvedCol, filter } = await resolveTargetFilter(db, colName, docId);
      await db
        .collection(resolvedCol)
        .updateOne(filter, { $set: { [`${fieldName}.${subKey}`]: cleanVal } }, { upsert: true });
      res.json({ ok: true });
    })
  );

  router.delete(
    '/db/doc/:collection/:id',
    asyncHandler(async (req, res) => {
      const colName = assertAllowedCollection(req.params.collection);
      const docId = assertSafeDocId(req.params.id);
      const db = await getDb();

      const matched = await findDocByIdOrFallback(db, colName, docId);
      if (matched) {
        await db.collection(matched.colName).deleteOne({ _id: matched.doc._id } as Filter<Document>);
      } else {
        await db.collection(colName).deleteOne(idFilter(docId));
      }
      const pairedCol = DUAL_COLLECTION_FALLBACKS[colName];
      if (pairedCol) {
        await db.collection(pairedCol).deleteOne(idFilter(docId));
      }
      if (colName === 'deleted_users') {
        await db.collection('deleted_users').deleteMany({ phone: docId });
      }
      res.json({ ok: true });
    })
  );

  return router;
}
