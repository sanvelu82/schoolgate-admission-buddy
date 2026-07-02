const fs = require('fs');
const path = require('path');

const fsPath = path.join(__dirname, 'src/lib/firestoreService.ts');
let fsCode = fs.readFileSync(fsPath, 'utf8');

const targetStr = `export async function checkAadhaarExists(aadhaarNumber: string, excludeStudentId?: string): Promise<string | false> {`;
const replaceStr = `export async function checkAadhaarExists(aadhaarNumber: string, excludeStudentIds?: string | string[]): Promise<string | false> {`;
fsCode = fsCode.replace(targetStr, replaceStr);

const targetStr2 = `    if (excludeStudentId) {
      const match = snap.docs.find(doc => doc.id !== excludeStudentId);`;
const replaceStr2 = `    if (excludeStudentIds) {
      const excludes = Array.isArray(excludeStudentIds) ? excludeStudentIds : [excludeStudentIds];
      const match = snap.docs.find(doc => !excludes.includes(doc.id));`;
fsCode = fsCode.replace(targetStr2, replaceStr2);

fs.writeFileSync(fsPath, fsCode);


const tsPath = path.join(__dirname, 'src/pages/Students.tsx');
let tsCode = fs.readFileSync(tsPath, 'utf8');

const tsTarget = `      if (editDraft.aadhaarNumber?.length === 12) {
        const existsId = await checkAadhaarExists(editDraft.aadhaarNumber, editingStudent.id);`;
const tsReplace = `      if (editDraft.aadhaarNumber?.length === 12) {
        const reg = editDraft.registrationNumber || editDraft.admissionNumber || editingStudent.id;
        const existsId = await checkAadhaarExists(editDraft.aadhaarNumber, [editingStudent.id, reg]);`;
tsCode = tsCode.replace(tsTarget, tsReplace);

fs.writeFileSync(tsPath, tsCode);

console.log("Updated Aadhaar check to ignore ghost targets");
