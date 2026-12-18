import { MongoClient, ObjectId, type Db, type Document, type Filter } from 'mongodb';

export function cleanEnvValue(raw: string | undefined): string {
  const trimmed = String(raw || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function getMongoUri(): string {
  return cleanEnvValue(process.env.MONGODB_URI);
}

export function getDbName(): string {
  return (
    cleanEnvValue(process.env.DB_NAME) ||
    cleanEnvValue(process.env.MONGODB_DB) ||
    cleanEnvValue(process.env.MONGODB_DB_NAME) ||
    'UnlimitedPay'
  );
}

export function redactMongoError(err: unknown): string {
  const raw = err instanceof Error && err.message ? err.message : String(err || 'Database error');
  return raw.replace(/mongodb(?:\+srv)?:\/\/[^\s"']+/gi, 'mongodb+srv://[redacted]');
}

export const DB_NAME = getDbName();
export const MONGODB_DB = DB_NAME;
export const MONGODB_DB_NAME = DB_NAME;

export const EXISTING_MIGRATED_COLLECTIONS = [
  'users',
  'orders',
  'deposits',
  'balance_records',
  'auto_sell_orders',
  'deleted_users',
  'autoSellOrders',
  'balanceRecords',
  'settings',
  'app_settings',
  'payment_screenshots',
] as const;

export const ALLOWED_COLLECTIONS = new Set<string>([
  ...EXISTING_MIGRATED_COLLECTIONS,
  'buy_orders_catalog',
  'tutorials',
  'transactions',
  'user_edit_logs',
  'sell_items',
  'user_daily_tasks',
]);

export interface MongoConfigStatus {
  configured: boolean;
  uriPresent: boolean;
  previewFallback: boolean;
  mode: 'mongodb-atlas' | 'preview-sandbox' | 'unconfigured';
  validFormat: boolean;
  database: string;
  collections: readonly string[];
  missingEnv: string[];
  issue: string | null;
}

function isPreviewSandboxEnv(): boolean {
  // Never enable preview fallback in Vercel deployments
  if (process.env.VERCEL || process.env.VERCEL_ENV) {
    return false;
  }
  return getMongoUri().length === 0;
}

export function getMongoConfigStatus(): MongoConfigStatus {
  const uri = getMongoUri();
  const dbName = getDbName();
  const hasUri = uri.length > 0;
  const validFormat =
    hasUri && (uri.startsWith('mongodb://') || uri.startsWith('mongodb+srv://'));

  if (hasUri && validFormat) {
    return {
      configured: true,
      uriPresent: true,
      previewFallback: false,
      mode: 'mongodb-atlas',
      validFormat: true,
      database: dbName,
      collections: EXISTING_MIGRATED_COLLECTIONS,
      missingEnv: [],
      issue: null,
    };
  }

  if (isPreviewSandboxEnv()) {
    return {
      configured: true,
      uriPresent: false,
      previewFallback: true,
      mode: 'preview-sandbox',
      validFormat: false,
      database: dbName,
      collections: EXISTING_MIGRATED_COLLECTIONS,
      missingEnv: [],
      issue: null,
    };
  }

  const missingEnv: string[] = [];
  if (!hasUri) missingEnv.push('MONGODB_URI');

  const issue = !hasUri
    ? `MONGODB_URI is not set on the server. Add MONGODB_URI and DB_NAME="${dbName}" to server / Vercel Environment Variables.`
    : 'MONGODB_URI format is invalid on the server. It must start with mongodb:// or mongodb+srv://.';

  return {
    configured: false,
    uriPresent: hasUri,
    previewFallback: false,
    mode: 'unconfigured',
    validFormat,
    database: dbName,
    collections: EXISTING_MIGRATED_COLLECTIONS,
    missingEnv,
    issue,
  };
}

export class MongoConfigError extends Error {
  statusCode = 503;
  constructor(message: string) {
    super(message);
    this.name = 'MongoConfigError';
  }
}

export class BadRequestError extends Error {
  statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = 'BadRequestError';
  }
}

interface GlobalWithMongo {
  __unlimitedPayMongoClientPromise?: Promise<MongoClient> | null;
  __unlimitedPayResolvedDbName?: string | null;
  __unlimitedPayPreviewCollections?: Map<string, Map<string, Document>>;
}

const globalForMongo = globalThis as unknown as GlobalWithMongo;

export async function getMongoClient(): Promise<MongoClient> {
  const status = getMongoConfigStatus();
  if (status.mode !== 'mongodb-atlas') {
    throw new MongoConfigError(
      status.issue || `MONGODB_URI is not configured for database "${getDbName()}".`
    );
  }
  const uri = getMongoUri();

  if (!globalForMongo.__unlimitedPayMongoClientPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 20,
      minPoolSize: 1,
      serverSelectionTimeoutMS: 8000,
      connectTimeoutMS: 8000,
    });
    globalForMongo.__unlimitedPayMongoClientPromise = client.connect().catch((err) => {
      globalForMongo.__unlimitedPayMongoClientPromise = null;
      throw err;
    });
  }

  return globalForMongo.__unlimitedPayMongoClientPromise;
}

function getPreviewStoreMap(): Map<string, Map<string, Document>> {
  if (!globalForMongo.__unlimitedPayPreviewCollections) {
    const store = new Map<string, Map<string, Document>>();
    for (const col of ALLOWED_COLLECTIONS) {
      store.set(col, new Map<string, Document>());
    }
    globalForMongo.__unlimitedPayPreviewCollections = store;
  }
  return globalForMongo.__unlimitedPayPreviewCollections;
}

function previewFilterMatches(doc: Document, filter: Record<string, unknown>): boolean {
  if (!filter || Object.keys(filter).length === 0) return true;
  for (const [k, cond] of Object.entries(filter)) {
    if (k === '$or' && Array.isArray(cond)) {
      if (!cond.some((sub) => previewFilterMatches(doc, sub as Record<string, unknown>))) {
        return false;
      }
      continue;
    }
    const rawDocVal = doc[k];
    const docVal = k === '_id' ? stringifyMongoId(rawDocVal) : rawDocVal;
    if (cond && typeof cond === 'object' && !Array.isArray(cond) && !(cond instanceof ObjectId)) {
      const c = cond as Record<string, unknown>;
      if (Array.isArray(c.$in)) {
        const normalizedIn = c.$in.map((x) => (k === '_id' ? stringifyMongoId(x) : x));
        if (!normalizedIn.includes(docVal)) return false;
      }
    } else {
      const target = k === '_id' ? stringifyMongoId(cond) : cond;
      if (docVal !== target) return false;
    }
  }
  return true;
}

function setNestedFieldSafe(obj: Record<string, unknown>, dottedKey: string, val: unknown): void {
  const parts = dottedKey.split('.').filter(Boolean);
  if (parts.length === 0) return;
  let cur: Record<string, unknown> = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (FORBIDDEN_KEYS.has(part)) return;
    if (!cur[part] || typeof cur[part] !== 'object' || Array.isArray(cur[part])) {
      cur[part] = {};
    }
    cur = cur[part] as Record<string, unknown>;
  }
  const leaf = parts[parts.length - 1];
  if (!FORBIDDEN_KEYS.has(leaf)) {
    cur[leaf] = val;
  }
}

