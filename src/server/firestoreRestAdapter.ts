import crypto from 'crypto';

export interface RestWhereFilter {
  field: string;
  op: string;
  value: any;
}

export interface FirestoreRestOptions {
  projectId: string;
  databaseId: string;
  idToken: string;
  apiKey?: string;
  fetcher?: typeof fetch;
  /** Timeout per HTTP call to Firestore REST API (default 15_000 ms). */
  requestTimeoutMs?: number;
  /** Maximum total wall-clock budget for paginated getDocs collection scans (default 25_000 ms). */
  maxScanTimeoutMs?: number;
}

const VALID_COLLECTION_RE = /^[A-Za-z0-9_-]+$/;

function assertValidCollection(collectionName: string): string {
  if (!collectionName || !VALID_COLLECTION_RE.test(collectionName)) {
    throw new Error(`Nombre de colección inválido: ${collectionName}`);
  }
  return collectionName;
}

function assertValidDocId(docId: string): string {
  if (!docId || docId.includes('/') || docId === '.' || docId === '..') {
    throw new Error(`ID de documento inválido: ${docId}`);
  }
  return docId;
}

function formatFieldPathForMask(fieldPath: string): string {
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(fieldPath)) {
    return fieldPath;
  }
  return `\`${fieldPath.replace(/`/g, '\\`')}\``;
}

function isServerTimestampSentinel(val: any): boolean {
  if (!val || typeof val !== 'object') return false;
  return (
    val._methodName === 'serverTimestamp' ||
    val._methodName === 'FieldValue.serverTimestamp' ||
    val.constructor?.name === 'ServerTimestampTransform' ||
    val.constructor?.name === 'FieldValue'
  );
}

export function encodeFirestoreValue(val: any): any {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (val instanceof Date) {
    return { timestampValue: val.toISOString() };
  }
  if (isServerTimestampSentinel(val)) {
    return { timestampValue: new Date().toISOString() };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (Number.isInteger(val) && Number.isSafeInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.filter((item) => item !== undefined).map((item) => encodeFirestoreValue(item)),
      },
    };
  }
  if (typeof val === 'object') {
    return {
      mapValue: {
        fields: encodeFirestoreFields(val),
      },
    };
  }
  return { stringValue: String(val) };
}

export function encodeFirestoreFields(obj: Record<string, any>): Record<string, any> {
  const fields: Record<string, any> = {};
  if (!obj || typeof obj !== 'object') return fields;
  for (const [key, val] of Object.entries(obj)) {
    if (val === undefined) continue;
    fields[key] = encodeFirestoreValue(val);
  }
  return fields;
}

