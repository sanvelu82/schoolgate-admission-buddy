const fs = require('fs');
const path = require('path');

const fsPath = path.join(__dirname, 'src/lib/firestoreService.ts');
let fsCode = fs.readFileSync(fsPath, 'utf8');

const regex = /const q = query\(collection\(db, STUDENTS_COLLECTION\), where\("batch", "==", batch\)\);\s*const snapshot = await getDocs\(q\);\s*return `\$\{batch\}\$\{completion\}\$\{serial\}`;/;

const replacement = `const q = query(collection(db, STUDENTS_COLLECTION), where("batch", "==", batch));
  const snapshot = await getDocs(q);

  const prefix = \`\${batch}\${completion}\`;
  let maxSerial = 0;

  snapshot.docs.forEach((docSnap) => {
    const row = docSnap.data() as Partial<StudentFormData>;
    const regNo = String(row.registrationNumber ?? "").trim();
    if (regNo.startsWith(prefix)) {
      const serialStr = regNo.slice(prefix.length);
      if (/^\\d+$/.test(serialStr)) {
        const serial = parseInt(serialStr, 10);
        if (serial > maxSerial) maxSerial = serial;
      }
    }
  });

  const serial = leftPadSerial(maxSerial + 1);
  return \`\${prefix}\${serial}\`;`;

fsCode = fsCode.replace(regex, replacement);
fs.writeFileSync(fsPath, fsCode);
console.log("Fixed fs code");