function deleteNestedFieldSafe(obj: Record<string, unknown>, dottedKey: string): void {
  const parts = dottedKey.split('.').filter(Boolean);
  if (parts.length === 0) return;
  let cur: Record<string, unknown> = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    if (FORBIDDEN_KEYS.has(part) || !cur[part] || typeof cur[part] !== 'object') return;
    cur = cur[part] as Record<string, unknown>;
  }
  const leaf = parts[parts.length - 1];
  if (!FORBIDDEN_KEYS.has(leaf)) {
    delete cur[leaf];
  }
}

function extractIdHintFromFilter(
  filter: Record<string, unknown>,
  updateDoc: Record<string, unknown>
): string {
  if (typeof filter._id === 'string' && filter._id) return filter._id;
  if (filter._id instanceof ObjectId) return filter._id.toHexString();
  if (Array.isArray(filter.$or)) {
    for (const item of filter.$or) {
      if (item && typeof item === 'object') {
        const candidate = (item as Record<string, unknown>)._id;
        if (typeof candidate === 'string' && candidate) return candidate;
      }
    }
  }
  const setFields = updateDoc.$set as Record<string, unknown> | undefined;
  if (setFields && typeof setFields.id === 'string' && setFields.id) return setFields.id;
  return new ObjectId().toHexString();
}

