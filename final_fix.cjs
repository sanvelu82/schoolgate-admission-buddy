const fs = require('fs');
const path = require('path');

const tsPath = path.join(__dirname, 'functions/src/index.ts');
let code = fs.readFileSync(tsPath, 'utf8');

// 1. Fix getAdmissionMetaPublic to NOT use transaction.
// First, find the block inside getAdmissionMetaPublic
// It starts at line 88 with 'let registrationNumber = "";'
const metaStartIndex = code.indexOf('export const getAdmissionMetaPublic');
const metaEndIndex = code.indexOf('export const registerStudentPublic');

let metaCode = code.substring(metaStartIndex, metaEndIndex);

const badTransactionCode = `registrationNumber = await firestore.runTransaction(async (t) => {
        const counterRef = firestore.collection(COUNTERS_COLLECTION).doc(\`REG_\${prefix}\`);
        const counterDoc = await t.get(counterRef);
        let maxSerial = Number(counterDoc.get("lastIssued") ?? 0);
        
        if (maxSerial === 0) {
           const q = firestore.collection(STUDENTS_COLLECTION)
             .where("registrationNumber", ">=", prefix)
             .where("registrationNumber", "<", prefix + "\\uf8ff")
             .orderBy("registrationNumber", "desc")
             .limit(1);
           const snap = await t.get(q);
           if (!snap.empty) {
             const regNo = String(snap.docs[0].get("registrationNumber") ?? "").trim();
             if (regNo.startsWith(prefix)) {
               const serialStr = regNo.slice(prefix.length);
               if (/^\\d+$/.test(serialStr)) {
                 maxSerial = parseInt(serialStr, 10);
               }
             }
           }
        }
        
        const nextSerial = maxSerial + 1;
        t.set(counterRef, { lastIssued: nextSerial, updatedAt: new Date() }, { merge: true });
        return \`\${prefix}\${leftPadSerial(nextSerial)}\`;
      });`;

const goodPreviewCode = `const counterRef = firestore.collection(COUNTERS_COLLECTION).doc(\`REG_\${prefix}\`);
      const counterDoc = await counterRef.get();
      let maxSerial = Number(counterDoc.get("lastIssued") ?? 0);
      
      if (maxSerial === 0) {
         const q = firestore.collection(STUDENTS_COLLECTION)
           .where("registrationNumber", ">=", prefix)
           .where("registrationNumber", "<", prefix + "\\uf8ff")
           .orderBy("registrationNumber", "desc")
           .limit(1);
         const snap = await q.get();
         if (!snap.empty) {
           const regNo = String(snap.docs[0].get("registrationNumber") ?? "").trim();
           if (regNo.startsWith(prefix)) {
             const serialStr = regNo.slice(prefix.length);
             if (/^\\d+$/.test(serialStr)) {
               maxSerial = parseInt(serialStr, 10);
             }
           }
         }
      }
      registrationNumber = \`\${prefix}\${leftPadSerial(maxSerial + 1)}\`;`;

metaCode = metaCode.replace(badTransactionCode, goodPreviewCode);
code = code.substring(0, metaStartIndex) + metaCode + code.substring(metaEndIndex);


// 2. Fix registerStudentPublic to USE the transaction.
const regStartIndex = code.indexOf('export const registerStudentPublic');
const regEndIndex = code.indexOf('export const getParentChildrenPublic');
let regCode = code.substring(regStartIndex, regEndIndex);

const oldRegCodeToReplace = `const counterRef = firestore.collection(COUNTERS_COLLECTION).doc(\`REG_\${prefix}\`);
      const counterDoc = await counterRef.get();
      let maxSerial = Number(counterDoc.get("lastIssued") ?? 0);
      
      if (maxSerial === 0) {
         const q = firestore.collection(STUDENTS_COLLECTION)
           .where("registrationNumber", ">=", prefix)
           .where("registrationNumber", "<", prefix + "\\uf8ff")
           .orderBy("registrationNumber", "desc")
           .limit(1);
         const snap = await q.get();
         if (!snap.empty) {
           const regNo = String(snap.docs[0].get("registrationNumber") ?? "").trim();
           if (regNo.startsWith(prefix)) {
             const serialStr = regNo.slice(prefix.length);
             if (/^\\d+$/.test(serialStr)) {
               maxSerial = parseInt(serialStr, 10);
             }
           }
         }
      }
      
      registrationNumber = \`\${prefix}\${leftPadSerial(maxSerial + 1)}\`;`;

regCode = regCode.replace(oldRegCodeToReplace, badTransactionCode); // badTransactionCode is actually the good transaction code!
code = code.substring(0, regStartIndex) + regCode + code.substring(regEndIndex);


// 3. Fix issueNextAdmissionNumberServer to use transaction
const issueAdmOld = `async function issueNextAdmissionNumberServer(): Promise<number> {
  const counterRef = firestore.collection(COUNTERS_COLLECTION).doc(ADMISSION_COUNTER_DOC);
  const lastIssued = await getLastIssuedAdmissionNumberServer();
  const next = lastIssued + 1;
  await counterRef.set({ lastIssued: next, updatedAt: new Date() }, { merge: true });
  return next;
}`;

const issueAdmNew = `async function issueNextAdmissionNumberServer(): Promise<number> {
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

code = code.replace(issueAdmOld, issueAdmNew);

fs.writeFileSync(tsPath, code);
console.log("Functions correctly patched.");
