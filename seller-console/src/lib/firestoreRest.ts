// Tiny Firestore REST client for the seller console.
//
// The console signs in with the seller's own Google account (OAuth token with
// the datastore scope). The seller owns every school's Firebase project, so
// these requests act as the project owner: they can write license/current,
// which the website and apps are not allowed to touch (firestore.rules).

export type Json = null | boolean | number | string | Date | Json[] | { [key: string]: Json };

type FsValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { stringValue: string }
  | { timestampValue: string }
  | { arrayValue: { values?: FsValue[] } }
  | { mapValue: { fields?: Record<string, FsValue> } }
  | { referenceValue: string }
  | { geoPointValue: { latitude: number; longitude: number } }
  | { bytesValue: string };

export function encodeValue(v: Json | undefined): FsValue {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encodeValue) } };
  return { mapValue: { fields: encodeFields(v) } };
}

export function encodeFields(obj: Record<string, Json | undefined>): Record<string, FsValue> {
  const out: Record<string, FsValue> = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) out[k] = encodeValue(v);
  return out;
}

export function decodeValue(v: FsValue): Json {
  if ("nullValue" in v) return null;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("stringValue" in v) return v.stringValue;
  if ("timestampValue" in v) return new Date(v.timestampValue);
  if ("arrayValue" in v) return (v.arrayValue.values ?? []).map(decodeValue);
  if ("mapValue" in v) return decodeFields(v.mapValue.fields ?? {});
  if ("referenceValue" in v) return v.referenceValue;
  if ("geoPointValue" in v) return { lat: v.geoPointValue.latitude, lng: v.geoPointValue.longitude };
  if ("bytesValue" in v) return v.bytesValue;
  return null;
}

export function decodeFields(fields: Record<string, FsValue>): Record<string, Json> {
  const out: Record<string, Json> = {};
  for (const [k, v] of Object.entries(fields)) out[k] = decodeValue(v);
  return out;
}

export interface FsDoc {
  id: string;
  data: Record<string, Json>;
}

export class RestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Turns Google API errors into sentences the seller can act on. */
async function failure(res: Response, what: string): Promise<RestError> {
  let detail = "";
  try {
    const body = await res.json();
    detail = body?.error?.message ?? "";
  } catch {
    /* not JSON */
  }
  if (res.status === 401) return new RestError("Your Google sign-in has expired. Please sign in again.", 401);
  if (res.status === 403) {
    return new RestError(
      `No permission to ${what}. Make sure you signed in with the Google account that owns this Firebase project. ${detail}`.trim(),
      403,
    );
  }
  return new RestError(`Could not ${what} (${res.status}). ${detail}`.trim(), res.status);
}

export class FirestoreRest {
  private readonly base: string;

  constructor(
    readonly projectId: string,
    private readonly token: () => string,
    private readonly fetcher: typeof fetch = (...a) => fetch(...a),
  ) {
    this.base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
  }

  private headers(): HeadersInit {
    return { Authorization: `Bearer ${this.token()}`, "Content-Type": "application/json" };
  }

  /** Document or null when it does not exist. `path` like "license/current". */
  async getDoc(path: string): Promise<FsDoc | null> {
    const res = await this.fetcher(`${this.base}/${path}`, { headers: this.headers() });
    if (res.status === 404) return null;
    if (!res.ok) throw await failure(res, `read ${path} in ${this.projectId}`);
    const body = await res.json();
    return { id: path.split("/").pop()!, data: decodeFields(body.fields ?? {}) };
  }

  /** Create or update only the given fields (others are left as they are). */
  async setFields(path: string, data: Record<string, Json | undefined>): Promise<void> {
    const fields = encodeFields(data);
    const mask = Object.keys(fields)
      .map((f) => `updateMask.fieldPaths=${encodeURIComponent(f)}`)
      .join("&");
    const res = await this.fetcher(`${this.base}/${path}?${mask}`, {
      method: "PATCH",
      headers: this.headers(),
      body: JSON.stringify({ fields }),
    });
    if (!res.ok) throw await failure(res, `save ${path} in ${this.projectId}`);
  }

  /** New document with an automatic id in `collectionPath`. */
  async addDoc(collectionPath: string, data: Record<string, Json | undefined>): Promise<string> {
    const res = await this.fetcher(`${this.base}/${collectionPath}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ fields: encodeFields(data) }),
    });
    if (!res.ok) throw await failure(res, `add to ${collectionPath} in ${this.projectId}`);
    const body = await res.json();
    return String(body.name).split("/").pop()!;
  }

  /**
   * Newest documents of a collection (or subcollection under `parentPath`),
   * ordered by one field. Single-field ordering needs no extra index.
   */
  async latest(collectionId: string, orderField: string, limit: number, parentPath = ""): Promise<FsDoc[]> {
    const url = parentPath ? `${this.base}/${parentPath}:runQuery` : `${this.base}:runQuery`;
    const res = await this.fetcher(url, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId }],
          orderBy: [{ field: { fieldPath: orderField }, direction: "DESCENDING" }],
          limit,
        },
      }),
    });
    if (!res.ok) throw await failure(res, `read ${collectionId} in ${this.projectId}`);
    const rows: { document?: { name: string; fields?: Record<string, FsValue> } }[] = await res.json();
    return rows
      .filter((r) => r.document)
      .map((r) => ({ id: r.document!.name.split("/").pop()!, data: decodeFields(r.document!.fields ?? {}) }));
  }

  /** Number of documents in a top-level collection (costs 1 read per 1000 docs). */
  async count(collectionId: string): Promise<number> {
    const res = await this.fetcher(`${this.base}:runAggregationQuery`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        structuredAggregationQuery: {
          structuredQuery: { from: [{ collectionId }] },
          aggregations: [{ alias: "n", count: {} }],
        },
      }),
    });
    if (!res.ok) throw await failure(res, `count ${collectionId} in ${this.projectId}`);
    const rows: { result?: { aggregateFields?: { n?: FsValue } } }[] = await res.json();
    const n = rows[0]?.result?.aggregateFields?.n;
    return n ? Number(decodeValue(n)) : 0;
  }
}