function createPreviewDb(): Db {
  const store = getPreviewStoreMap();
  const makeCursor = (docs: Document[]) => ({
    limit(n: number) {
      return makeCursor(docs.slice(0, n));
    },
    async toArray(): Promise<Document[]> {
      return docs.map((d) => structuredClone(d));
    },
  });

  return {
    async command(_cmd: Record<string, unknown>) {
      return { ok: 1 };
    },
    collection(name: string) {
      let colMap = store.get(name);
      if (!colMap) {
        colMap = new Map<string, Document>();
        store.set(name, colMap);
      }
      const ensureCol = colMap;
      return {
        async estimatedDocumentCount(): Promise<number> {
          return ensureCol.size;
        },
        async countDocuments(): Promise<number> {
          return ensureCol.size;
        },
        find(filter: Filter<Document> = {}) {
          const f = (filter || {}) as Record<string, unknown>;
          const matched: Document[] = [];
          for (const doc of ensureCol.values()) {
            if (previewFilterMatches(doc, f)) matched.push(doc);
          }
          return makeCursor(matched);
        },
        async findOne(
          filter: Filter<Document> = {},
          _options?: Record<string, unknown>
        ): Promise<Document | null> {
          const f = (filter || {}) as Record<string, unknown>;
          for (const doc of ensureCol.values()) {
            if (previewFilterMatches(doc, f)) return structuredClone(doc);
          }
          return null;
        },
        async updateOne(
          filter: Filter<Document>,
          update: Record<string, unknown>,
          options?: { upsert?: boolean }
        ) {
          const f = (filter || {}) as Record<string, unknown>;
          let targetKey: string | null = null;
          let targetDoc: Document | null = null;
          for (const [k, doc] of ensureCol.entries()) {
            if (previewFilterMatches(doc, f)) {
              targetKey = k;
              targetDoc = doc;
              break;
            }
          }
          if (!targetDoc) {
            if (!options?.upsert) return { acknowledged: true, matchedCount: 0, modifiedCount: 0 };
            const newId = extractIdHintFromFilter(f, update);
            targetKey = newId;
            targetDoc = { _id: newId } as Document;
          }
          const nextDoc = structuredClone(targetDoc) as Record<string, unknown>;
          if (update.$set && typeof update.$set === 'object') {
            for (const [k, v] of Object.entries(update.$set as Record<string, unknown>)) {
              setNestedFieldSafe(nextDoc, k, structuredClone(v));
            }
          }
          if (update.$unset && typeof update.$unset === 'object') {
            for (const k of Object.keys(update.$unset as Record<string, unknown>)) {
              deleteNestedFieldSafe(nextDoc, k);
            }
          }
          ensureCol.set(targetKey!, nextDoc as Document);
          return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
        },
        async deleteOne(filter: Filter<Document>) {
          const f = (filter || {}) as Record<string, unknown>;
          for (const [k, doc] of ensureCol.entries()) {
            if (previewFilterMatches(doc, f)) {
              ensureCol.delete(k);
              return { acknowledged: true, deletedCount: 1 };
            }
          }
          return { acknowledged: true, deletedCount: 0 };
        },
        async deleteMany(filter: Filter<Document>) {
          const f = (filter || {}) as Record<string, unknown>;
          let deletedCount = 0;
          for (const [k, doc] of Array.from(ensureCol.entries())) {
            if (previewFilterMatches(doc, f)) {
              ensureCol.delete(k);
              deletedCount += 1;
            }
          }
          return { acknowledged: true, deletedCount };
        },
      };
    },
  } as unknown as Db;
}

export async function getEffectiveDbName(): Promise<string> {
  const status = getMongoConfigStatus();
  const configured = getDbName();
  if (status.mode !== 'mongodb-atlas') return configured;
  if (globalForMongo.__unlimitedPayResolvedDbName) {
    return globalForMongo.__unlimitedPayResolvedDbName;
  }
  const client = await getMongoClient();
  const primaryCols = await client.db(configured).listCollections().toArray().catch(() => []);
  if (primaryCols.length > 0) {
    globalForMongo.__unlimitedPayResolvedDbName = configured;
    return configured;
  }
  try {
    const listed = await client.db().admin().listDatabases();
    const match = listed.databases.find(
      (d) =>
        typeof d.name === 'string' &&
        d.name.toLowerCase() === configured.toLowerCase() &&
        d.name !== configured
    );
    if (match?.name) {
      globalForMongo.__unlimitedPayResolvedDbName = match.name;
      return match.name;
    }
  } catch {
    // ignore if user role lacks listDatabases permission
  }
  return configured;
}

export async function getDb(): Promise<Db> {
  const status = getMongoConfigStatus();
  if (status.mode === 'preview-sandbox') {
    return createPreviewDb();
  }
  const client = await getMongoClient();
  const dbName = await getEffectiveDbName();
  return client.db(dbName);
}

export function assertAllowedCollection(name: string): string {
  const trimmed = String(name || '').trim();
  if (!ALLOWED_COLLECTIONS.has(trimmed)) {
    throw new BadRequestError(`Collection "${trimmed}" is not permitted.`);
  }
  return trimmed;
}

export function assertSafeDocId(rawId: string): string {
  const id = String(rawId || '').trim();
  if (!id || id.length > 512 || id.includes('\0') || id.startsWith('$')) {
    throw new BadRequestError('Invalid document _id.');
  }
  return id;
}

export function idFilter(rawId: string): Filter<Document> {
  const id = assertSafeDocId(rawId);
  if (/^[0-9a-fA-F]{24}$/.test(id)) {
    return {
      $or: [{ _id: id }, { _id: new ObjectId(id) }],
    } as unknown as Filter<Document>;
  }
  return { _id: id } as unknown as Filter<Document>;
}

