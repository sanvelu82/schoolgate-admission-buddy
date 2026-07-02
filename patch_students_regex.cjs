const fs = require('fs');
const path = require('path');
const tsPath = path.join(process.cwd(), 'src/pages/Students.tsx');
let tsCode = fs.readFileSync(tsPath, 'utf8');

const regex = /if \(editDraft\.aadhaarNumber\?\.length === 12\) \{\s*const existsId = await checkAadhaarExists\(editDraft\.aadhaarNumber, editingStudent\.id\);\s*if \(existsId\) \{\s*throw new Error\(\`Another student \(ID: \$\{existsId\}\) is already admitted with Aadhaar Number \$\{editDraft\.aadhaarNumber\}\`\);\s*\}\s*\}/m;

const replaceStr = `if (editDraft.aadhaarNumber?.length === 12) {
        const targetId = editDraft.registrationNumber || editDraft.admissionNumber || editingStudent.id;
        const existsId = await checkAadhaarExists(editDraft.aadhaarNumber, [editingStudent.id, targetId]);
        if (existsId) {
          throw new Error(\`Another student (ID: \${existsId}) is already admitted with Aadhaar Number \${editDraft.aadhaarNumber}\`);
        }
      }`;

if (regex.test(tsCode)) {
  tsCode = tsCode.replace(regex, replaceStr);
  fs.writeFileSync(tsPath, tsCode);
  console.log('Successfully updated Students.tsx');
} else {
  console.log('Regex did not match');
}
