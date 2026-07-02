const fs = require('fs');
const path = require('path');

const tsPath = path.join(__dirname, 'src/pages/Students.tsx');
let tsCode = fs.readFileSync(tsPath, 'utf8');

const regex = /const exists = await checkAadhaarExists\(editDraft\.aadhaarNumber, editingStudent\.id\);\s*if \(exists\) \{\s*throw new Error\(\`Another student is already admitted with Aadhaar Number \$\{editDraft\.aadhaarNumber\}\`\);\s*\}/;

const replacement = `const existsId = await checkAadhaarExists(editDraft.aadhaarNumber, editingStudent.id);
        if (existsId) {
          throw new Error(\`Another student (ID: \${existsId}) is already admitted with Aadhaar Number \${editDraft.aadhaarNumber}\`);
        }`;

tsCode = tsCode.replace(regex, replacement);
fs.writeFileSync(tsPath, tsCode);

const fsPath = path.join(__dirname, 'src/lib/firestoreService.ts');
let fsCode = fs.readFileSync(fsPath, 'utf8');

const regex2 = /export async function checkAadhaarExists\(aadhaarNumber: string, excludeStudentId\?: string\): Promise<boolean> \{[\s\S]*?return false;\s*\}\s*try \{[\s\S]*?const snap = await getDocs\(q\);\s*if \(snap\.empty\) return false;\s*if \(excludeStudentId\) \{\s*\/\/ Return true if any doc matches and its ID is not the excluded ID\s*return snap\.docs\.some\(doc => doc\.id !== excludeStudentId\);\s*\}\s*return true;\s*\} catch \(err\) \{/;

const replacement2 = `export async function checkAadhaarExists(aadhaarNumber: string, excludeStudentId?: string): Promise<string | false> {
  if (!aadhaarNumber || aadhaarNumber.length !== 12) return false;
  try {
    const q = query(
      collection(db, STUDENTS_COLLECTION),
      where("aadhaarNumber", "==", aadhaarNumber)
    );
    const snap = await getDocs(q);
    if (snap.empty) return false;
    
    if (excludeStudentId) {
      const match = snap.docs.find(doc => doc.id !== excludeStudentId);
      return match ? match.id : false;
    }
    return snap.docs[0].id;
  } catch (err) {`;

fsCode = fsCode.replace(regex2, replacement2);
fs.writeFileSync(fsPath, fsCode);

console.log("Updated checkAadhaarExists to return ID");