export function stringifyMongoId(rawId: unknown): string {
  if (rawId instanceof ObjectId) return rawId.toHexString();
  return String(rawId ?? '');
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function sanitizeJsonValue(val: unknown, depth = 0): unknown {
  if (depth > 25) {
    throw new BadRequestError('Payload nesting limit exceeded.');
  }
  if (val === null || val === undefined) return val;
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return val;
  }
  if (Array.isArray(val)) {
    return val.map((item) => sanitizeJsonValue(item, depth + 1));
  }
  if (typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      if (k.startsWith('$')) {
        throw new BadRequestError(`Invalid field name "${k}".`);
      }
      if (v === undefined) continue;
      out[k] = sanitizeJsonValue(v, depth + 1);
    }
    return out;
  }
  throw new BadRequestError('Unsupported value type in payload.');
}

export function sanitizePlainObject(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new BadRequestError('Request body must be a JSON object.');
  }
  return sanitizeJsonValue(input, 0) as Record<string, unknown>;
}

export function docToRecord(doc: Document): Record<string, unknown> {
  const { _id, ...rest } = doc;
  const idStr = stringifyMongoId(_id);
  return {
    ...rest,
    _id: idStr,
    id: typeof rest.id === 'string' && rest.id.trim() ? rest.id : idStr,
  };
}

function looksLikeDomainRecord(doc: Record<string, unknown>, colName?: string): boolean {
  if (colName === 'users') {
    return (
      doc.phone !== undefined ||
      doc.userPhone !== undefined ||
      doc.uid !== undefined ||
      doc.userId !== undefined ||
      typeof doc.myInviteCode === 'string' ||
      typeof doc.password === 'string' ||
      typeof doc.fullName === 'string' ||
      typeof doc.username === 'string' ||
      doc.balance !== undefined ||
      doc.availableBalance !== undefined ||
      doc.wallets !== undefined ||
      doc.pkrWallet !== undefined ||
      doc.dailyTasks !== undefined
    );
  }
  if (colName === 'deposits') {
    return (
      doc.amountPkr !== undefined ||
      doc.amount !== undefined ||
      doc.userPhone !== undefined ||
      doc.phone !== undefined ||
      typeof doc.tid === 'string' ||
      typeof doc.txId === 'string' ||
      typeof doc.paymentTxId === 'string' ||
      typeof doc.mode === 'string' ||
      typeof doc.status === 'string'
    );
  }
  if (colName === 'orders' || colName === 'buy_orders_catalog') {
    return (
      doc.amount !== undefined ||
      doc.amountPkr !== undefined ||
      typeof doc.status === 'string' ||
      typeof doc.walletTag === 'string' ||
      typeof doc.orderNumber === 'string' ||
      typeof doc.claimedBy === 'string' ||
      typeof doc.sellerPhone === 'string'
    );
  }
  if (colName === 'auto_sell_orders' || colName === 'autoSellOrders') {
    return (
      doc.amountPkr !== undefined ||
      doc.amount !== undefined ||
      doc.sellerPhone !== undefined ||
      doc.userPhone !== undefined ||
      doc.phone !== undefined ||
      typeof doc.accountNumber === 'string' ||
      typeof doc.status === 'string'
    );
  }
  if (colName === 'deleted_users') {
    return (
      doc.phone !== undefined ||
      doc.uid !== undefined ||
      doc.deletedAt !== undefined ||
      doc.permanent !== undefined
    );
  }
  if (colName === 'payment_screenshots') {
    return (
      typeof doc.hash === 'string' ||
      typeof doc.rawFileHash === 'string' ||
      typeof doc.pixelHash === 'string' ||
      typeof doc.metaSignature === 'string' ||
      doc.userPhone !== undefined ||
      typeof doc.tid === 'string'
    );
  }
  return true;
}

const CONTAINER_META_KEYS = new Set([
  '_id',
  'id',
  'updatedAt',
  'createdAt',
  'type',
  'collection',
  'pkrWallet',
  'wallets',
  'dailyTasks',
  'presence',
]);

