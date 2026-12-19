// @vitest-environment node
// Who can read and change what (firestore.rules), against the Firestore emulator: the
// same queries the website and the app send, for every role and for people not signed in.
// Skipped in the normal test run. Run it with (one file at a time: the files share and
// clear one emulator, hence --no-file-parallelism):
//   node functions/node_modules/firebase-tools/lib/bin/firebase.js emulators:exec --only firestore --project demo-svv \
//     "node node_modules/vitest/vitest.mjs run --no-file-parallelism src/test/firestoreRules.emulator.test.ts"
import { beforeEach, describe, expect, it } from "vitest";
import { initializeApp } from "firebase/app";
import {
  addDoc, arrayRemove, collection, connectFirestoreEmulator, deleteDoc, deleteField, doc, getDoc, getDocs, initializeFirestore,
  limit, orderBy, query, runTransaction, serverTimestamp, setDoc, setLogLevel, updateDoc, where, type Firestore as ClientDb, type QueryConstraint,
} from "firebase/firestore";
import type { Firestore } from "firebase-admin/firestore";

const EMULATOR = process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT = "demo-svv";

/** Every collection the website, the app or the functions use. */
const OFFICE_FULL = [
  "students", "parents", "staff", "leavingStudents", "promotionBatches", "academicYears", "app_settings", "counters",
  "staff_attendance", "attendanceScans", "feeStructure", "feeBillCounters", "studentFeeAudit", "stockItems", "stockTransactions",
  "buses", "busStops", "routes", "busStopAssignments", "stopAlertGroups", "homeworks", "announcements", "academicCalendar",
  "parentFeedback", "adminUsers", "adminDevices",
];
const OFFICE_READ = ["feeBills", "feeBillNumbers", "feeBillAudit", "pinResetAudit", "dailyAttendance"];
const APP_ONLY = ["drivers", "users", "marks", "adminAlerts", "admin_notifications", "fuelBills", "serviceBills", "_connectivity_check"];
const SERVER_ONLY = ["feeReceipts", "feeBillOtps", "feeBillOtpRate", "feeBillNotices", "appCredentials", "appLoginGuard", "loginIpGuard", "pickupCodes", "pickupCodeGuard"];
const UNKNOWN = ["someNewCollection"];
const EVERYTHING = [...OFFICE_FULL, ...OFFICE_READ, ...APP_ONLY, ...SERVER_ONLY, ...UNKNOWN];

