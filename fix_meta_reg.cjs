const fs = require('fs');
const path = require('path');

const tsPath = path.join(__dirname, 'functions/src/index.ts');
let tsCode = fs.readFileSync(tsPath, 'utf8');

const regex = /let maxSerial = 0;\s*studentsSnap\.docs\.forEach\(\(docSnap\) => \{[\s\S]*?\}\);\s*registrationNumber = `\$\{prefix\}\$\{leftPadSerial\(maxSerial \+ 1\)\}`;/;

const replacement = `const counterRef = firestore.collection(COUNTERS_COLLECTION).doc(\`REG_\${prefix}\`);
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

tsCode = tsCode.replace(regex, replacement);

fs.writeFileSync(tsPath, tsCode);
console.log("Functions code patched for getAdmissionMetaPublic");