export function docsToKeyedMap(
  docs: Document[],
  colName?: string
): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const doc of docs) {
    const rec = docToRecord(doc);
    if (colName && !looksLikeDomainRecord(rec, colName)) {
      let unpacked = false;
      const candidateContainers = [
        rec[colName],
        rec.data,
        rec.items,
        rec.records,
        rec.entries,
        rec.value,
      ];
      for (const container of candidateContainers) {
        if (Array.isArray(container)) {
          container.forEach((item, idx) => {
            if (item && typeof item === 'object' && !Array.isArray(item)) {
              const obj = item as Record<string, unknown>;
              const k = stringifyMongoId(obj._id || obj.id || obj.phone || `${rec._id}_${idx}`);
              if (k) out[k] = { ...obj, _id: k, id: String(obj.id || k) };
              unpacked = true;
            }
          });
        } else if (container && typeof container === 'object') {
          for (const [subKey, subVal] of Object.entries(container as Record<string, unknown>)) {
            if (subVal && typeof subVal === 'object' && !Array.isArray(subVal)) {
              const obj = subVal as Record<string, unknown>;
              const k = String(obj.id || subKey);
              if (k) out[k] = { ...obj, _id: stringifyMongoId(obj._id || k), id: k };
              unpacked = true;
            }
          }
        }
      }
      if (!unpacked) {
        for (const [childKey, childVal] of Object.entries(doc)) {
          if (CONTAINER_META_KEYS.has(childKey)) continue;
          if (childVal && typeof childVal === 'object' && !Array.isArray(childVal)) {
            const obj = childVal as Record<string, unknown>;
            if (looksLikeDomainRecord(obj, colName)) {
              const k = String(obj.id || childKey);
              if (k) out[k] = { ...obj, _id: stringifyMongoId(obj._id || k), id: k };
              unpacked = true;
            }
          }
        }
      }
      if (unpacked) continue;
    }

    const key = String(rec._id || rec.id || rec.phone || '');
    if (key) {
      out[key] = rec;
    }
  }
  return out;
}

export function buildMongoPatchUpdate(rawPatch: Record<string, unknown>): {
  $set?: Record<string, unknown>;
  $unset?: Record<string, ''>;
} {
  const setObj: Record<string, unknown> = {};
  const unsetObj: Record<string, ''> = {};

  for (const [k, v] of Object.entries(rawPatch)) {
    if (k === '_id' || FORBIDDEN_KEYS.has(k)) continue;
    if (k.startsWith('$')) {
      throw new BadRequestError(`Invalid patch key "${k}".`);
    }
    if (v === null || v === undefined) {
      unsetObj[k] = '';
    } else {
      setObj[k] = sanitizeJsonValue(v, 1);
    }
  }

  const update: { $set?: Record<string, unknown>; $unset?: Record<string, ''> } = {};
  if (Object.keys(setObj).length > 0) update.$set = setObj;
  if (Object.keys(unsetObj).length > 0) update.$unset = unsetObj;
  return update;
}

const SETTINGS_WHOLE_DOC_IDS = new Set([
  'app_settings',
  'settings',
  'default',
  'main',
  'config',
  'global',
  'app',
  'unlimitedpay',
]);

const TOP_LEVEL_SETTINGS_SIGNATURES = new Set([
  'appName',
  'usdtRate',
  'usdtDepositAddress',
  'buyPaymentAccounts',
  'buy_payment_accounts',
  'maintenanceMode',
  'maintenance',
  'contentFolders',
  'customerServiceLink',
  'signupBonus',
  'minAutoSell',
  'referralL1Percent',
  'heroImage',
  'hero_image',
]);

function mergeSettingsDocsIntoObject(
  docs: Document[],
  target: Record<string, unknown>
): void {
  for (const doc of docs) {
    const key = stringifyMongoId(doc._id);
    const rest: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(doc)) {
      if (k !== '_id') rest[k] = v;
    }

    const innerObj =
      rest.data && typeof rest.data === 'object' && !Array.isArray(rest.data)
        ? (rest.data as Record<string, unknown>)
        : rest.value && typeof rest.value === 'object' && !Array.isArray(rest.value)
        ? (rest.value as Record<string, unknown>)
        : null;

    const hasTopLevelSettingsFields =
      Object.keys(rest).some((k) => TOP_LEVEL_SETTINGS_SIGNATURES.has(k)) ||
      (innerObj !== null && Object.keys(innerObj).some((k) => TOP_LEVEL_SETTINGS_SIGNATURES.has(k)));

    const dataKeys = Object.keys(rest).filter((k) => k !== 'id' && k !== 'updatedAt');
    if (
      dataKeys.length === 1 &&
      (dataKeys[0] === 'value' || dataKeys[0] === 'url') &&
      !SETTINGS_WHOLE_DOC_IDS.has(key) &&
      !innerObj
    ) {
      target[key] = rest[dataKeys[0]];
    } else if (
      SETTINGS_WHOLE_DOC_IDS.has(key) ||
      /^[0-9a-fA-F]{24}$/.test(key) ||
      hasTopLevelSettingsFields
    ) {
      if (innerObj) {
        Object.assign(target, innerObj);
      } else {
        Object.assign(target, rest);
      }
    } else {
      // Sub-document keyed by setting key (e.g. _id: "buy_payment_accounts", "contentFolders")
      if (typeof rest.id === 'string' && rest.id === key) {
        delete rest.id;
      }
      target[key] = rest;
    }
  }
}