export function decodeFirestoreValue(val: any): any {
  if (!val || typeof val !== 'object') return val;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('stringValue' in val) return String(val.stringValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('referenceValue' in val) return String(val.referenceValue);
  if ('arrayValue' in val) {
    const arr = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return arr.map((item: any) => decodeFirestoreValue(item));
  }
  if ('mapValue' in val) {
    return decodeFirestoreFields(val.mapValue?.fields || {});
  }
  if ('geoPointValue' in val) {
    return val.geoPointValue;
  }
  return undefined;
}

export function decodeFirestoreFields(fields?: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  if (!fields || typeof fields !== 'object') return out;
  for (const [key, val] of Object.entries(fields)) {
    out[key] = decodeFirestoreValue(val);
  }
  return out;
}

function docIdFromName(name: string): string {
  const parts = String(name || '').split('/');
  return parts[parts.length - 1] || '';
}

function buildStructuredFilter(filter: RestWhereFilter): any {
  const fieldRef = { fieldPath: filter.field };
  if (filter.value === null) {
    return {
      unaryFilter: {
        field: fieldRef,
        op: filter.op === '!=' ? 'IS_NOT_NULL' : 'IS_NULL',
      },
    };
  }
  if (typeof filter.value === 'number' && Number.isNaN(filter.value)) {
    return {
      unaryFilter: {
        field: fieldRef,
        op: filter.op === '!=' ? 'IS_NOT_NAN' : 'IS_NAN',
      },
    };
  }
  const opMap: Record<string, string> = {
    '==': 'EQUAL',
    '!=': 'NOT_EQUAL',
    '<': 'LESS_THAN',
    '<=': 'LESS_THAN_OR_EQUAL',
    '>': 'GREATER_THAN',
    '>=': 'GREATER_THAN_OR_EQUAL',
    'in': 'IN',
    'not-in': 'NOT_IN',
    'array-contains': 'ARRAY_CONTAINS',
    'array-contains-any': 'ARRAY_CONTAINS_ANY',
  };
  return {
    fieldFilter: {
      field: fieldRef,
      op: opMap[filter.op] || 'EQUAL',
      value: encodeFirestoreValue(filter.value),
    },
  };
}

export function createFirestoreRestClient(options: FirestoreRestOptions) {
  const { projectId, databaseId, idToken, apiKey } = options;
  const fetcher = options.fetcher || globalThis.fetch;
  const requestTimeoutMs =
    typeof options.requestTimeoutMs === 'number' && options.requestTimeoutMs > 0
      ? options.requestTimeoutMs
      : 15_000;
  const maxScanTimeoutMs =
    typeof options.maxScanTimeoutMs === 'number' && options.maxScanTimeoutMs > 0
      ? options.maxScanTimeoutMs
      : 25_000;
  const encodedProject = encodeURIComponent(projectId);
  const encodedDb = encodeURIComponent(databaseId);
  const dbPath = `projects/${encodedProject}/databases/${encodedDb}`;
  const docsBaseUrl = `https://firestore.googleapis.com/v1/${dbPath}/documents`;

  const baseHeaders: Record<string, string> = {
    Authorization: `Bearer ${idToken}`,
    'google-cloud-resource-prefix': dbPath,
    'x-goog-request-params': `project_id=${encodedProject}&database_id=${encodedDb}`,
    ...(apiKey ? { 'x-goog-api-key': apiKey } : {}),
  };

  function createTimeoutError(ms: number, opLabel: string) {
    const err: any = new Error(`Firestore REST timeout (${ms} ms) en ${opLabel}`);
    err.status = 504;
    err.code = 'DEADLINE_EXCEEDED';
    return err;
  }

  async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number, opLabel: string): Promise<Response> {
    const effectiveMs = Math.max(1, timeoutMs);
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, effectiveMs);
    try {
      return await fetcher(url, {
        ...init,
        signal: init.signal || controller.signal,
      });
    } catch (err: any) {
      if (timedOut || err?.name === 'AbortError') {
        throw createTimeoutError(effectiveMs, opLabel);
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async function requestJson(url: string, init: RequestInit = {}, timeoutOverrideMs?: number, opLabel = 'request') {
    const res = await fetchWithTimeout(
      url,
      {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          ...baseHeaders,
          ...(init.headers || {}),
        },
      },
      timeoutOverrideMs ?? requestTimeoutMs,
      opLabel
    );
    const text = await res.text();
    let json: any = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = {};
    }
    if (!res.ok) {
      const msg = json?.error?.message || `Firestore REST error HTTP ${res.status}`;
      const err: any = new Error(msg);
      err.status = res.status;
      err.code = json?.error?.status;
      throw err;
    }
    return json;
  }

  async function getDoc(collectionName: string, docId: string) {
    const col = assertValidCollection(collectionName);
    const id = assertValidDocId(docId);
    const url = `${docsBaseUrl}/${col}/${encodeURIComponent(id)}`;
    const res = await fetchWithTimeout(
      url,
      {
        method: 'GET',
        headers: {
          ...baseHeaders,
        },
      },
      requestTimeoutMs,
      `getDoc(${col}/${id})`
    );
    if (res.status === 404) {
      return { exists: false, id, data: () => undefined };
    }
    const text = await res.text();
    let json: any = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      json = {};
    }
    if (!res.ok) {
      const err: any = new Error(json?.error?.message || `Firestore REST getDoc error HTTP ${res.status}`);
      err.status = res.status;
      err.code = json?.error?.status;
      throw err;
    }
    const decoded = decodeFirestoreFields(json.fields);
    return {
      exists: true,
      id: docIdFromName(json.name) || id,
      data: () => ({ ...decoded }),
    };
  }

  async function getDocs(collectionName: string, whereFilters?: RestWhereFilter[], selectFields?: string[]) {
    const col = assertValidCollection(collectionName);
    const fieldsToSelect = Array.isArray(selectFields)
      ? selectFields.map((f) => String(f || '').trim()).filter(Boolean)
      : [];

    if (whereFilters && whereFilters.length > 0) {
      const whereClause =
        whereFilters.length === 1
          ? buildStructuredFilter(whereFilters[0])
          : {
              compositeFilter: {
                op: 'AND',
                filters: whereFilters.map(buildStructuredFilter),
              },
            };
      const structuredQuery: Record<string, any> = {
        from: [{ collectionId: col }],
        where: whereClause,
      };
      if (fieldsToSelect.length > 0) {
        structuredQuery.select = {
          fields: fieldsToSelect.map((fieldPath) => ({ fieldPath })),
        };
      }
      const rows = await requestJson(
        `${docsBaseUrl}:runQuery`,
        {
          method: 'POST',
          body: JSON.stringify({ structuredQuery }),
        },
        maxScanTimeoutMs,
        `runQuery(${col})`
      );
      const docs = (Array.isArray(rows) ? rows : [])
        .filter((row: any) => row && row.document)
        .map((row: any) => {
          const d = decodeFirestoreFields(row.document.fields);
          return {
            id: docIdFromName(row.document.name),
            data: () => ({ ...d }),
          };
        });
      return { docs };
    }

    const allDocs: Array<{ id: string; data: () => any }> = [];
    const scanDeadline = Date.now() + maxScanTimeoutMs;
    let pageToken: string | undefined;
    do {
      const remainingMs = scanDeadline - Date.now();
      if (remainingMs <= 0) {
        throw createTimeoutError(maxScanTimeoutMs, `getDocs(${col})`);
      }
      const qs = new URLSearchParams({ pageSize: '300' });
      if (pageToken) qs.set('pageToken', pageToken);
      for (const fieldPath of fieldsToSelect) {
        qs.append('mask.fieldPaths', fieldPath);
      }
      const json = await requestJson(
        `${docsBaseUrl}/${col}?${qs.toString()}`,
        { method: 'GET' },
        Math.min(requestTimeoutMs, remainingMs),
        `getDocs(${col})`
      );
      const documents = Array.isArray(json.documents) ? json.documents : [];
      for (const docItem of documents) {
        const d = decodeFirestoreFields(docItem.fields);
        allDocs.push({
          id: docIdFromName(docItem.name),
          data: () => ({ ...d }),
        });
      }
      pageToken = json.nextPageToken;
    } while (pageToken);

    return { docs: allDocs };
  }

  async function setDoc(
    collectionName: string,
    docId: string,
    data: Record<string, any>,
    opts: { merge?: boolean } = {}
  ) {
    const col = assertValidCollection(collectionName);
    const id = assertValidDocId(docId);
    const fields = encodeFirestoreFields(data || {});
    const fieldKeys = Object.keys(fields);
    if (opts.merge) {
      if (fieldKeys.length === 0) return;
      const qs = new URLSearchParams();
      for (const key of fieldKeys) {
        qs.append('updateMask.fieldPaths', formatFieldPathForMask(key));
      }
      await requestJson(`${docsBaseUrl}/${col}/${encodeURIComponent(id)}?${qs.toString()}`, {
        method: 'PATCH',
        body: JSON.stringify({ fields }),
      });
      return;
    }
    await requestJson(`${docsBaseUrl}/${col}/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ fields }),
    });
  }

  async function updateDoc(collectionName: string, docId: string, data: Record<string, any>) {
    const col = assertValidCollection(collectionName);
    const id = assertValidDocId(docId);
    const fields = encodeFirestoreFields(data || {});
    const fieldKeys = Object.keys(fields);
    if (fieldKeys.length === 0) return;
    const qs = new URLSearchParams();
    qs.set('currentDocument.exists', 'true');
    for (const key of fieldKeys) {
      qs.append('updateMask.fieldPaths', formatFieldPathForMask(key));
    }
    await requestJson(`${docsBaseUrl}/${col}/${encodeURIComponent(id)}?${qs.toString()}`, {
      method: 'PATCH',
      body: JSON.stringify({ fields }),
    });
  }

  async function addDoc(collectionName: string, data: Record<string, any>): Promise<string> {
    const col = assertValidCollection(collectionName);
    const fields = encodeFirestoreFields(data || {});
    const json = await requestJson(`${docsBaseUrl}/${col}`, {
      method: 'POST',
      body: JSON.stringify({ fields }),
    });
    return docIdFromName(json.name);
  }

  async function deleteDoc(collectionName: string, docId: string) {
    const col = assertValidCollection(collectionName);
    const id = assertValidDocId(docId);
    await requestJson(`${docsBaseUrl}/${col}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }

  async function commitWrites(writes: any[]) {
    if (!writes.length) return;
    await requestJson(`${docsBaseUrl}:commit`, {
      method: 'POST',
      body: JSON.stringify({ writes }),
    });
  }

  return {
    dbPath,
    getDoc,
    getDocs,
    setDoc,
    updateDoc,
    addDoc,
    deleteDoc,
    commitWrites,
  };
}

