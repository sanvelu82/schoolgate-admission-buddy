const fs = require('fs');
const path = require('path');

const fsPath = path.join(__dirname, 'src/lib/firestoreService.ts');
let fsCode = fs.readFileSync(fsPath, 'utf8');

const targetStr = `      if (newSnap.exists()) {
        throw new Error(\`Cannot update: Another student already uses Registration Number \${reg}\`);
      }`;

const replacementStr = `      if (newSnap.exists()) {
        // If the existing document is actually a duplicate of the same student (e.g., same Aadhaar or admission number)
        const newData = newSnap.data() || {};
        const oldData = oldSnap.data() || {};
        const isSameStudent = 
          (newData.admissionNumber && newData.admissionNumber === oldData.admissionNumber) ||
          (newData.aadhaarNumber && newData.aadhaarNumber === oldData.aadhaarNumber) ||
          (Object.keys(newData).length <= 2); // zombie empty doc
          
        if (!isSameStudent) {
          throw new Error(\`Cannot update: Another student (Admission No: \${newData.admissionNumber || 'Unknown'}) already uses Registration Number \${reg}\`);
        }
      }`;

fsCode = fsCode.replace(targetStr, replacementStr);
fs.writeFileSync(fsPath, fsCode);
console.log("Updated updateStudent logic");
