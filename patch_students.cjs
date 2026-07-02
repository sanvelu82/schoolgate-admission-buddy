const fs = require('fs');
const path = require('path');
const tsPath = path.join(process.cwd(), 'src/pages/Students.tsx');
let tsCode = fs.readFileSync(tsPath, 'utf8');

const targetStr = `      if (editDraft.aadhaarNumber?.length === 12) {
        const existsId = await checkAadhaarExists(editDraft.aadhaarNumber, editingStudent.id);
        if (existsId) {
          throw new Error(\`Another student (ID: \${existsId}) is already admitted with Aadhaar Number \${editDraft.aadhaarNumber}\`);
        }
      }`;

const replaceStr = `      if (editDraft.aadhaarNumber?.length === 12) {
        const targetId = editDraft.registrationNumber || editDraft.admissionNumber || editingStudent.id;
        const existsId = await checkAadhaarExists(editDraft.aadhaarNumber, [editingStudent.id, targetId]);
        if (existsId) {
          throw new Error(\`Another student (ID: \${existsId}) is already admitted with Aadhaar Number \${editDraft.aadhaarNumber}\`);
        }
      }`;

tsCode = tsCode.replace(targetStr, replaceStr);
fs.writeFileSync(tsPath, tsCode);
console.log('Done');