function generateAutoId(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.randomBytes(20);
  let out = '';
  for (let i = 0; i < 20; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

export function adaptarDbRest(options: FirestoreRestOptions) {
  const rest = createFirestoreRestClient(options);

  function makeDocRef(colName: string, docId?: string) {
    const col = assertValidCollection(colName);
    const id = assertValidDocId(docId || generateAutoId());
    const docName = `${rest.dbPath}/documents/${col}/${id}`;
    return {
      id,
      _col: col,
      _docName: docName,
      get: async () => rest.getDoc(col, id),
      set: (data: any, opts?: any) => rest.setDoc(col, id, data, opts || {}),
      update: (data: any) => rest.updateDoc(col, id, data),
      delete: () => rest.deleteDoc(col, id),
    };
  }

  function makeQuery(colName: string, filters: RestWhereFilter[] = []): any {
    const col = assertValidCollection(colName);
    return {
      _col: col,
      _filters: filters,
      where: (field: string, op: string, value: any) => makeQuery(col, [...filters, { field, op, value }]),
      get: async () => {
        const res = await rest.getDocs(col, filters);
        return {
          docs: res.docs.map((d) => ({
            id: d.id,
            exists: true,
            ref: makeDocRef(col, d.id),
            data: d.data,
          })),
          empty: res.docs.length === 0,
          size: res.docs.length,
        };
      },
    };
  }

  return {
    collection: (colName: string) => ({
      ...makeQuery(colName),
      doc: (id?: string) => makeDocRef(colName, id),
    }),
    runTransaction: async <T>(fn: (tx: any) => Promise<T>): Promise<T> => {
      const writes: any[] = [];
      const result = await fn({
        get: async (r: any) => (r._filters ? r.get() : r.get()),
        set: (r: any, data: any, opts?: { merge?: boolean }) => {
          const fields = encodeFirestoreFields(data || {});
          const write: any = {
            update: {
              name: r._docName,
              fields,
            },
          };
          if (opts?.merge) {
            const fieldPaths = Object.keys(fields).map(formatFieldPathForMask);
            if (fieldPaths.length > 0) {
              write.updateMask = { fieldPaths };
            }
          }
          writes.push(write);
        },
        update: (r: any, data: any) => {
          const fields = encodeFirestoreFields(data || {});
          const fieldPaths = Object.keys(fields).map(formatFieldPathForMask);
          if (fieldPaths.length === 0) return;
          writes.push({
            update: {
              name: r._docName,
              fields,
            },
            updateMask: { fieldPaths },
            currentDocument: { exists: true },
          });
        },
        delete: (r: any) => {
          writes.push({ delete: r._docName });
        },
      });
      await rest.commitWrites(writes);
      return result;
    },
  };
}
