const fs = require('fs');
const path = require('path');

const tsPath = path.join(__dirname, 'functions/src/index.ts');
let tsCode = fs.readFileSync(tsPath, 'utf8');

const regex = /async function issueNextAdmissionNumberServer\(\): Promise<number> \{[\s\S]*?return next;\s*\}/;

const replacement = `async function issueNextAdmissionNumberServer(): Promise<number> {
  await getLastIssuedAdmissionNumberServer();
  const counterRef = firestore.collection(COUNTERS_COLLECTION).doc(ADMISSION_COUNTER_DOC);
  return await firestore.runTransaction(async (t) => {
    const doc = await t.get(counterRef);
    const current = Number(doc.get("lastIssued") ?? 699);
    const next = current + 1;
    t.set(counterRef, { lastIssued: next, updatedAt: new Date() }, { merge: true });
    return next;
  });
}`;

tsCode = tsCode.replace(regex, replacement);

fs.writeFileSync(tsPath, tsCode);
console.log("Admission transaction patched");
