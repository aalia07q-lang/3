export const DEFAULT_FIREBASE_DATABASE_URL =
  'https://unlimited-pay-e6c40-default-rtdb.firebaseio.com';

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

export function getFirebaseDatabaseUrl(): string {
  const configured =
    cleanEnvValue(process.env.FIREBASE_DATABASE_URL) ||
    cleanEnvValue(process.env.VITE_FIREBASE_DATABASE_URL);
  const resolved = configured || DEFAULT_FIREBASE_DATABASE_URL;
  return resolved.replace(/\/+$/, '');
}

export function getFirebaseAuthToken(): string {
  return (
    cleanEnvValue(process.env.FIREBASE_DATABASE_AUTH) ||
    cleanEnvValue(process.env.FIREBASE_AUTH_TOKEN) ||
    ''
  );
}

export function isValidFirebaseRtdbUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      (/firebaseio\.com$/i.test(parsed.hostname) ||
        /firebasedatabase\.app$/i.test(parsed.hostname))
    );
  } catch {
    return false;
  }
}

export const RTDB_COLLECTIONS = [
  'users',
  'orders',
  'tradeOrders',
  'deposits',
  'balance_records',
  'balanceRecords',
  'auto_sell_orders',
  'autoSellOrders',
  'deleted_users',
  'settings',
  'app_settings',
  'used_payment_screenshots',
  'payment_screenshots',
] as const;

export const ALLOWED_COLLECTIONS = new Set<string>([
  ...RTDB_COLLECTIONS,
  'buy_orders_catalog',
  'tutorials',
  'transactions',
  'user_edit_logs',
  'sell_items',
  'user_daily_tasks',
  'payment_proof_media',
]);

export interface FirebaseConfigStatus {
  configured: boolean;
  uriPresent: boolean;
  previewFallback: boolean;
  mode: 'firebase-rtdb' | 'unconfigured';
  validFormat: boolean;
  database: string;
  databaseUrl: string;
  prefix: string;
  collections: readonly string[];
  missingEnv: string[];
  issue: string | null;
}