export async function readMergedSettings(db: Db): Promise<Record<string, unknown> | null> {
  const [settingsDocs, appSettingsDocs] = await Promise.all([
    db.collection('settings').find({}).toArray(),
    db.collection('app_settings').find({}).toArray(),
  ]);

  if (settingsDocs.length === 0 && appSettingsDocs.length === 0) {
    return null;
  }

  const merged: Record<string, unknown> = {};
  mergeSettingsDocsIntoObject(settingsDocs, merged);
  mergeSettingsDocsIntoObject(appSettingsDocs, merged);
  return merged;
}

async function resolvePrimaryFilterForCollection(
  db: Db,
  collectionName: 'app_settings' | 'settings'
): Promise<Filter<Document> | null> {
  const docs = await db.collection(collectionName).find({}).toArray();
  const preferred = docs.find((d) => SETTINGS_WHOLE_DOC_IDS.has(stringifyMongoId(d._id)));
  if (preferred) return { _id: preferred._id } as Filter<Document>;
  const objectIdDoc = docs.find((d) => /^[0-9a-fA-F]{24}$/.test(stringifyMongoId(d._id)));
  if (objectIdDoc) return { _id: objectIdDoc._id } as Filter<Document>;
  return null;
}

export async function writeMergedSettings(
  db: Db,
  method: 'PUT' | 'PATCH',
  payload: unknown,
  subKey?: string
): Promise<void> {
  const appSettingsCol = db.collection('app_settings');
  const settingsCol = db.collection('settings');

  const existingAppPrimary = await resolvePrimaryFilterForCollection(db, 'app_settings');
  const appPrimaryFilter: Filter<Document> =
    existingAppPrimary || ({ _id: 'app_settings' } as unknown as Filter<Document>);
  const existingSettingsPrimary = await resolvePrimaryFilterForCollection(db, 'settings');

  if (subKey) {
    const cleanSubKey = assertSafeDocId(subKey);
    const cleanVal = sanitizeJsonValue(payload, 0);

    await appSettingsCol.updateOne(
      appPrimaryFilter,
      { $set: { [cleanSubKey]: cleanVal } },
      { upsert: true }
    );
    if (existingSettingsPrimary) {
      await settingsCol.updateOne(
        existingSettingsPrimary,
        { $set: { [cleanSubKey]: cleanVal } }
      );
    }

    const existingSubDoc = await appSettingsCol.findOne(idFilter(cleanSubKey));
    const existingAltSubDoc = await settingsCol.findOne(idFilter(cleanSubKey));
    if (existingSubDoc || cleanSubKey === 'hero_image' || cleanSubKey === 'buy_payment_accounts') {
      const subDocFields =
        cleanVal && typeof cleanVal === 'object' && !Array.isArray(cleanVal)
          ? (cleanVal as Record<string, unknown>)
          : { value: cleanVal };
      await appSettingsCol.updateOne(
        idFilter(cleanSubKey),
        { $set: subDocFields },
        { upsert: true }
      );
    }
    if (existingAltSubDoc) {
      const subDocFields =
        cleanVal && typeof cleanVal === 'object' && !Array.isArray(cleanVal)
          ? (cleanVal as Record<string, unknown>)
          : { value: cleanVal };
      await settingsCol.updateOne(idFilter(cleanSubKey), { $set: subDocFields });
    }
    return;
  }

  const cleanObj = sanitizePlainObject(payload);
  delete cleanObj._id;
  const updateDoc = buildMongoPatchUpdate(cleanObj);
  if (updateDoc.$set || updateDoc.$unset) {
    if (method === 'PUT') {
      await appSettingsCol.updateOne(appPrimaryFilter, updateDoc, { upsert: true });
    } else {
      await appSettingsCol.updateOne(appPrimaryFilter, updateDoc, { upsert: true });
    }
    if (existingSettingsPrimary) {
      await settingsCol.updateOne(existingSettingsPrimary, updateDoc);
    }
  }

  for (const syncKey of ['hero_image', 'buy_payment_accounts']) {
    if (cleanObj[syncKey] !== undefined) {
      const existing = await appSettingsCol.findOne(idFilter(syncKey));
      if (existing) {
        const v = cleanObj[syncKey];
        const fields =
          v && typeof v === 'object' && !Array.isArray(v)
            ? (v as Record<string, unknown>)
            : { value: v };
        await appSettingsCol.updateOne(idFilter(syncKey), { $set: fields });
      }
      const existingAlt = await settingsCol.findOne(idFilter(syncKey));
      if (existingAlt) {
        const v = cleanObj[syncKey];
        const fields =
          v && typeof v === 'object' && !Array.isArray(v)
            ? (v as Record<string, unknown>)
            : { value: v };
        await settingsCol.updateOne(idFilter(syncKey), { $set: fields });
      }
    }
  }
}

