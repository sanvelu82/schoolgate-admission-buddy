// Checks firestore.rules for the school license against the Firestore emulator.
// Skipped in the normal test run. Run it with:
//   node functions/node_modules/firebase-tools/lib/bin/firebase.js emulators:exec --only firestore --project demo-svv \
//     "node node_modules/vitest/vitest.mjs run src/test/licenseRules.emulator.test.ts"
import { describe, expect, it } from "vitest";
import { initializeApp } from "firebase/app";
import { connectFirestoreEmulator, deleteDoc, doc, getDoc, initializeFirestore, setDoc, updateDoc } from "firebase/firestore";

const EMULATOR = process.env.FIRESTORE_EMULATOR_HOST;

describe.skipIf(!EMULATOR)("license rules (emulator)", () => {
  const app = initializeApp({ projectId: "demo-svv", apiKey: "demo-key" }, "license-rules-test");
  const db = initializeFirestore(app, { experimentalForceLongPolling: true });
  if (EMULATOR) {
    const [host, port] = EMULATOR.split(":");
    connectFirestoreEmulator(db, host, Number(port));
  }
  const licenseRef = doc(db, "license", "current");

  it("anyone can read the license (the login pages need it)", async () => {
    await expect(getDoc(licenseRef)).resolves.toBeDefined();
  });

  it("the website and apps can't create, change or delete it", async () => {
    await expect(setDoc(licenseRef, { plan: "paid", paused: false })).rejects.toThrow(/permission/i);
    await expect(updateDoc(licenseRef, { paused: false })).rejects.toThrow();
    await expect(deleteDoc(licenseRef)).rejects.toThrow(/permission/i);
    await expect(setDoc(doc(db, "license", "other"), { paused: false })).rejects.toThrow(/permission/i);
  });

  it("the school profile is readable before sign-in too, but only the signed-in office changes it", async () => {
    await expect(getDoc(doc(db, "app_settings", "school"))).resolves.toBeDefined();
    await expect(setDoc(doc(db, "app_settings", "school"), { name: "Test" })).rejects.toThrow(/permission/i);
  });
});
