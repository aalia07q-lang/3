export const DEFAULT_FIREBASE_DATABASE_URL =
  'https://unlimited-pay-e6c40-default-rtdb.firebaseio.com';

const PREFIX_CACHE_KEY = 'unlimitedpay_rtdb_prefix_v1';
const PREFIX_TTL_MS = 30 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 7_500;
const TRANSIENT_HTTP_STATUSES = new Set([502, 503, 504]);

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

export const CLIENT_RTDB_COLLECTIONS = [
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

const DUAL_COLLECTION_FALLBACKS: Record<string, string[]> = {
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

const MEDIA_FIELDS = [
  'screenshotUrl',
  'paymentProofUrl',
  'screenshot',
  'imageUrl',
  'proofUrl',
  'dataUrl',
  'receiptUrl',
  'proofImage',
] as const;

export function getClientFirebaseDatabaseUrl(): string {
  const envVal = String(
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_FIREBASE_DATABASE_URL || ''
  )
    .trim()
    .replace(/^["']|["']$/g, '');
  return (envVal || DEFAULT_FIREBASE_DATABASE_URL).replace(/\/+$/, '');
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

export function redactUrlSecrets(raw: unknown): string {
  const text = raw instanceof Error && raw.message ? raw.message : String(raw || 'Database error');
  return text.replace(/([?&]auth=)[^&\s"']+/gi, '$1[redacted]');
}

function classifyFirebaseErrorCode(httpStatus: number, rawMessage: string): string {
  const msg = rawMessage.toLowerCase();
  if (msg.includes('permission denied')) return 'PERMISSION_DENIED';
  if (msg.includes('auth token is expired') || msg.includes('token expired')) {
    return 'AUTH_TOKEN_EXPIRED';
  }
  if (msg.includes('invalid auth') || msg.includes('unauthorized')) return 'UNAUTHORIZED';
  if (msg.includes('too many') || msg.includes('bandwidth') || msg.includes('rate limit')) {
    return 'TOO_MANY_REQUESTS';
  }
  if (msg.includes('invalid data') || msg.includes('invalid path') || msg.includes('constraint')) {
    return 'INVALID_DATA';
  }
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
    case 413:
      return 'PAYLOAD_TOO_LARGE';
    case 429:
      return 'TOO_MANY_REQUESTS';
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

export class ClientRtdbError extends Error {
  status: number;
  code: string;
  endpoint: string;

  constructor(params: { status: number; code: string; endpoint: string; message: string }) {
    super(params.message);
    this.name = 'ClientRtdbError';
    this.status = params.status;
    this.code = params.code;
    this.endpoint = params.endpoint;
  }
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => globalThis.setTimeout(resolve, ms));
}

function encodeRtdbPath(relPath: string): string {
  return relPath
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => encodeURIComponent(s))
    .join('/');
}

function safeDocId(raw: string): string {
  const clean = String(raw || '').trim();
  if (!clean || clean.includes('/') || clean.includes('..') || clean.includes('\0')) {
    throw new ClientRtdbError({
      status: 400,
      code: 'BAD_REQUEST',
      endpoint: clean,
      message: '[HTTP 400] [Firebase: BAD_REQUEST] Invalid document key.',
    });
  }
  return clean;
}

function buildPhoneVariants(rawPhone: string): string[] {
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

let cachedPrefix: { value: string; resolvedAt: number; baseUrl: string } | null = null;
let inFlightPrefixPromise: Promise<string> | null = null;

function readSessionPrefix(baseUrl: string): string | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(PREFIX_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { value?: string; resolvedAt?: number; baseUrl?: string };
    if (
      parsed.baseUrl === baseUrl &&
      typeof parsed.value === 'string' &&
      typeof parsed.resolvedAt === 'number' &&
      Date.now() - parsed.resolvedAt < PREFIX_TTL_MS
    ) {
      return parsed.value;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeSessionPrefix(baseUrl: string, value: string): void {
  const entry = { value, resolvedAt: Date.now(), baseUrl };
  cachedPrefix = entry;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(PREFIX_CACHE_KEY, JSON.stringify(entry));
    }
  } catch {
    // ignore storage errors
  }
}

export function getCachedClientRtdbPrefix(): string {
  const baseUrl = getClientFirebaseDatabaseUrl();
  if (cachedPrefix && cachedPrefix.baseUrl === baseUrl) return cachedPrefix.value;
  const fromSession = readSessionPrefix(baseUrl);
  if (fromSession !== null) {
    cachedPrefix = { value: fromSession, resolvedAt: Date.now(), baseUrl };
    return fromSession;
  }
  return '';
}

export async function rawClientRtdbFetch<T>(
  method: 'GET' | 'PUT' | 'PATCH' | 'DELETE',
  fullRelPath: string,
  body?: unknown,
  options?: {
    shallow?: boolean;
    timeoutMs?: number;
    signal?: AbortSignal;
    orderBy?: string;
    limitToLast?: number;
  }
): Promise<T> {
  const baseUrl = getClientFirebaseDatabaseUrl();
  if (!isValidFirebaseRtdbUrl(baseUrl)) {
    throw new ClientRtdbError({
      status: 500,
      code: 'INVALID_DATABASE_URL',
      endpoint: baseUrl,
      message: `[HTTP 500] [Firebase: INVALID_DATABASE_URL] Invalid VITE_FIREBASE_DATABASE_URL "${baseUrl}".`,
    });
  }

  const encodedPath = encodeRtdbPath(fullRelPath);
  const targetUrl = new URL(encodedPath ? `${baseUrl}/${encodedPath}.json` : `${baseUrl}/.json`);
  if (options?.shallow) {
    targetUrl.searchParams.set('shallow', 'true');
  }
  if (options?.orderBy) {
    targetUrl.searchParams.set('orderBy', JSON.stringify(options.orderBy));
  }
  if (typeof options?.limitToLast === 'number' && options.limitToLast > 0) {
    targetUrl.searchParams.set('limitToLast', String(Math.floor(options.limitToLast)));
  }

  const safeEndpoint = redactUrlSecrets(targetUrl.toString());
  const timeoutMs = Math.min(8_000, Math.max(3_000, options?.timeoutMs ?? DEFAULT_TIMEOUT_MS));
  const serializedBody = body !== undefined ? JSON.stringify(body) : undefined;

  for (let attempt = 0; attempt < 2; attempt++) {
    if (options?.signal?.aborted) {
      throw new Error('Request cancelled');
    }

    const controller = new AbortController();
    let timedOut = false;
    const timer = globalThis.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onExternalAbort = () => controller.abort();
    if (options?.signal) {
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    let res: Response;
    try {
      res = await fetch(targetUrl.toString(), {
        method,
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: serializedBody,
        cache: method === 'GET' ? 'no-store' : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      globalThis.clearTimeout(timer);
      if (options?.signal) options.signal.removeEventListener('abort', onExternalAbort);
      if (options?.signal?.aborted) {
        throw new Error('Request cancelled');
      }
      if (attempt === 0) {
        await sleepMs(250);
        continue;
      }
      const errMsg = err instanceof Error ? err.message : String(err || 'Network error');
      const code = timedOut ? 'NETWORK_TIMEOUT' : 'NETWORK_ERROR';
      const status = timedOut ? 504 : 0;
      throw new ClientRtdbError({
        status,
        code,
        endpoint: safeEndpoint,
        message: `[HTTP ${status}] [Firebase: ${code}] ${
          timedOut
            ? `Firebase Realtime Database request timed out after ${timeoutMs}ms`
            : redactUrlSecrets(errMsg)
        } (endpoint: ${safeEndpoint})`,
      });
    } finally {
      globalThis.clearTimeout(timer);
      if (options?.signal) options.signal.removeEventListener('abort', onExternalAbort);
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
      if (attempt === 0 && TRANSIENT_HTTP_STATUSES.has(res.status) && !options?.signal?.aborted) {
        await sleepMs(250);
        continue;
      }
      const errFromJson =
        parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'error' in parsed
          ? String((parsed as { error?: unknown }).error || '')
          : '';
      const rawMessage = redactUrlSecrets(
        errFromJson ||
          (typeof parsed === 'string' && parsed ? parsed : res.statusText || 'Firebase RTDB error')
      );
      const code = classifyFirebaseErrorCode(res.status, rawMessage);
      throw new ClientRtdbError({
        status: res.status,
        code,
        endpoint: safeEndpoint,
        message: `[HTTP ${res.status}] [Firebase: ${code}] ${rawMessage} (endpoint: ${safeEndpoint})`,
      });
    }

    return parsed as T;
  }

  throw new ClientRtdbError({
    status: 504,
    code: 'NETWORK_TIMEOUT',
    endpoint: safeEndpoint,
    message: `[HTTP 504] [Firebase: NETWORK_TIMEOUT] Request exhausted retries (endpoint: ${safeEndpoint})`,
  });
}

export async function resolveClientRtdbPrefix(forceRefresh = false): Promise<string> {
  const baseUrl = getClientFirebaseDatabaseUrl();
  if (!forceRefresh) {
    if (cachedPrefix && cachedPrefix.baseUrl === baseUrl && Date.now() - cachedPrefix.resolvedAt < PREFIX_TTL_MS) {
      return cachedPrefix.value;
    }
    const fromSession = readSessionPrefix(baseUrl);
    if (fromSession !== null) {
      cachedPrefix = { value: fromSession, resolvedAt: Date.now(), baseUrl };
      return fromSession;
    }
  }

  if (inFlightPrefixPromise) return inFlightPrefixPromise;

  inFlightPrefixPromise = (async () => {
    let resolved = '';
    try {
      const rootKeys = await rawClientRtdbFetch<Record<string, unknown> | null>('GET', '', undefined, {
        shallow: true,
        timeoutMs: 6_000,
      });
      if (rootKeys && typeof rootKeys === 'object' && !Array.isArray(rootKeys)) {
        const keys = Object.keys(rootKeys);
        const hasDirectRootNode = keys.some((k) => ROOT_NODE_SIGNATURES.has(k));
        if (!hasDirectRootNode && Object.prototype.hasOwnProperty.call(rootKeys, 'majorCapabilities')) {
          resolved = 'majorCapabilities';
        }
      }
    } catch (err) {
      if (err instanceof ClientRtdbError && (err.code === 'PERMISSION_DENIED' || err.status === 401 || err.status === 403)) {
        const rootUsers = await rawClientRtdbFetch<unknown>('GET', 'users', undefined, {
          shallow: true,
          timeoutMs: 6_000,
        }).catch(() => undefined);
        if (rootUsers !== undefined) {
          resolved = '';
        } else {
          const mcUsers = await rawClientRtdbFetch<unknown>('GET', 'majorCapabilities/users', undefined, {
            shallow: true,
            timeoutMs: 6_000,
          }).catch(() => undefined);
          if (mcUsers !== undefined) {
            resolved = 'majorCapabilities';
          } else {
            throw err;
          }
        }
      } else {
        throw err;
      }
    }
    writeSessionPrefix(baseUrl, resolved);
    return resolved;
  })().finally(() => {
    inFlightPrefixPromise = null;
  });

  return inFlightPrefixPromise;
}

async function withPrefix(relPath: string): Promise<string> {
  const prefix = await resolveClientRtdbPrefix();
  const cleanRel = relPath.replace(/^\/+/, '');
  if (!prefix) return cleanRel;
  return cleanRel ? `${prefix}/${cleanRel}` : prefix;
}

export async function rtdbClientGet<T>(
  relPath: string,
  options?: { shallow?: boolean; timeoutMs?: number; signal?: AbortSignal; orderBy?: string; limitToLast?: number }
): Promise<T | null> {
  const prefixed = await withPrefix(relPath);
  return rawClientRtdbFetch<T | null>('GET', prefixed, undefined, options);
}

export async function rtdbClientShallow(
  relPath: string,
  timeoutMs = 6_000
): Promise<Record<string, unknown> | null> {
  const prefixed = await withPrefix(relPath);
  return rawClientRtdbFetch<Record<string, unknown> | null>('GET', prefixed, undefined, {
    shallow: true,
    timeoutMs,
  });
}

export async function rtdbClientPut<T>(relPath: string, data: T, timeoutMs?: number): Promise<T> {
  const prefixed = await withPrefix(relPath);
  return rawClientRtdbFetch<T>('PUT', prefixed, data, { timeoutMs });
}

export async function rtdbClientPatch(
  relPath: string,
  patch: Record<string, unknown>,
  timeoutMs?: number
): Promise<unknown> {
  const prefixed = await withPrefix(relPath);
  return rawClientRtdbFetch<unknown>('PATCH', prefixed, patch, { timeoutMs });
}

export async function rtdbClientDelete(relPath: string, timeoutMs?: number): Promise<void> {
  const prefixed = await withPrefix(relPath);
  await rawClientRtdbFetch<null>('DELETE', prefixed, undefined, { timeoutMs });
}

export function normalizeRtdbMap(rawNode: unknown): Record<string, Record<string, unknown>> {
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
    out[key] = { ...obj, _id: key, id: cleanId || key };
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

/**
 * Replaces large inline base64 proof screenshots (>2KB) on list items with
 * lightweight deferred media tokens so list state & localStorage never bloat.
 * Actual image data is fetched strictly on demand when opening the preview modal.
 */
export function compactInlineMediaInMap(
  mapObj: Record<string, Record<string, unknown>>,
  colName: string
): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const [key, rec] of Object.entries(mapObj)) {
    let copy: Record<string, unknown> | null = null;
    for (const field of MEDIA_FIELDS) {
      const val = rec[field];
      if (typeof val === 'string' && val.length > 2048) {
        if (!copy) copy = { ...rec };
        copy[field] = `__rtdb_media__:${colName}:${key}:${field}`;
      }
    }
    out[key] = copy ?? rec;
  }
  return out;
}

/**
 * Stores a new payment proof screenshot in its own dedicated RTDB node so future
 * list queries on deposits/orders/auto_sell_orders transfer ~300B instead of ~60KB.
 */
export async function storeProofMediaSeparately(
  colName: string,
  docId: string,
  dataUrl: string
): Promise<string> {
  const cleanUrl = String(dataUrl || '').trim();
  if (!cleanUrl || cleanUrl.startsWith('__rtdb_media__:')) return cleanUrl;
  // Already tiny external URL? Keep inline.
  if (cleanUrl.length <= 2048 && !cleanUrl.startsWith('data:image/')) {
    return cleanUrl;
  }
  const safeCol = colName.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeId = docId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const mediaKey = `${safeCol}__${safeId}`;
  await rtdbClientPut(`payment_proof_media/${mediaKey}`, {
    url: cleanUrl,
    col: colName,
    docId,
    createdAt: new Date().toISOString(),
  });
  return `__rtdb_media__:payment_proof_media:${mediaKey}:url`;
}

export async function fetchDeferredMediaDirect(mediaToken: string): Promise<string> {
  const trimmed = String(mediaToken || '').trim();
  if (!trimmed.startsWith('__rtdb_media__:')) return trimmed;

  const rest = trimmed.slice('__rtdb_media__:'.length);
  const firstColon = rest.indexOf(':');
  const lastColon = rest.lastIndexOf(':');
  if (firstColon <= 0 || lastColon <= firstColon) {
    throw new Error('Invalid deferred payment screenshot reference.');
  }

  const colName = rest.slice(0, firstColon);
  const docId = rest.slice(firstColon + 1, lastColon);
  const fieldName = rest.slice(lastColon + 1);

  const matched = await findRtdbDocByIdOrFallbackDirect(colName, docId);
  if (!matched) {
    throw new Error('Payment screenshot record was not found in Firebase RTDB.');
  }

  const doc = matched.data;
  const resolved =
    (typeof doc[fieldName] === 'string' && doc[fieldName]) ||
    (typeof doc.url === 'string' && doc.url) ||
    (typeof doc.screenshotUrl === 'string' && doc.screenshotUrl) ||
    (typeof doc.paymentProofUrl === 'string' && doc.paymentProofUrl) ||
    (typeof doc.screenshot === 'string' && doc.screenshot) ||
    (typeof doc.imageUrl === 'string' && doc.imageUrl) ||
    (typeof doc.proofUrl === 'string' && doc.proofUrl) ||
    (typeof doc.dataUrl === 'string' && doc.dataUrl) ||
    '';

  if (!resolved) {
    throw new Error('Payment screenshot image data is unavailable.');
  }
  const str = String(resolved);
  if (str.startsWith('__rtdb_media__:') && str !== trimmed) {
    return fetchDeferredMediaDirect(str);
  }
  if (str.startsWith('__rtdb_media__:')) {
    throw new Error('Payment screenshot image data is unavailable.');
  }
  return str;
}

export async function readMergedSettingsDirect(
  options?: { timeoutMs?: number; signal?: AbortSignal }
): Promise<Record<string, unknown> | null> {
  const [settingsRaw, appSettingsRaw] = await Promise.all([
    rtdbClientGet<Record<string, unknown>>('settings', options),
    rtdbClientGet<Record<string, unknown>>('app_settings', options),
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

export async function writeMergedSettingsDirect(
  method: 'PUT' | 'PATCH',
  payload: unknown,
  subKey?: string
): Promise<void> {
  if (subKey) {
    const cleanSubKey = safeDocId(subKey);
    if (
      method === 'PATCH' &&
      payload &&
      typeof payload === 'object' &&
      !Array.isArray(payload)
    ) {
      await rtdbClientPatch(`app_settings/${cleanSubKey}`, payload as Record<string, unknown>);
      if (SETTINGS_MIRROR_KEYS.has(cleanSubKey)) {
        await rtdbClientPatch(`settings/${cleanSubKey}`, payload as Record<string, unknown>).catch(() => null);
      }
    } else {
      await rtdbClientPut(`app_settings/${cleanSubKey}`, payload ?? null);
      if (SETTINGS_MIRROR_KEYS.has(cleanSubKey)) {
        await rtdbClientPut(`settings/${cleanSubKey}`, payload ?? null).catch(() => null);
      }
    }
    return;
  }

  const obj = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
  if (method === 'PUT') {
    await rtdbClientPut('app_settings', obj);
  } else {
    await rtdbClientPatch('app_settings', obj);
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

export async function readAllBalanceRecordsDirect(
  options?: { timeoutMs?: number; signal?: AbortSignal }
): Promise<Record<string, Record<string, unknown>>> {
  const [snakeNode, camelNode] = await Promise.all([
    rtdbClientGet<unknown>('balance_records', options),
    rtdbClientGet<unknown>('balanceRecords', options),
  ]);
  const out: Record<string, Record<string, unknown>> = {};
  flattenBalanceNode(camelNode, out);
  flattenBalanceNode(snakeNode, out);
  return out;
}

export async function readBalanceRecordsForPhoneDirect(
  rawPhone: string,
  options?: { timeoutMs?: number; signal?: AbortSignal }
): Promise<Record<string, Record<string, unknown>>> {
  const variants = buildPhoneVariants(rawPhone);
  if (variants.length === 0) return {};

  const results = await Promise.all(
    variants.flatMap((v) => [
      rtdbClientGet<Record<string, unknown>>(`balanceRecords/${v}`, options)
        .then((data) => ({ phoneKey: v, order: 0, data }))
        .catch(() => ({ phoneKey: v, order: 0, data: null })),
      rtdbClientGet<Record<string, unknown>>(`balance_records/${v}`, options)
        .then((data) => ({ phoneKey: v, order: 1, data }))
        .catch(() => ({ phoneKey: v, order: 1, data: null })),
    ])
  );

  const out: Record<string, Record<string, unknown>> = {};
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

export async function writeBalanceRecordForPhoneDirect(
  rawPhone: string,
  recId: string,
  method: 'PUT' | 'PATCH',
  payload: Record<string, unknown>
): Promise<void> {
  const cleanPhone = safeDocId(rawPhone);
  const cleanRecId = safeDocId(recId);
  const variants = buildPhoneVariants(cleanPhone).filter((v) => v !== cleanPhone);

  let targetKey = cleanPhone;
  if (variants.length > 0) {
    const directProbe = await rtdbClientShallow(`balance_records/${cleanPhone}`).catch(() => null);
    if (!directProbe) {
      const altProbes = await Promise.all(
        variants.map(async (v) => ({
          variant: v,
          hit: await rtdbClientShallow(`balance_records/${v}`).catch(() => null),
        }))
      );
      const matched = altProbes.find((p) => p.hit);
      if (matched) targetKey = matched.variant;
    }
  }

  if (method === 'PUT') {
    await rtdbClientPut(`balance_records/${targetKey}/${cleanRecId}`, {
      ...payload,
      id: typeof payload.id === 'string' && payload.id ? payload.id : cleanRecId,
      userPhone:
        typeof payload.userPhone === 'string' && payload.userPhone
          ? payload.userPhone
          : cleanPhone,
    });
  } else {
    await rtdbClientPatch(`balance_records/${targetKey}/${cleanRecId}`, payload);
  }
}

export async function findRtdbDocByIdOrFallbackDirect(
  colName: string,
  docId: string,
  options?: { timeoutMs?: number; signal?: AbortSignal }
): Promise<{ colName: string; key: string; data: Record<string, unknown> } | null> {
  const candidates = [colName, ...(DUAL_COLLECTION_FALLBACKS[colName] || [])];

  for (const candidateCol of candidates) {
    if (candidateCol === 'users' || candidateCol === 'deleted_users') {
      const directFirst = await rtdbClientGet<unknown>(`${candidateCol}/${docId}`, options);
      const directNorm = normalizeRtdbDoc(directFirst, docId);
      if (directNorm) return { colName: candidateCol, key: docId, data: directNorm };

      const variants = buildPhoneVariants(docId).filter((v) => v !== docId);
      if (variants.length > 0) {
        const variantResults = await Promise.all(
          variants.map(async (variant) => {
            const raw = await rtdbClientGet<unknown>(`${candidateCol}/${variant}`, options).catch(
              () => null
            );
            return { variant, norm: normalizeRtdbDoc(raw, variant) };
          })
        );
        const found = variantResults.find((r) => r.norm !== null);
        if (found?.norm) return { colName: candidateCol, key: found.variant, data: found.norm };
      }
      continue;
    }

    const direct = await rtdbClientGet<unknown>(`${candidateCol}/${docId}`, options);
    const norm = normalizeRtdbDoc(direct, docId);
    if (norm) return { colName: candidateCol, key: docId, data: norm };
  }

  return null;
}

export async function checkDuplicateScreenshotDirect(
  keys: string[]
): Promise<{ matchedKey: string; record: Record<string, unknown> } | null> {
  const cleanKeys = keys
    .map((k) => String(k || '').trim())
    .filter((k) => k.length > 0 && !k.includes('/') && !k.includes('..'));
  if (cleanKeys.length === 0) return null;

  // Strictly direct key lookups in parallel (never scans the full screenshots collection)
  const checks = await Promise.all(
    cleanKeys.flatMap((k) => [
      rtdbClientGet<unknown>(`used_payment_screenshots/${k}`, { timeoutMs: 5_000 })
        .then((raw) => ({ key: k, norm: normalizeRtdbDoc(raw, k) }))
        .catch(() => ({ key: k, norm: null })),
      rtdbClientGet<unknown>(`payment_screenshots/${k}`, { timeoutMs: 5_000 })
        .then((raw) => ({ key: k, norm: normalizeRtdbDoc(raw, k) }))
        .catch(() => ({ key: k, norm: null })),
    ])
  );
  const hit = checks.find((c) => c.norm !== null);
  return hit?.norm ? { matchedKey: hit.key, record: hit.norm } : null;
}

export async function getClientRtdbDebugCounts(): Promise<{
  ok: boolean;
  status: number;
  code: string | null;
  endpoint: string;
  uriPresent: boolean;
  configured: boolean;
  previewFallback: boolean;
  mode: string;
  dbName: string;
  database: string;
  databaseUrl: string;
  prefix: string;
  collections: string[];
  counts: Record<string, number>;
  recordCounts: Record<string, number>;
  message: string;
  error: string | null;
}> {
  const baseUrl = getClientFirebaseDatabaseUrl();
  const endpoint = `${baseUrl}/.json?shallow=true`;
  try {
    const prefix = await resolveClientRtdbPrefix(false);
    const topNode = await rawClientRtdbFetch<Record<string, unknown> | null>(
      'GET',
      prefix || '',
      undefined,
      { shallow: true, timeoutMs: 6_000 }
    );
    const detected = topNode && typeof topNode === 'object' ? Object.keys(topNode).sort() : [];
    const targetCols = Array.from(new Set([...CLIENT_RTDB_COLLECTIONS, ...detected]));

    const counts: Record<string, number> = {};
    await Promise.all(
      targetCols.map(async (col) => {
        if (!detected.includes(col)) {
          counts[col] = 0;
          return;
        }
        const shallow = await rtdbClientShallow(col, 6_000).catch(() => null);
        counts[col] = shallow && typeof shallow === 'object' ? Object.keys(shallow).length : 0;
      })
    );

    return {
      ok: true,
      status: 200,
      code: null,
      endpoint,
      uriPresent: true,
      configured: true,
      previewFallback: false,
      mode: 'firebase-rtdb',
      dbName: baseUrl,
      database: baseUrl,
      databaseUrl: baseUrl,
      prefix,
      collections: detected,
      counts,
      recordCounts: counts,
      message: 'Connected directly to Firebase Realtime Database.',
      error: null,
    };
  } catch (err) {
    const status = err instanceof ClientRtdbError ? err.status : 0;
    const code = err instanceof ClientRtdbError ? err.code : 'NETWORK_ERROR';
    const message = err instanceof Error ? err.message : 'Unable to reach Firebase RTDB.';
    return {
      ok: false,
      status,
      code,
      endpoint,
      uriPresent: Boolean(baseUrl),
      configured: false,
      previewFallback: false,
      mode: 'firebase-rtdb',
      dbName: baseUrl,
      database: baseUrl,
      databaseUrl: baseUrl,
      prefix: getCachedClientRtdbPrefix(),
      collections: [],
      counts: {},
      recordCounts: {},
      message,
      error: message,
    };
  }
}
