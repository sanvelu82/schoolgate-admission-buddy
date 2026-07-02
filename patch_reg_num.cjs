const fs = require('fs');
const path = require('path');

const tsPath = path.join(__dirname, 'functions/src/index.ts');
let tsCode = fs.readFileSync(tsPath, 'utf8');

const regex1 = /if \(!registrationNumber && batch && completionYear && classApplyingFor\) \{[\s\S]*?registrationNumber = `\$\{batch\}\$\{completion\}\$\{leftPadSerial\(matchingCount \+ 1\)\}`;[\s\S]*?\}/;

const replacement1 = `if (batch && completionYear) {
      const completion = twoDigitYear(completionYear);
      const prefix = \`\${batch}\${completion}\`;
      let maxSerial = 0;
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
      registrationNumber = \`\${prefix}\${leftPadSerial(maxSerial + 1)}\`;
    }`;

tsCode = tsCode.replace(regex1, replacement1);

const regex2 = /if \(batch && completionYear && classApplyingFor\) \{[\s\S]*?registrationNumber = `\$\{batch\}\$\{completion\}\$\{leftPadSerial\(matchingCount \+ 1\)\}`;[\s\S]*?\}/;
tsCode = tsCode.replace(regex2, replacement1.replace('if (batch && completionYear)', 'if (batch && completionYear)'));

fs.writeFileSync(tsPath, tsCode);

const fsPath = path.join(__dirname, 'src/lib/firestoreService.ts');
let fsCode = fs.readFileSync(fsPath, 'utf8');

const regex3 = /const classApplyingFor = data\.classApplyingFor\?\.trim\(\);[\s\S]*?return `\$\{batch\}\$\{completion\}\$\{serial\}`;/;

const replacement3 = `if (!batch || !completion) return "";

  const q = query(collection(db, STUDENTS_COLLECTION), where("batch", "==", batch));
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

fsCode = fsCode.replace(regex3, replacement3);
fs.writeFileSync(fsPath, fsCode);
console.log("Patched successfully");
