const fs = require('fs');
const path = require('path');

const tsPath = path.join(__dirname, 'functions/src/index.ts');
let tsCode = fs.readFileSync(tsPath, 'utf8');

// Replace issueNextAdmissionNumberServer
const oldIssueAdm = /async function issueNextAdmissionNumberServer\(\): Promise<number> \{[\s\S]*?return next;\n\}/;
const newIssueAdm = `async function issueNextAdmissionNumberServer(): Promise<number> {
  // Ensure it's seeded first outside transaction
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

// Replace registrationNumber generation inside registerStudentPublic
const oldRegGen = /const requestedAdmissionNumber = String\(student\.admissionNumber \?\? ""\)\.trim\(\);[\s\S]*?registrationNumber = `\$\{prefix\}\$\{leftPadSerial\(maxSerial \+ 1\)\}`;[\s\S]*?\}/;
const newRegGen = `const admissionNumber = String(await issueNextAdmissionNumberServer());

    const batch = String(student.batch ?? "").trim();
    const completionYear = String(student.completionYear ?? "").trim();
    const classApplyingFor = String(student.classApplyingFor ?? "").trim();
    let registrationNumber = "";

    if (batch && completionYear) {
      const completion = twoDigitYear(completionYear);
      const prefix = \`\${batch}\${completion}\`;
      
      // Use a transaction to ensure uniqueness
      registrationNumber = await firestore.runTransaction(async (t) => {
        const q = firestore.collection(STUDENTS_COLLECTION)
          .orderBy("registrationNumber", "desc")
          .where("registrationNumber", ">=", prefix)
          .where("registrationNumber", "<", prefix + "\\uf8ff")
          .limit(1);
        
        const snap = await t.get(q);
        let maxSerial = 0;
        if (!snap.empty) {
          const regNo = String(snap.docs[0].get("registrationNumber") ?? "").trim();
          if (regNo.startsWith(prefix)) {
            const serialStr = regNo.slice(prefix.length);
            if (/^\\d+$/.test(serialStr)) {
              maxSerial = parseInt(serialStr, 10);
            }
          }
        }
        
        // Also fetch from counter as fallback/backup? No, just rely on records.
        // Wait, if a record was deleted, we might reuse a number.
        // Let's use a dedicated counter document to be 100% safe against deletions.
        const counterRef = firestore.collection(COUNTERS_COLLECTION).doc(\`REG_\${prefix}\`);
        const counterDoc = await t.get(counterRef);
        
        let counterMax = Number(counterDoc.get("lastIssued") ?? 0);
        const finalMax = Math.max(maxSerial, counterMax);
        
        const nextSerial = finalMax + 1;
        t.set(counterRef, { lastIssued: nextSerial, updatedAt: new Date() }, { merge: true });
        
        return \`\${prefix}\${leftPadSerial(nextSerial)}\`;
      });
    }`;
tsCode = tsCode.replace(oldRegGen, newRegGen);

// Let's also fix getAdmissionMetaPublic to reflect the counter safely
// (Just replace the maxSerial logic)
const oldGetMetaReg = /let maxSerial = 0;[\s\S]*?registrationNumber = `\$\{prefix\}\$\{leftPadSerial\(maxSerial \+ 1\)\}`;/;
const newGetMetaReg = `let maxSerial = 0;
      studentsSnap.docs.forEach((docSnap) => {
        const row = docSnap.data() as Record<string, unknown>;
        const regNo = String(row.registrationNumber ?? "").trim();
        if (regNo.startsWith(prefix)) {
          const serialStr = regNo.slice(prefix.length);
          if (/^\\d+$/.test(serialStr)) {
            const serial = parseInt(serialStr, 10);
            if (serial > maxSerial) maxSerial = serial;
          }
        }
      });
      // also check counter just in case
      const counterSnap = await firestore.collection(COUNTERS_COLLECTION).doc(\`REG_\${prefix}\`).get();
      const counterMax = Number(counterSnap.get("lastIssued") ?? 0);
      maxSerial = Math.max(maxSerial, counterMax);
      
      registrationNumber = \`\${prefix}\${leftPadSerial(maxSerial + 1)}\`;`;
tsCode = tsCode.replace(oldGetMetaReg, newGetMetaReg);

fs.writeFileSync(tsPath, tsCode);
console.log("Functions code patched");