export function redactUrlSecrets(raw: unknown): string {
  const text = raw instanceof Error && raw.message ? raw.message : String(raw || 'Database error');
  return text.replace(/([?&]auth=)[^&\s"']+/gi, '$1[redacted]');
}

export function classifyFirebaseErrorCode(httpStatus: number, rawMessage: string): string {
  const msg = rawMessage.toLowerCase();
  if (msg.includes('permission denied')) return 'PERMISSION_DENIED';
  if (msg.includes('auth token is expired') || msg.includes('token expired')) {
    return 'AUTH_TOKEN_EXPIRED';
  }
  if (msg.includes('invalid auth') || msg.includes('unauthorized')) return 'UNAUTHORIZED';
  if (msg.includes('precondition failed')) return 'PRECONDITION_FAILED';
  if (msg.includes('too many') || msg.includes('bandwidth') || msg.includes('rate limit')) {
    return 'TOO_MANY_REQUESTS';
  }
  if (msg.includes('invalid data') || msg.includes('invalid path') || msg.includes('constraint')) {
    return 'INVALID_DATA';
  }
  if (msg.includes('index not defined')) return 'INDEX_NOT_DEFINED';
  if (msg.includes('not found')) return 'NOT_FOUND';
  if (msg.includes('unavailable')) return 'SERVICE_UNAVAILABLE';

  switch (httpStatus) {
    case 400:
      return 'BAD_REQUEST';
    case 401:
      return 'UNAUTHORIZED';
    case 403:
      return 'PERMISSION_DENIED';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT';
    case 412:
      return 'PRECONDITION_FAILED';
    case 413:
      return 'PAYLOAD_TOO_LARGE';
    case 429:
      return 'TOO_MANY_REQUESTS';
    case 500:
      return 'INTERNAL_SERVER_ERROR';
    case 502:
      return 'BAD_GATEWAY';
    case 503:
      return 'SERVICE_UNAVAILABLE';
    case 504:
      return 'NETWORK_TIMEOUT';
    default:
      return httpStatus >= 500 ? 'FIREBASE_SERVER_ERROR' : 'FIREBASE_REQUEST_ERROR';
  }
}

export class FirebaseRtdbError extends Error {
  status: number;
  httpStatus: number;
  firebaseCode: string;
  databaseUrl: string;
  endpoint: string;
  path: string;
  rawMessage: string;

  constructor(params: {
    httpStatus: number;
    firebaseCode: string;
    databaseUrl: string;
    endpoint?: string;
    path: string;
    rawMessage: string;
  }) {
    const cleanPath = params.path ? `/${params.path.replace(/^\/+/, '')}` : '/';
    const cleanBase = params.databaseUrl.replace(/\/+$/, '');
    const safeEndpoint = redactUrlSecrets(
      params.endpoint ||
        (cleanPath === '/' ? `${cleanBase}/.json` : `${cleanBase}${cleanPath}.json`)
    );
    const formatted = `[HTTP ${params.httpStatus}] [Firebase: ${params.firebaseCode}] ${params.rawMessage} (endpoint: ${safeEndpoint})`;
    super(formatted);
    this.name = 'FirebaseRtdbError';
    this.status = params.httpStatus;
    this.httpStatus = params.httpStatus;
    this.firebaseCode = params.firebaseCode;
    this.databaseUrl = cleanBase;
    this.endpoint = safeEndpoint;
    this.path = cleanPath;
    this.rawMessage = params.rawMessage;
  }

  toResponseBody(): {
    status: number;
    httpStatus: number;
    code: string;
    firebaseCode: string;
    endpoint: string;
    databaseUrl: string;
    path: string;
    message: string;
    error: string;
  } {
    return {
      status: this.httpStatus,
      httpStatus: this.httpStatus,
      code: this.firebaseCode,
      firebaseCode: this.firebaseCode,
      endpoint: this.endpoint,
      databaseUrl: this.databaseUrl,
      path: this.path,
      message: this.message,
      error: this.message,
    };
  }
}

export class BadRequestError extends Error {
  status = 400;
  httpStatus = 400;
  firebaseCode = 'BAD_REQUEST';
  constructor(message: string) {
    super(`[HTTP 400] [Firebase: BAD_REQUEST] ${message}`);
    this.name = 'BadRequestError';
  }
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
      if (k === '_id') continue;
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

export function assertAllowedCollection(name: string): string {
  const trimmed = String(name || '').trim();
  if (!ALLOWED_COLLECTIONS.has(trimmed)) {
    throw new BadRequestError(`Collection "${trimmed}" is not permitted.`);
  }
  return trimmed;
}

export function assertSafeDocId(rawId: string): string {
  const id = String(rawId || '').trim();
  if (!id || id.length > 512 || id.includes('\0') || id.includes('/') || id.includes('..')) {
    throw new BadRequestError('Invalid document key.');
  }
  return id;
}

export function encodeRtdbPath(relPath: string): string {
  return relPath
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => encodeURIComponent(s))
    .join('/');
}

interface GlobalWithRtdb {
  __unlimitedPayRtdbPrefix?: { value: string; resolvedAt: number; baseUrl: string };
}

const globalForRtdb = globalThis as unknown as GlobalWithRtdb;

const ROOT_NODE_SIGNATURES = new Set([
  'users',
  'orders',
  'tradeOrders',
  'deposits',
  'auto_sell_orders',
  'autoSellOrders',
  'balance_records',
  'balanceRecords',
  'app_settings',
  'settings',
]);

export function getCachedRtdbPrefix(): string {
  return globalForRtdb.__unlimitedPayRtdbPrefix?.value ?? '';
}

export function getFirebaseConfigStatus(): FirebaseConfigStatus {
  const dbUrl = getFirebaseDatabaseUrl();
  const validFormat = isValidFirebaseRtdbUrl(dbUrl);

  if (!validFormat) {
    return {
      configured: false,
      uriPresent: Boolean(dbUrl),
      previewFallback: false,
      mode: 'unconfigured',
      validFormat: false,
      database: dbUrl || 'Firebase Realtime Database',
      databaseUrl: dbUrl,
      prefix: getCachedRtdbPrefix(),
      collections: RTDB_COLLECTIONS,
      missingEnv: dbUrl ? [] : ['FIREBASE_DATABASE_URL'],
      issue: dbUrl
        ? `FIREBASE_DATABASE_URL ("${dbUrl}") is not a valid Firebase Realtime Database URL.`
        : `FIREBASE_DATABASE_URL is not configured.`,
    };
  }

  return {
    configured: true,
    uriPresent: true,
    previewFallback: false,
    mode: 'firebase-rtdb',
    validFormat: true,
    database: dbUrl,
    databaseUrl: dbUrl,
    prefix: getCachedRtdbPrefix(),
    collections: RTDB_COLLECTIONS,
    missingEnv: [],
    issue: null,
  };
}

const DEFAULT_RTDB_TIMEOUT_MS = 7_500;
const TRANSIENT_HTTP_STATUSES = new Set([502, 503, 504]);

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeEndpointForDisplay(urlObj: URL): string {
  const copy = new URL(urlObj.toString());
  copy.searchParams.delete('auth');
  return copy.toString();
}

export async function rawRtdbFetch<T>(
  method: 'GET' | 'PUT' | 'PATCH' | 'DELETE',
  fullRelPath: string,
  body?: unknown,
  options?: { shallow?: boolean; timeoutMs?: number }
): Promise<T> {
  const baseUrl = getFirebaseDatabaseUrl();
  if (!isValidFirebaseRtdbUrl(baseUrl)) {
    throw new FirebaseRtdbError({
      httpStatus: 500,
      firebaseCode: 'INVALID_DATABASE_URL',
      databaseUrl: baseUrl,
      path: fullRelPath,
      rawMessage: `Invalid FIREBASE_DATABASE_URL "${baseUrl}".`,
    });
  }

  const encodedPath = encodeRtdbPath(fullRelPath);
  const targetUrl = new URL(encodedPath ? `${baseUrl}/${encodedPath}.json` : `${baseUrl}/.json`);
  const authToken = getFirebaseAuthToken();
  if (authToken) {
    targetUrl.searchParams.set('auth', authToken);
  }
  if (options?.shallow) {
    targetUrl.searchParams.set('shallow', 'true');
  }

  const safeEndpoint = sanitizeEndpointForDisplay(targetUrl);
  const timeoutMs = Math.min(8_000, Math.max(3_000, options?.timeoutMs ?? DEFAULT_RTDB_TIMEOUT_MS));
  const serializedBody = body !== undefined ? JSON.stringify(body) : undefined;

  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let res: Response;
    try {
      res = await fetch(targetUrl.toString(), {
        method,
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: serializedBody,
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      if (attempt === 0) {
        await sleepMs(200);
        continue;
      }
      const errAny = err as {
        name?: string;
        code?: string;
        cause?: { code?: string };
        message?: string;
      };
      const isAbort = errAny?.name === 'AbortError';
      const sysCode =
        errAny?.cause?.code || errAny?.code || (isAbort ? 'NETWORK_TIMEOUT' : 'NETWORK_ERROR');
      const rawMsg = isAbort
        ? `Request to Firebase Realtime Database timed out after ${timeoutMs}ms`
        : redactUrlSecrets(errAny?.message || 'Network error reaching Firebase Realtime Database');
      throw new FirebaseRtdbError({
        httpStatus: isAbort ? 504 : 502,
        firebaseCode: String(sysCode),
        databaseUrl: baseUrl,
        endpoint: safeEndpoint,
        path: fullRelPath,
        rawMessage: rawMsg,
      });
    } finally {
      clearTimeout(timer);
    }

    const text = await res.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }

    if (!res.ok) {
      if (attempt === 0 && TRANSIENT_HTTP_STATUSES.has(res.status)) {
        await sleepMs(200);
        continue;
      }
      const errFromJson =
        parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'error' in parsed
          ? String((parsed as { error?: unknown }).error || '')
          : '';
      const rawMessage = redactUrlSecrets(
        errFromJson || (typeof parsed === 'string' && parsed ? parsed : res.statusText || 'Firebase RTDB error')
      );
      const firebaseCode = classifyFirebaseErrorCode(res.status, rawMessage);
      throw new FirebaseRtdbError({
        httpStatus: res.status,
        firebaseCode,
        databaseUrl: baseUrl,
        endpoint: safeEndpoint,
        path: fullRelPath,
        rawMessage,
      });
    }

    return parsed as T;
  }

  throw new FirebaseRtdbError({
    httpStatus: 504,
    firebaseCode: 'NETWORK_TIMEOUT',
    databaseUrl: baseUrl,
    endpoint: safeEndpoint,
    path: fullRelPath,
    rawMessage: 'Firebase Realtime Database request exhausted retries.',
  });
}

export async function resolveRtdbPrefix(forceRefresh = false): Promise<string> {
  const baseUrl = getFirebaseDatabaseUrl();
  const cached = globalForRtdb.__unlimitedPayRtdbPrefix;
  if (!forceRefresh && cached && cached.baseUrl === baseUrl && Date.now() - cached.resolvedAt < 60_000) {
    return cached.value;
  }

  let resolvedPrefix = '';
  try {
    const rootKeys = await rawRtdbFetch<Record<string, unknown> | null>('GET', '', undefined, {
      shallow: true,
      timeoutMs: 6_000,
    });
    if (rootKeys && typeof rootKeys === 'object' && !Array.isArray(rootKeys)) {
      const keys = Object.keys(rootKeys);
      const hasDirectRootNode = keys.some((k) => ROOT_NODE_SIGNATURES.has(k));
      if (!hasDirectRootNode && Object.prototype.hasOwnProperty.call(rootKeys, 'majorCapabilities')) {
        resolvedPrefix = 'majorCapabilities';
      }
    }
  } catch (err) {
    // If root read is denied by rules, probe /users vs /majorCapabilities/users before failing
    if (
      err instanceof FirebaseRtdbError &&
      (err.firebaseCode === 'PERMISSION_DENIED' || err.httpStatus === 401 || err.httpStatus === 403)
    ) {
      const rootUsers = await rawRtdbFetch<unknown>('GET', 'users', undefined, {
        shallow: true,
        timeoutMs: 6_000,
      }).catch(() => undefined);
      if (rootUsers !== undefined) {
        resolvedPrefix = '';
      } else {
        const mcUsers = await rawRtdbFetch<unknown>('GET', 'majorCapabilities/users', undefined, {
          shallow: true,
          timeoutMs: 6_000,
        }).catch(() => undefined);
        if (mcUsers !== undefined) {
          resolvedPrefix = 'majorCapabilities';
        } else {
          throw err;
        }
      }
    } else {
      throw err;
    }
  }

  globalForRtdb.__unlimitedPayRtdbPrefix = {
    value: resolvedPrefix,
    resolvedAt: Date.now(),
    baseUrl,
  };
  return resolvedPrefix;
}

export async function withRtdbPrefix(relPath: string): Promise<string> {
  const prefix = await resolveRtdbPrefix();
  const cleanRel = relPath.replace(/^\/+/, '');
  if (!prefix) return cleanRel;
  return cleanRel ? `${prefix}/${cleanRel}` : prefix;
}

export async function rtdbGet<T>(relPath: string, timeoutMs?: number): Promise<T | null> {
  const prefixed = await withRtdbPrefix(relPath);
  return rawRtdbFetch<T | null>('GET', prefixed, undefined, { timeoutMs });
}

export async function rtdbShallow(relPath: string, timeoutMs = 8_000): Promise<Record<string, unknown> | null> {
  const prefixed = await withRtdbPrefix(relPath);
  return rawRtdbFetch<Record<string, unknown> | null>('GET', prefixed, undefined, {
    shallow: true,
    timeoutMs,
  });
}

export async function rtdbPut<T>(relPath: string, data: T, timeoutMs?: number): Promise<T> {
  const prefixed = await withRtdbPrefix(relPath);
  return rawRtdbFetch<T>('PUT', prefixed, data, { timeoutMs });
}

export async function rtdbPatch(
  relPath: string,
  patch: Record<string, unknown>,
  timeoutMs?: number
): Promise<unknown> {
  const prefixed = await withRtdbPrefix(relPath);
  return rawRtdbFetch<unknown>('PATCH', prefixed, patch, { timeoutMs });
}

export async function rtdbDelete(relPath: string, timeoutMs?: number): Promise<void> {
  const prefixed = await withRtdbPrefix(relPath);
  await rawRtdbFetch<null>('DELETE', prefixed, undefined, { timeoutMs });
}

export function normalizeRtdbMap(
  rawNode: unknown,
  _colName?: string
): Record<string, Record<string, unknown>> {
  if (!rawNode || typeof rawNode !== 'object') return {};
  const out: Record<string, Record<string, unknown>> = {};

  const entries: Array<[string, unknown]> = Array.isArray(rawNode)
    ? rawNode.map((v, idx) => [String(idx), v])
    : Object.entries(rawNode as Record<string, unknown>);

  for (const [key, val] of entries) {
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
    const obj = val as Record<string, unknown>;
    const cleanId =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : typeof obj._id === 'string' && obj._id.trim()
        ? obj._id.trim()
        : key;
    out[key] = {
      ...obj,
      _id: key,
      id: cleanId || key,
    };
  }
  return out;
}

export function normalizeRtdbDoc(rawDoc: unknown, key: string): Record<string, unknown> | null {
  if (!rawDoc || typeof rawDoc !== 'object' || Array.isArray(rawDoc)) return null;
  const obj = rawDoc as Record<string, unknown>;
  return {
    ...obj,
    _id: key,
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : key,
  };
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

const SETTINGS_MIRROR_KEYS = new Set([
  'appName',
  'usdtRate',
  'signupBonus',
  'customerServiceLink',
  'customerServiceContact',
  'buyPaymentAccounts',
  'buy_payment_accounts',
  'heroImage',
  'hero_image',
]);

export async function readMergedSettings(): Promise<Record<string, unknown> | null> {
  const [settingsRaw, appSettingsRaw] = await Promise.all([
    rtdbGet<Record<string, unknown>>('settings'),
    rtdbGet<Record<string, unknown>>('app_settings'),
  ]);
  if (!settingsRaw && !appSettingsRaw) return null;
  const merged: Record<string, unknown> = {};
  if (settingsRaw && typeof settingsRaw === 'object' && !Array.isArray(settingsRaw)) {
    Object.assign(merged, settingsRaw);
  }
  if (appSettingsRaw && typeof appSettingsRaw === 'object' && !Array.isArray(appSettingsRaw)) {
    Object.assign(merged, appSettingsRaw);
  }
  return Object.keys(merged).length > 0 ? merged : null;
}

export async function writeMergedSettings(
  method: 'PUT' | 'PATCH',
  payload: unknown,
  subKey?: string
): Promise<void> {
  if (subKey) {
    const cleanSubKey = assertSafeDocId(subKey);
    const cleanVal = sanitizeJsonValue(payload, 0);
    if (
      method === 'PATCH' &&
      cleanVal &&
      typeof cleanVal === 'object' &&
      !Array.isArray(cleanVal)
    ) {
      await rtdbPatch(`app_settings/${cleanSubKey}`, cleanVal as Record<string, unknown>);
      if (SETTINGS_MIRROR_KEYS.has(cleanSubKey)) {
        await rtdbPatch(`settings/${cleanSubKey}`, cleanVal as Record<string, unknown>).catch(() => null);
      }
    } else {
      await rtdbPut(`app_settings/${cleanSubKey}`, cleanVal ?? null);
      if (SETTINGS_MIRROR_KEYS.has(cleanSubKey)) {
        await rtdbPut(`settings/${cleanSubKey}`, cleanVal ?? null).catch(() => null);
      }
    }
    return;
  }

  const cleanObj = sanitizePlainObject(payload);
  if (method === 'PUT') {
    await rtdbPut('app_settings', cleanObj);
  } else {
    await rtdbPatch('app_settings', cleanObj);
  }
}

function flattenBalanceNode(
  node: unknown,
  out: Record<string, Record<string, unknown>>
): void {
  if (!node || typeof node !== 'object') return;
  const entries = Array.isArray(node)
    ? node.map((v, i) => [String(i), v] as const)
    : Object.entries(node as Record<string, unknown>);

  for (const [key, val] of entries) {
    if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
    const obj = val as Record<string, unknown>;
    if (
      obj.amount !== undefined ||
      typeof obj.type === 'string' ||
      typeof obj.title === 'string' ||
      typeof obj.createdAt === 'string'
    ) {
      const recId = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : key;
      out[recId] = { ...obj, id: recId };
      continue;
    }

    // Per-phone map: { "0300...": { "rec-1": { ... } } }
    const phoneHint = key.replace(/^user_/i, '');
    for (const [recKey, recVal] of Object.entries(obj)) {
      if (!recVal || typeof recVal !== 'object' || Array.isArray(recVal)) continue;
      const rObj = recVal as Record<string, unknown>;
      const recId = typeof rObj.id === 'string' && rObj.id.trim() ? rObj.id.trim() : recKey;
      const userPhone =
        (typeof rObj.userPhone === 'string' && rObj.userPhone.trim()) ||
        (typeof rObj.phone === 'string' && rObj.phone.trim()) ||
        phoneHint;
      out[recId] = {
        ...rObj,
        id: recId,
        ...(userPhone ? { userPhone } : {}),
      };
    }
  }
}

export async function readAllBalanceRecords(): Promise<Record<string, Record<string, unknown>>> {
  const [snakeNode, camelNode] = await Promise.all([
    rtdbGet<unknown>('balance_records'),
    rtdbGet<unknown>('balanceRecords'),
  ]);
  const out: Record<string, Record<string, unknown>> = {};
  flattenBalanceNode(camelNode, out);
  flattenBalanceNode(snakeNode, out);
  return out;
}

export async function readBalanceRecordsForPhone(
  rawPhone: string
): Promise<Record<string, Record<string, unknown>>> {
  const variants = buildPhoneVariants(rawPhone);
  if (variants.length === 0) return {};

  const out: Record<string, Record<string, unknown>> = {};
  const results = await Promise.all(
    variants.flatMap((v) => [
      rtdbGet<Record<string, unknown>>(`balanceRecords/${v}`).then((data) => ({
        phoneKey: v,
        order: 0,
        data,
      })),
      rtdbGet<Record<string, unknown>>(`balance_records/${v}`).then((data) => ({
        phoneKey: v,
        order: 1,
        data,
      })),
    ])
  );

  results.sort((a, b) => a.order - b.order);
  for (const item of results) {
    if (!item.data || typeof item.data !== 'object') continue;
    const phoneHint = item.phoneKey.replace(/^user_/i, '');
    for (const [recKey, recVal] of Object.entries(item.data)) {
      if (!recVal || typeof recVal !== 'object' || Array.isArray(recVal)) continue;
      const obj = recVal as Record<string, unknown>;
      const recId = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : recKey;
      const userPhone =
        (typeof obj.userPhone === 'string' && obj.userPhone.trim()) ||
        (typeof obj.phone === 'string' && obj.phone.trim()) ||
        phoneHint;
      out[recId] = {
        ...obj,
        id: recId,
        ...(userPhone ? { userPhone } : {}),
      };
    }
  }
  return out;
}

export async function writeBalanceRecordForPhone(
  rawPhone: string,
  recId: string,
  method: 'PUT' | 'PATCH',
  payload: Record<string, unknown>
): Promise<void> {
  const cleanPhone = assertSafeDocId(rawPhone);
  const cleanRecId = assertSafeDocId(recId);
  const cleanBody = sanitizePlainObject(payload);

  const variants = buildPhoneVariants(cleanPhone).filter((v) => v !== cleanPhone);
  let targetKey = cleanPhone;
  if (variants.length > 0) {
    const directProbe = await rtdbShallow(`balance_records/${cleanPhone}`).catch(() => null);
    if (!directProbe) {
      const altProbes = await Promise.all(
        variants.map(async (v) => ({
          variant: v,
          hit: await rtdbShallow(`balance_records/${v}`).catch(() => null),
        }))
      );
      const matched = altProbes.find((p) => p.hit);
      if (matched) targetKey = matched.variant;
    }
  }

  if (method === 'PUT') {
    const recordObj = {
      ...cleanBody,
      id: typeof cleanBody.id === 'string' && cleanBody.id ? cleanBody.id : cleanRecId,
      userPhone:
        typeof cleanBody.userPhone === 'string' && cleanBody.userPhone
          ? cleanBody.userPhone
          : cleanPhone,
    };
    await rtdbPut(`balance_records/${targetKey}/${cleanRecId}`, recordObj);
  } else {
    await rtdbPatch(`balance_records/${targetKey}/${cleanRecId}`, cleanBody);
  }
}

export async function replaceAllBalanceRecordsForPhone(
  rawPhone: string,
  recordsMap: Record<string, unknown>
): Promise<void> {
  const cleanPhone = assertSafeDocId(rawPhone);
  const cleanMap = sanitizePlainObject(recordsMap);
  await rtdbPut(`balance_records/${cleanPhone}`, cleanMap);
}

export const DUAL_COLLECTION_FALLBACKS: Record<string, string[]> = {
  auto_sell_orders: ['autoSellOrders', 'orders'],
  autoSellOrders: ['auto_sell_orders', 'orders'],
  orders: ['tradeOrders', 'buy_orders_catalog'],
  tradeOrders: ['orders', 'buy_orders_catalog'],
  buy_orders_catalog: ['tradeOrders', 'orders'],
  balance_records: ['balanceRecords'],
  balanceRecords: ['balance_records'],
  app_settings: ['settings'],
  settings: ['app_settings'],
  payment_screenshots: ['used_payment_screenshots'],
  used_payment_screenshots: ['payment_screenshots'],
};

export async function findRtdbDocByIdOrFallback(
  colName: string,
  docId: string
): Promise<{ colName: string; key: string; data: Record<string, unknown> } | null> {
  const candidates = [colName, ...(DUAL_COLLECTION_FALLBACKS[colName] || [])];

  for (const candidateCol of candidates) {
    if (candidateCol === 'users' || candidateCol === 'deleted_users') {
      const directFirst = await rtdbGet<unknown>(`${candidateCol}/${docId}`);
      const directNorm = normalizeRtdbDoc(directFirst, docId);
      if (directNorm) return { colName: candidateCol, key: docId, data: directNorm };

      const variants = buildPhoneVariants(docId).filter((v) => v !== docId);
      if (variants.length > 0) {
        const variantResults = await Promise.all(
          variants.map(async (variant) => {
            const raw = await rtdbGet<unknown>(`${candidateCol}/${variant}`);
            return { variant, norm: normalizeRtdbDoc(raw, variant) };
          })
        );
        const found = variantResults.find((r) => r.norm !== null);
        if (found?.norm) return { colName: candidateCol, key: found.variant, data: found.norm };
      }

      // Fallback scan for uid or userId match when looking up by uid
      const allMap = await rtdbGet<unknown>(candidateCol);
      if (allMap && typeof allMap === 'object') {
        const allVariants = buildPhoneVariants(docId);
        for (const [k, rawVal] of Object.entries(allMap as Record<string, unknown>)) {
          const norm = normalizeRtdbDoc(rawVal, k);
          if (!norm) continue;
          if (
            String(norm.id || '') === docId ||
            String(norm.uid || '') === docId ||
            String(norm.userId || '') === docId ||
            allVariants.includes(String(norm.phone || ''))
          ) {
            return { colName: candidateCol, key: k, data: norm };
          }
        }
      }
    } else {
      const direct = await rtdbGet<unknown>(`${candidateCol}/${docId}`);
      const norm = normalizeRtdbDoc(direct, docId);
      if (norm) return { colName: candidateCol, key: docId, data: norm };
    }
  }

  return null;
}

export async function resolveTargetDocPath(
  colName: string,
  docId: string
): Promise<{ colName: string; key: string }> {
  const matched = await findRtdbDocByIdOrFallback(colName, docId);
  if (matched) {
    return { colName: matched.colName, key: matched.key };
  }
  return { colName, key: docId };
}
