// Shared push helpers for parent notifications (homework, academic calendar).
//
// Recipients are resolved with the fewest reads possible:
//  - by class(es): an equality / `in` query on students, then ONE batched read
//    of just those parents;
//  - everyone: one read of the parents collection (no students needed).
// Tokens of uninstalled apps are removed from the parent that held them.

import { FieldValue, getFirestore, type DocumentReference, type DocumentSnapshot } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { logger } from "firebase-functions";

const STUDENTS = "students";
const PARENTS = "parents";
const MULTICAST_LIMIT = 500;
const IN_QUERY_LIMIT = 30;
const INVALID_TOKEN_CODES = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
]);

/** token → the parent document it is stored on */
export type TokenMap = Map<string, DocumentReference>;

const str = (v: unknown) => (v == null ? "" : String(v).trim());

function addTokens(doc: DocumentSnapshot, into: TokenMap) {
  const list = doc.get("fcmTokens");
  for (const t of Array.isArray(list) ? list : []) if (typeof t === "string" && t.trim()) into.set(t.trim(), doc.ref);
  const single = doc.get("fcmToken");
  if (typeof single === "string" && single.trim()) into.set(single.trim(), doc.ref);
}

export async function tokensForParentIds(parentIds: Set<string>): Promise<TokenMap> {
  const db = getFirestore();
  const tokens: TokenMap = new Map();
  if (parentIds.size === 0) return tokens;

  const ids = [...parentIds];
  const parents = await db.getAll(...ids.map((id) => db.collection(PARENTS).doc(id)));
  const missing: string[] = [];
  parents.forEach((p, i) => (p.exists ? addTokens(p, tokens) : missing.push(ids[i])));

  // Older parent records not keyed by their id: same fallback as the fee push.
  for (const id of missing) {
    const snap = await db.collection(PARENTS).where("parentId", "==", id).limit(2).get();
    snap.docs.forEach((d) => addTokens(d, tokens));
  }
  return tokens;
}

export function parentIdsOf(students: DocumentSnapshot[], into = new Set<string>()) {
  students.forEach((s) => {
    const id = str(s.get("parentId") || s.get("parentID"));
    if (id) into.add(id);
  });
  return into;
}

/** Parents of one class-section. */
export async function sectionParentTokens(className: string, section: string): Promise<TokenMap> {
  const students = await getFirestore().collection(STUDENTS)
    .where("classApplyingFor", "==", className)
    .where("section", "==", section)
    .get();
  return tokensForParentIds(parentIdsOf(students.docs));
}

/** Parents of any of these classes (all sections). */
export async function classesParentTokens(classes: string[]): Promise<TokenMap> {
  const db = getFirestore();
  const ids = new Set<string>();
  for (let i = 0; i < classes.length; i += IN_QUERY_LIMIT) {
    const snap = await db.collection(STUDENTS).where("classApplyingFor", "in", classes.slice(i, i + IN_QUERY_LIMIT)).get();
    parentIdsOf(snap.docs, ids);
  }
  return tokensForParentIds(ids);
}

/** Staff devices (teachers, principal) by role. Returns their ids and tokens. */
export async function staffTokens(roles: string[]): Promise<{ ids: string[]; tokens: TokenMap }> {
  const snap = await getFirestore().collection("staff").where("role", "in", roles.slice(0, IN_QUERY_LIMIT)).get();
  const active = snap.docs.filter((d) => d.get("isActive") !== false);
  const tokens: TokenMap = new Map();
  active.forEach((d) => addTokens(d, tokens));
  return { ids: active.map((d) => d.id), tokens };
}

/** Every parent with the app. */
export async function allParentTokens(): Promise<TokenMap> {
  const tokens: TokenMap = new Map();
  const snap = await getFirestore().collection(PARENTS).get();
  snap.docs.forEach((d) => addTokens(d, tokens));
  return tokens;
}

export interface PushMessage {
  title: string;
  body: string;
  data: Record<string, string>;
  channelId: string;
  /** Android replaces an earlier notification with the same tag. */
  tag?: string;
}

/** Sends one message to every token; returns delivery counts. */
export async function pushToTokens(tokens: TokenMap, msg: PushMessage) {
  const tokenList = [...tokens.keys()];
  const stale = new Map<DocumentReference, string[]>();
  let sent = 0;
  let failed = 0;

  for (let i = 0; i < tokenList.length; i += MULTICAST_LIMIT) {
    const chunk = tokenList.slice(i, i + MULTICAST_LIMIT);
    const result = await getMessaging().sendEachForMulticast({
      tokens: chunk,
      notification: { title: msg.title, body: msg.body },
      data: { ...msg.data, title: msg.title, body: msg.body },
      android: {
        priority: "high",
        notification: { channelId: msg.channelId, defaultSound: true, ...(msg.tag ? { tag: msg.tag } : {}) },
      },
      apns: { payload: { aps: { sound: "default" } } },
    });
    sent += result.successCount;
    failed += result.failureCount;
    result.responses.forEach((r, j) => {
      if (!r.success && r.error && INVALID_TOKEN_CODES.has(r.error.code)) {
        const ref = tokens.get(chunk[j])!;
        stale.set(ref, [...(stale.get(ref) ?? []), chunk[j]]);
      }
    });
  }

  for (const [ref, list] of stale) {
    await ref.update({ fcmTokens: FieldValue.arrayRemove(...list) }).catch((e) =>
      logger.warn("pushToTokens: couldn't remove stale tokens", { error: String(e) }),
    );
  }
  return { sent, failed, devices: tokenList.length };
}