describe.skipIf(!EMULATOR)("firestore rules (emulator)", { timeout: 30_000 }, async () => {
  if (!EMULATOR) return;
  setLogLevel("silent"); // refused requests are expected here
  process.env.GCLOUD_PROJECT = PROJECT;
  const index = (await import("../../functions/lib/index.js")) as unknown as Record<string, { run: (r: unknown) => Promise<unknown> }>;
  const { getFirestore } = await import("../../functions/node_modules/firebase-admin/lib/esm/firestore/index.js");
  const admin = getFirestore() as unknown as Firestore;

  const client = (name: string, token?: Record<string, unknown>) => {
    const db = initializeFirestore(initializeApp({ projectId: PROJECT, apiKey: "demo-key" }, `rules-${name}`), { experimentalForceLongPolling: true });
    const [host, port] = EMULATOR.split(":");
    connectFirestoreEmulator(db, host, Number(port), token ? { mockUserToken: { sub: name, ...token } as never } : undefined);
    return db;
  };
  const signedOut = client("signed-out");
  const noClaims = client("no-claims", {}); // signed in to Firebase, but not by our sign-in functions
  const office = client("office", { role: "admin" });
  const staffAsAdmin = client("staff-admin", { role: "admin", kind: "staff", docId: "X1" });
  const parent = client("parent", { role: "parent", kind: "parents", docId: "SVVP9000000001", studentIds: ["s1"] });
  const oldTokenParent = client("old-parent", { role: "parent", kind: "parents", docId: "SVVP9000000001", studentIds: [] });
  const phoneParent = client("phone-parent", { role: "parent", kind: "parents", docId: "9000000001", studentIds: ["s1"] });
  const teacher = client("teacher", { role: "teacher", kind: "staff", docId: "T1" });
  const driver = client("driver", { role: "driver", kind: "staff", docId: "D1" });
  const oldDriver = client("old-driver", { role: "driver", kind: "drivers", docId: "9000000009" });
  const transport = client("transport", { role: "transport_admin", kind: "staff", docId: "TA1" });
  const APP = { parent, phoneParent, teacher, driver, oldDriver, transport };
  const STRANGERS = { signedOut, noClaims };

  const no = (p: Promise<unknown>, what = "") => expect(p, what).rejects.toThrow(/permission|false for|evaluation error|null value/i);
  const yes = <T,>(p: Promise<T>, what = "") => expect(p, what).resolves.not.toThrow();
  const find = async (db: ClientDb, col: string, ...c: QueryConstraint[]) => (await getDocs(query(collection(db, col), ...c))).docs.map((d) => d.id).sort();

  beforeEach(async () => {
    await fetch(`http://${EMULATOR}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
    const batch = admin.batch();
    const put = (path: string, data: Record<string, unknown>) => batch.set(admin.doc(path), data);
    for (const c of EVERYTHING) put(`${c}/seed`, { secret: true });
    put("license/current", { plan: "paid", paidUntil: "2099-12-31", paused: false });
    put("app_settings/school", { name: "Sample School" });
    put("app_settings/global", { parentTrackingEnabled: true });
    put("parents/SVVP9000000001", { phone: "9000000001", studentIds: ["s1", "gone"], role: "x" });
    put("parents/9000000001", { phone: "9000000001", studentIds: ["s1"] });
    put("parents/SVVP9000000002", { phone: "9000000002", studentIds: ["s2"] });
    put("students/s1", { registrationNumber: "s1", parentId: "9000000001", classApplyingFor: "VII", vanNumber: "BUS1" });
    put("students/s2", { registrationNumber: "s2", parentId: "9000000002", classApplyingFor: "VII" });
    put("students/s3", { registrationNumber: "s3", parentId: "" });
    put("students/s4", { registrationNumber: "s4", parentId: "SVVP9000000001" });
    put("staff/T1", { role: "teacher", name: "Teacher", phone: "9000000003", pin: "x", classes: ["VII"] });
    put("staff/T2", { role: "teacher", name: "Other teacher", phone: "9000000004" });
    put("staff/D1", { role: "driver", name: "Driver", phone: "9000000005", busId: "b1", assignedBusId: "b1" });
    put("staff/TA1", { role: "transport_admin", name: "Transport", phone: "9000000006" });
    put("drivers/9000000009", { name: "Old driver", phone: "9000000009", driverId: "9000000009" });
    put("buses/b1", { busNumber: "BUS1", driverId: "D1" });
    put("feeBills/bill1", { regNo: "s1", totalPaid: 100 });
    put("marks/m1", { studentId: "s1", className: "VII", section: "A", score: 5 });
    put("homeworks/h1", { className: "VII", section: "A" });
    put("announcements/all", { toAllParents: true, parentIds: [], staffIds: [] });
    put("announcements/mine", { toAllParents: false, parentIds: ["SVVP9000000001"], staffIds: [] });
    put("announcements/other", { toAllParents: false, parentIds: ["SVVP9000000002"], staffIds: ["T1"] });
    put("parentFeedback/f1", { parentId: "SVVP9000000001", status: "new" });
    put("parentFeedback/f2", { parentId: "SVVP9000000002", status: "new" });
    await batch.commit();
  });

  // ── Not signed in ────────────────────────────────────────────────────────────

  it("without our sign-in nobody can read, list, add, change or delete anything", async () => {
    await Promise.all(Object.entries(STRANGERS).flatMap(([who, db]) => EVERYTHING.flatMap((c) => [
      no(getDoc(doc(db, c, "seed")), `${who} get ${c}`),
      no(getDoc(doc(db, c, "missing")), `${who} get missing ${c}`),
      no(getDocs(collection(db, c)), `${who} list ${c}`),
      no(getDocs(query(collection(db, c), limit(1))), `${who} list one ${c}`),
      no(setDoc(doc(db, c, "new"), { a: 1 }), `${who} create ${c}`),
      no(updateDoc(doc(db, c, "seed"), { a: 1 }), `${who} update ${c}`),
      no(deleteDoc(doc(db, c, "seed")), `${who} delete ${c}`),
    ])));
    for (const db of [signedOut, noClaims]) {
      await no(getDoc(doc(db, "students", "s1")));
      await no(find(db, "students", where("parentId", "==", "9000000001")));
      await no(find(db, "staff", where("role", "==", "driver"), limit(1)));
      await no(setDoc(doc(db, "staff", "fake"), { role: "admin", pin: "123456" }));
    }
  });

  it("the login page and the app can read the school profile and the license before sign-in, not change them", async () => {
    expect((await getDoc(doc(signedOut, "app_settings", "school"))).data()).toEqual({ name: "Sample School" });
    expect((await getDoc(doc(signedOut, "license", "current"))).exists()).toBe(true);
    await no(getDoc(doc(signedOut, "app_settings", "global")));
    await no(setDoc(doc(signedOut, "app_settings", "school"), { name: "Hacked" }));
    for (const db of [signedOut, office, ...Object.values(APP)]) await no(updateDoc(doc(db, "license", "current"), { paused: false }));
  });

  it("the admission functions that return or save student data answer only the office", async () => {
    const call = (name: string, token: Record<string, unknown> | null, data: unknown) =>
      index[name].run({ data, auth: token ? { uid: "u", token } : undefined, rawRequest: { headers: {} } });
    const requests: [string, unknown][] = [
      ["getParentChildrenPublic", { fatherMobile: "9000000001" }],
      ["lookupParentPhotosPublic", { phone: "9000000001" }],
      ["registerStudentPublic", { student: { studentFullName: "New Child", fatherMobile: "9000000007", registrationNumber: "n1" } }],
    ];
    for (const [name, data] of requests) {
      for (const token of [null, { role: "parent", kind: "parents", docId: "SVVP9000000001" }, { role: "teacher", kind: "staff", docId: "T1" }]) {
        await expect(call(name, token, data), name).rejects.toThrow(/office use only/i);
      }
      await yes(call(name, { role: "admin" }, data), name);
    }
    expect((await admin.doc("students/n1").get()).get("studentFullName")).toBe("New Child");
  });

  // ── School office (website) ──────────────────────────────────────────────────

  it("the office keeps full access to its collections and only reads fee bills and history", async () => {
    await Promise.all(OFFICE_FULL.map(async (c) => {
      await yes(getDocs(collection(office, c)), `list ${c}`);
      await yes(setDoc(doc(office, c, "new"), { a: 1 }), `create ${c}`);
      await yes(updateDoc(doc(office, c, "new"), { a: 2 }), `update ${c}`);
      await yes(deleteDoc(doc(office, c, "new")), `delete ${c}`);
    }));
    await Promise.all(OFFICE_READ.map(async (c) => {
      await yes(getDocs(collection(office, c)), `list ${c}`);
      await no(updateDoc(doc(office, c, "seed"), { a: 1 }), `update ${c}`);
      await no(deleteDoc(doc(office, c, "seed")), `delete ${c}`);
    }));
    await yes(setDoc(doc(office, "feeBills", "new"), { totalPaid: 1 }));
    await yes(setDoc(doc(office, "feeBillNumbers", "new"), { billId: "new" }));
    for (const c of ["feeBillAudit", "pinResetAudit", "dailyAttendance", ...SERVER_ONLY, ...UNKNOWN]) {
      await no(setDoc(doc(office, c, "new"), { a: 1 }), `create ${c}`);
    }
    for (const c of [...SERVER_ONLY, ...UNKNOWN]) await no(getDoc(doc(office, c, "seed")), `get ${c}`);
  });

  it("website login: finding and registering this computer works right after sign-in", async () => {
    const mine = [where("adminEmail", "==", "office"), where("deviceId", "==", "dev1")];
    expect(await find(office, "adminDevices", ...mine)).toEqual([]);
    await addDoc(collection(office, "adminDevices"), { adminEmail: "office", deviceId: "dev1", isBlocked: false, createdAt: serverTimestamp() });
    expect(await find(office, "adminDevices", ...mine)).toHaveLength(1);
  });

  it("a staff record with the role 'admin' does not turn an app sign-in into the office", async () => {
    await no(getDocs(collection(staffAsAdmin, "parents")));
    await no(setDoc(doc(staffAsAdmin, "feeBills", "fake"), { totalPaid: 1 }));
    await no(setDoc(doc(staffAsAdmin, "students", "fake"), { a: 1 }));
  });

  // ── Parents ──────────────────────────────────────────────────────────────────

  it("a parent sees their own record and children, not other families", async () => {
    await yes(getDoc(doc(parent, "parents", "SVVP9000000001")));
    expect(await find(parent, "students", where("parentId", "==", "SVVP9000000001"))).toEqual(["s4"]);
    expect(await find(phoneParent, "students", where("parentId", "==", "9000000001"))).toEqual(["s1"]);
    expect((await getDoc(doc(parent, "students", "s1"))).exists()).toBe(true);
    // Also with a token from before the children lookup by phone, or a child added later.
    expect((await getDoc(doc(oldTokenParent, "students", "s1"))).exists()).toBe(true);
    // A child's old id in the parent record: "not there", not an error.
    expect((await getDoc(doc(parent, "students", "gone"))).exists()).toBe(false);

    for (const db of [parent, oldTokenParent, phoneParent]) {
      await no(getDoc(doc(db, "students", "s2")));
      await no(getDoc(doc(db, "students", "s3"))); // no parent saved
      await no(getDocs(collection(db, "students")));
      await no(find(db, "students", where("parentId", "==", "9000000002")));
      await no(getDoc(doc(db, "parents", "SVVP9000000002")));
      await no(getDocs(collection(db, "parents")));
      await no(find(db, "parents", where("phone", "==", "9000000002"), limit(10)));
      await no(updateDoc(doc(db, "students", "s1"), { finalFee: 0 }));
    }
  });

  it("a parent's app can look up, push-register and sign out its own record, and change nothing else in it", async () => {
    for (const [db, id] of [[parent, "SVVP9000000001"], [phoneParent, "9000000001"]] as const) {
      for (const field of ["id", "parentId", "parentID", "parentIdNumber", "userId", "phone"]) {
        await yes(find(db, "parents", where(field, "==", id), limit(10)), field);
      }
      const ref = doc(db, "parents", id);
      await yes(setDoc(ref, { activeDeviceId: "d", activeSessionNonce: "n", activeSessionRole: "parent", activeSessionUpdatedAt: serverTimestamp() }, { merge: true }));
      await yes(setDoc(ref, { fcmToken: "t", fcmTokens: ["t"], fcmTokenUpdatedAt: serverTimestamp() }, { merge: true }));
      await yes(setDoc(ref, { selectedAlertStopIds: ["1"], alertStopIds: ["1"], alertBusId: "b1", alertUpdatedAt: serverTimestamp() }, { merge: true }));
      await yes(updateDoc(ref, { fcmToken: deleteField(), fcmTokens: arrayRemove("t") }));
      await yes(runTransaction(db, async (tx) => {
        await tx.get(ref);
        tx.set(ref, { activeDeviceId: deleteField(), activeSessionNonce: deleteField(), activeSessionUpdatedAt: serverTimestamp() }, { merge: true });
      }));
      for (const change of [{ studentIds: ["s2"] }, { phone: "9000000002" }, { pin: "1" }, { role: "admin" }, { fcmToken: "t", studentIds: ["s2"] }]) {
        await no(updateDoc(ref, change), JSON.stringify(change));
      }
      await no(deleteDoc(ref));
    }
    // The parent's second record (found by phone) is updated together with the first.
    expect(await find(phoneParent, "parents", where("phone", "==", "9000000001"), limit(10))).toEqual(["9000000001", "SVVP9000000001"]);
    await yes(setDoc(doc(phoneParent, "parents", "SVVP9000000001"), { fcmToken: "t" }, { merge: true }));
    await no(setDoc(doc(parent, "parents", "SVVP9000000002"), { fcmToken: "t" }, { merge: true }));
  });

  it("a parent's screens work: fees, marks, homework, calendar, notices, messages, bus", async () => {
    expect(await find(parent, "feeBills", where("regNo", "==", "s1"))).toEqual(["bill1"]);
    expect(await find(parent, "marks", where("studentId", "==", "s1"))).toEqual(["m1"]);
    expect(await find(parent, "homeworks", where("className", "==", "VII"), where("section", "==", "A"))).toEqual(["h1"]);
    await yes(getDoc(doc(parent, "academicCalendar", "2026-27")));
    await yes(getDoc(doc(parent, "app_settings", "global")));
    expect(await find(parent, "announcements", where("parentIds", "array-contains", "SVVP9000000001"))).toEqual(["mine"]);
    expect(await find(parent, "announcements", where("toAllParents", "==", true))).toEqual(["all"]);
    await no(getDocs(collection(parent, "announcements")));
    expect(await find(parent, "parentFeedback", where("parentId", "==", "SVVP9000000001"))).toEqual(["f1"]);
    await no(find(parent, "parentFeedback", where("parentId", "==", "SVVP9000000002")));
    await yes(addDoc(collection(parent, "parentFeedback"), { parentId: "SVVP9000000001", status: "new", message: "Hi", createdAt: serverTimestamp() }));
    await no(addDoc(collection(parent, "parentFeedback"), { parentId: "SVVP9000000002", status: "new", message: "Hi" }));
    // Bus tracking: the bus, its route and stops, and the driver.
    expect(await find(parent, "buses", where("busNumber", "==", "BUS1"), limit(1))).toEqual(["b1"]);
    for (const c of ["buses", "busStops", "routes", "busStopAssignments"]) await yes(getDocs(collection(parent, c)), c);
    // The driver, as findBusDriver (bus_driver_lookup.dart) asks for it. Without the role it is refused.
    for (const [f, v] of [["assignedBusId", "b1"], ["busId", "b1"], ["phone", "9000000005"]]) {
      expect(await find(parent, "staff", where("role", "==", "driver"), where(f, "==", v), limit(1)), f).toEqual(["D1"]);
      await no(find(parent, "staff", where(f, "==", v), limit(1)), f);
    }
  });

  it("a parent can't read staff, scans, stock, or write school data", async () => {
    for (const c of ["staff", "drivers", "users", "attendanceScans", "adminAlerts", "fuelBills", "pickups", "stockItems", "feeStructure",
      "feeBillNumbers", "feeBillAudit", "dailyAttendance", "leavingStudents", "adminDevices"]) {
      await no(getDocs(collection(parent, c)), c);
    }
    await no(getDoc(doc(parent, "staff", "T1")));
    await no(getDoc(doc(parent, "staff", "D1")));
    await no(find(parent, "staff", where("role", "==", "driver"))); // the whole list
    for (const c of ["feeBills", "marks", "homeworks", "announcements", "buses", "routes", "attendanceScans", "adminAlerts", "academicCalendar"]) {
      await no(setDoc(doc(parent, c, "new"), { a: 1 }), c);
    }
  });

  // ── Pickups ──────────────────────────────────────────────────────────────────

  it("the office records card pickups, but can't claim a passcode was used or change a saved pickup", async () => {
    const pickup = { parentIdNumber: "SVVP0001", students: [], createdAt: new Date() };
    await yes(addDoc(collection(office, "pickups"), pickup)); // the website before this feature
    const card = await addDoc(collection(office, "pickups"), { ...pickup, verifiedBy: "card" });
    await yes(find(office, "pickups", where("createdAt", ">=", new Date(0)), orderBy("createdAt", "desc")));
    await no(addDoc(collection(office, "pickups"), { ...pickup, verifiedBy: "passcode" }));
    await no(updateDoc(card, { verifiedBy: "passcode" }));
    await no(deleteDoc(card));
    for (const [who, db] of Object.entries({ ...APP, ...STRANGERS, staffAsAdmin })) {
      await no(addDoc(collection(db, "pickups"), { ...pickup, verifiedBy: "card" }), who);
    }
  });

  // ── Teachers ─────────────────────────────────────────────────────────────────

  it("a teacher sees the class and own record, enters marks, and nothing about fees, parents or other staff", async () => {
    expect(await find(teacher, "students", where("classApplyingFor", "in", ["VII"]))).toEqual(["s1", "s2"]);
    await yes(getDoc(doc(teacher, "staff", "T1")));
    await yes(setDoc(doc(teacher, "staff", "T1"), { fcmToken: "t", fcmTokens: ["t"], fcmTokenUpdatedAt: serverTimestamp() }, { merge: true }));
    const mark = { studentId: "s2", className: "VII", section: "A", title: "W1", score: 9 };
    const added = await addDoc(collection(teacher, "marks"), mark);
    await yes(updateDoc(added, { ...mark, score: 10 }));
    await yes(find(teacher, "marks", where("className", "==", "VII"), where("section", "==", "A"), where("title", "==", "W1")));
    expect(await find(teacher, "announcements", where("staffIds", "array-contains", "T1"))).toEqual(["other"]);

    for (const change of [{ role: "admin" }, { pin: "1" }, { classes: ["I"] }]) await no(updateDoc(doc(teacher, "staff", "T1"), change), JSON.stringify(change));
    await no(getDoc(doc(teacher, "staff", "T2")));
    await no(getDocs(collection(teacher, "staff")));
    await no(getDoc(doc(teacher, "parents", "SVVP9000000001")));
    await no(find(teacher, "feeBills", where("regNo", "==", "s1")));
    await no(updateDoc(doc(teacher, "students", "s1"), { section: "B" }));
    await no(addDoc(collection(teacher, "attendanceScans"), { studentId: "s1" }));
  });

  // ── Drivers and transport admin ──────────────────────────────────────────────

  it("a driver finds the bus, scans students and raises alerts", async () => {
    for (const [db, id] of [[driver, "D1"], [oldDriver, "9000000009"]] as const) {
      // resolveDriverBusId / findDriverById
      await yes(find(db, "buses", where("driverId", "==", id), limit(1)));
      await yes(getDoc(doc(db, "drivers", id)));
      for (const f of ["id", "driverId", "driverID", "userId"]) await yes(find(db, "drivers", where(f, "==", id), limit(1)), f);
      await yes(getDoc(doc(db, "staff", id)));
      for (const f of ["id", "driverId", "driverID", "driverIdNumber", "userId", "phone"]) {
        await yes(find(db, "staff", where(f, "==", id), where("role", "==", "driver"), limit(1)), f);
      }
      await yes(getDoc(doc(db, "_connectivity_check", "ping")));
      await yes(getDocs(collection(db, "students")));
      await yes(addDoc(collection(db, "attendanceScans"), { busId: "b1", studentId: "s1", scannedAt: serverTimestamp() }));
      await yes(find(db, "attendanceScans", where("busId", "==", "b1")));
      await yes(find(db, "attendanceScans", where("isPermittedGuest", "==", true)));
      await yes(find(db, "pickups", where("createdAt", ">=", new Date(0)), where("createdAt", "<", new Date())));
      await yes(getDoc(doc(db, "adminAlerts", `wb_${id}`)));
      await yes(setDoc(doc(db, "adminAlerts", `wb_${id}`), { type: "wrong_bus_boarding" }));
      await yes(addDoc(collection(db, "admin_notifications"), { type: "tracking_toggled" }));
      await yes(setDoc(doc(db, "busStopAssignments", `a_${id}`), { status: "present", attendanceMarkedAt: serverTimestamp(), attendanceMarkedByDriverId: id }, { merge: true }));
      await yes(setDoc(doc(db, "busStopAssignments", "seed"), { status: "present", attendanceMarkedByDriverId: id }, { merge: true }));
      await no(setDoc(doc(db, "busStopAssignments", "seed"), { busId: "b2" }, { merge: true }));
      await no(updateDoc(doc(db, "buses", "b1"), { stopLocationUpload: false }));
      await no(getDocs(collection(db, "parents")));
      await no(getDocs(collection(db, "fuelBills")));
      await no(addDoc(collection(db, "marks"), { score: 1 }));
      await no(setDoc(doc(db, "app_settings", "global"), { parentTrackingEnabled: false }, { merge: true }));
    }
    await yes(setDoc(doc(oldDriver, "drivers", "9000000009"), { activeDeviceId: "d", activeSessionNonce: "n" }, { merge: true }));
    await no(updateDoc(doc(oldDriver, "drivers", "9000000009"), { role: "admin" }));
  });

  it("the transport admin manages tracking and bills, and changes nothing else", async () => {
    for (const c of ["staff", "drivers", "users", "buses", "students"]) await yes(getDocs(collection(transport, c)), c);
    await yes(find(transport, "adminAlerts", where("timestamp", ">", new Date(0))));
    await yes(setDoc(doc(transport, "app_settings", "global"), { parentTrackingEnabled: false }, { merge: true }));
    await no(setDoc(doc(transport, "app_settings", "global"), { other: 1 }, { merge: true }));
    await no(setDoc(doc(transport, "app_settings", "school"), { parentTrackingEnabled: false }, { merge: true }));
    await admin.doc("app_settings/global").delete();
    await yes(setDoc(doc(transport, "app_settings", "global"), { parentTrackingEnabled: true }, { merge: true }));
    await yes(updateDoc(doc(transport, "buses", "b1"), { stopLocationUpload: true }));
    await no(updateDoc(doc(transport, "buses", "b1"), { busNumber: "X" }));
    for (const c of ["fuelBills", "serviceBills"]) await yes(addDoc(collection(transport, c), { busId: "b1" }), c);
    await yes(find(transport, "fuelBills", where("busId", "==", "b1")));
    await no(updateDoc(doc(transport, "staff", "T1"), { name: "X" }));
    await no(getDocs(collection(transport, "feeBills")));
  });

  it("signing out on a staff phone finishes: every lookup it makes is allowed", async () => {
    // _clearLocalDeviceToken stops at the first refused query and would keep the phone's push token.
    for (const [db, id] of [[teacher, "T1"], [driver, "D1"], [transport, "TA1"], [oldDriver, "9000000009"]] as const) {
      const own = await getDoc(doc(db, "staff", id));
      if (own.exists()) await yes(updateDoc(own.ref, { fcmToken: deleteField(), fcmTokens: arrayRemove("t") }));
      for (const f of ["id", "parentId", "parentID", "parentIdNumber", "userId", "phone"]) await yes(find(db, "staff", where(f, "==", id), limit(10)), `${id} ${f}`);
    }
  });

  it("staff opening the tracking screen get 'no parent found', not an error", async () => {
    expect((await getDoc(doc(teacher, "parents", "T1"))).exists()).toBe(false);
    for (const f of ["id", "parentId", "parentID", "parentIdNumber", "userId", "phone"]) {
      expect(await find(teacher, "parents", where(f, "==", "T1"), limit(10)), f).toEqual([]);
    }
    await no(find(teacher, "parents", where("phone", "==", "9000000001"), limit(10)));
  });

  it("no app sign-in reaches server-only, office-only or unknown collections", async () => {
    const closed = [...SERVER_ONLY, ...UNKNOWN, "counters", "adminUsers", "adminDevices", "studentFeeAudit", "promotionBatches", "pinResetAudit", "stockTransactions"];
    await Promise.all(Object.entries(APP).flatMap(([who, db]) => closed.flatMap((c) => [
      no(getDoc(doc(db, c, "seed")), `${who} get ${c}`),
      no(getDocs(query(collection(db, c), orderBy("secret"), limit(1))), `${who} list ${c}`),
      no(setDoc(doc(db, c, "new"), { a: 1 }), `${who} create ${c}`),
    ])));
  });
});
