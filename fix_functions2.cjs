const fs = require('fs');
const path = require('path');

const tsPath = path.join(__dirname, 'functions/src/index.ts');
let tsCode = fs.readFileSync(tsPath, 'utf8');

// Fix 1: Update issueNextAdmissionNumberServer to use a transaction
const oldIssueAdm = /async function issueNextAdmissionNumberServer\(\): Promise<number> \{[\s\S]*?return next;\n\}/;
const newIssueAdm = `async function issueNextAdmissionNumberServer(): Promise<number> {
  // Ensure seeded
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
tsCode = tsCode.replace(oldIssueAdm, newIssueAdm);

// Fix 2: Remove requestedAdmissionNumber usage in registerStudentPublic
const oldRegGen = /const requestedAdmissionNumber = String\(student\.admissionNumber \?\? ""\)\.trim\(\);\s*const admissionNumber = requestedAdmissionNumber \|\| String\(await issueNextAdmissionNumberServer\(\)\);\s*if \(requestedAdmissionNumber\) \{\s*await ensureAdmissionCounterAtLeastServer\(requestedAdmissionNumber\);\s*\}/;

const newRegGen = `// Always issue a fresh admission number to prevent duplicate assignments/race conditions.
    const admissionNumber = String(await issueNextAdmissionNumberServer());`;
    
tsCode = tsCode.replace(oldRegGen, newRegGen);

// Write back
fs.writeFileSync(tsPath, tsCode);
console.log("Functions code patched for admissionNumber");