export function buildPhoneVariants(rawPhone: string): string[] {
  const trimmed = String(rawPhone || '').trim();
  const clean = trimmed.replace(/^user_/i, '');
  const digits = clean.replace(/\D/g, '');
  const variants = new Set<string>();
  if (trimmed) variants.add(trimmed);
  if (clean) {
    variants.add(clean);
    variants.add(`user_${clean}`);
  }
  if (digits) {
    variants.add(digits);
    variants.add(`user_${digits}`);
    if (digits.startsWith('03') && digits.length === 11) {
      variants.add(`92${digits.slice(1)}`);
      variants.add(`+92${digits.slice(1)}`);
    } else if (digits.startsWith('923') && digits.length === 12) {
      variants.add(`0${digits.slice(2)}`);
      variants.add(`user_0${digits.slice(2)}`);
      variants.add(`+${digits}`);
    }
  }
  return Array.from(variants);
}

const NON_RECORD_CONTAINER_KEYS = new Set(['_id', 'id', 'userPhone', 'phone', 'updatedAt']);

function extractRecordsFromBalanceDocs(
  docs: Document[],
  out: Record<string, Record<string, unknown>>
): void {
  for (const doc of docs) {
    const idStr = stringifyMongoId(doc._id);
    // Flat balance record document
    if (
      typeof doc.amount === 'number' ||
      typeof doc.type === 'string' ||
      typeof doc.title === 'string' ||
      typeof doc.createdAt === 'string'
    ) {
      const rec = docToRecord(doc);
      const recId = String(rec.id || rec._id || idStr);
      if (recId) out[recId] = rec;
      continue;
    }

    // Per-phone nested map document migrated from Firebase JSON
    const docPhoneHint =
      (typeof doc.userPhone === 'string' && doc.userPhone.trim()) ||
      (typeof doc.phone === 'string' && doc.phone.trim()) ||
      (/^(\+?\d{10,13}|user_\d{10,13})$/i.test(idStr) ? idStr.replace(/^user_/i, '') : '');

    for (const [childKey, childVal] of Object.entries(doc)) {
      if (NON_RECORD_CONTAINER_KEYS.has(childKey)) continue;
      if (childVal && typeof childVal === 'object' && !Array.isArray(childVal)) {
        const obj = childVal as Record<string, unknown>;
        if (
          obj.amount !== undefined ||
          typeof obj.type === 'string' ||
          typeof obj.title === 'string' ||
          typeof obj.createdAt === 'string'
        ) {
          const recId = typeof obj.id === 'string' && obj.id.trim() ? obj.id : childKey;
          const userPhone =
            (typeof obj.userPhone === 'string' && obj.userPhone.trim()) ||
            (typeof obj.phone === 'string' && obj.phone.trim()) ||
            docPhoneHint;
          out[recId] = {
            ...obj,
            id: recId,
            ...(userPhone ? { userPhone } : {}),
          };
        } else {
          // Double-nested: { _id: "balance_records", "0300...": { "rec_1": { ... } } }
          const subPhone = /^(\+?\d{10,13}|user_\d{10,13})$/i.test(childKey)
            ? childKey.replace(/^user_/i, '')
            : docPhoneHint;
          for (const [grandKey, grandVal] of Object.entries(obj)) {
            if (grandVal && typeof grandVal === 'object' && !Array.isArray(grandVal)) {
              const gObj = grandVal as Record<string, unknown>;
              const recId = typeof gObj.id === 'string' && gObj.id.trim() ? gObj.id : grandKey;
              const userPhone =
                (typeof gObj.userPhone === 'string' && gObj.userPhone.trim()) ||
                (typeof gObj.phone === 'string' && gObj.phone.trim()) ||
                subPhone;
              out[recId] = {
                ...gObj,
                id: recId,
                ...(userPhone ? { userPhone } : {}),
              };
            }
          }
        }
      }
    }
  }
}

export async function readAllBalanceRecords(
  db: Db
): Promise<Record<string, Record<string, unknown>>> {
  const [snakeDocs, camelDocs] = await Promise.all([
    db.collection('balance_records').find({}).toArray(),
    db.collection('balanceRecords').find({}).toArray(),
  ]);
  const out: Record<string, Record<string, unknown>> = {};
  extractRecordsFromBalanceDocs(camelDocs, out);
  extractRecordsFromBalanceDocs(snakeDocs, out);
  return out;
}

export async function readBalanceRecordsForPhone(
  db: Db,
  rawPhone: string
): Promise<Record<string, Record<string, unknown>>> {
  const variants = buildPhoneVariants(rawPhone);
  if (variants.length === 0) return {};

  const query = {
    $or: [
      { _id: { $in: variants } },
      { userPhone: { $in: variants } },
      { phone: { $in: variants } },
    ],
  } as Filter<Document>;

  const [snakeDocs, camelDocs] = await Promise.all([
    db.collection('balance_records').find(query).toArray(),
    db.collection('balanceRecords').find(query).toArray(),
  ]);

  const out: Record<string, Record<string, unknown>> = {};
  // Legacy camel first, primary snake second so latest snake wins
  extractRecordsFromBalanceDocs(camelDocs, out);
  extractRecordsFromBalanceDocs(snakeDocs, out);
  return out;
}

export async function writeBalanceRecordForPhone(
  db: Db,
  rawPhone: string,
  recId: string,
  method: 'PUT' | 'PATCH',
  payload: Record<string, unknown>
): Promise<void> {
  const cleanPhone = assertSafeDocId(rawPhone);
  const cleanRecId = assertSafeDocId(recId);
  const cleanBody = sanitizePlainObject(payload);
  delete cleanBody._id;

  const snakeCol = db.collection('balance_records');
  const camelCol = db.collection('balanceRecords');

  // If a per-phone map doc exists in balance_records or balanceRecords, update inside it too
  const phoneVariants = buildPhoneVariants(cleanPhone);
  const phoneDocQuery = {
    $or: [{ _id: { $in: phoneVariants } }, { id: { $in: phoneVariants } }],
  } as Filter<Document>;
  const [snakePhoneDoc, camelPhoneDoc] = await Promise.all([
    snakeCol.findOne(phoneDocQuery),
    camelCol.findOne(phoneDocQuery),
  ]);

  const flatSet = {
    ...cleanBody,
    id: typeof cleanBody.id === 'string' && cleanBody.id ? cleanBody.id : cleanRecId,
    userPhone:
      typeof cleanBody.userPhone === 'string' && cleanBody.userPhone
        ? cleanBody.userPhone
        : cleanPhone,
  };

  if (method === 'PUT') {
    await snakeCol.updateOne(
      idFilter(cleanRecId),
      { $set: flatSet },
      { upsert: true }
    );
  } else {
    const updateDoc = buildMongoPatchUpdate(cleanBody);
    if (updateDoc.$set || updateDoc.$unset) {
      await snakeCol.updateOne(idFilter(cleanRecId), updateDoc, { upsert: true });
    }
  }

  if (snakePhoneDoc) {
    if (method === 'PUT') {
      await snakeCol.updateOne(
        { _id: snakePhoneDoc._id } as Filter<Document>,
        { $set: { [cleanRecId]: flatSet } }
      );
    } else {
      const nestedSet: Record<string, unknown> = {};
      const nestedUnset: Record<string, ''> = {};
      for (const [k, v] of Object.entries(cleanBody)) {
        if (k === '_id' || FORBIDDEN_KEYS.has(k)) continue;
        if (v === null || v === undefined) {
          nestedUnset[`${cleanRecId}.${k}`] = '';
        } else {
          nestedSet[`${cleanRecId}.${k}`] = sanitizeJsonValue(v, 1);
        }
      }
      const u: Record<string, unknown> = {};
      if (Object.keys(nestedSet).length > 0) u.$set = nestedSet;
      if (Object.keys(nestedUnset).length > 0) u.$unset = nestedUnset;
      if (Object.keys(u).length > 0) {
        await snakeCol.updateOne({ _id: snakePhoneDoc._id } as Filter<Document>, u);
      }
    }
  }

  if (camelPhoneDoc) {
    if (method === 'PUT') {
      await camelCol.updateOne(
        { _id: camelPhoneDoc._id } as Filter<Document>,
        { $set: { [cleanRecId]: flatSet } }
      );
    } else {
      const nestedSet: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(cleanBody)) {
        if (k === '_id' || FORBIDDEN_KEYS.has(k) || v === null || v === undefined) continue;
        nestedSet[`${cleanRecId}.${k}`] = sanitizeJsonValue(v, 1);
      }
      if (Object.keys(nestedSet).length > 0) {
        await camelCol.updateOne(
          { _id: camelPhoneDoc._id } as Filter<Document>,
          { $set: nestedSet }
        );
      }
    }
  }
}

export async function replaceAllBalanceRecordsForPhone(
  db: Db,
  rawPhone: string,
  recordsMap: Record<string, unknown>
): Promise<void> {
  const cleanPhone = assertSafeDocId(rawPhone);
  const cleanMap = sanitizePlainObject(recordsMap);
  const snakeCol = db.collection('balance_records');

  for (const [recId, rawVal] of Object.entries(cleanMap)) {
    if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;
    await writeBalanceRecordForPhone(
      db,
      cleanPhone,
      recId,
      'PUT',
      rawVal as Record<string, unknown>
    );
  }
}
