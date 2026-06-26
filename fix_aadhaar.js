import fs from 'fs';
let code = fs.readFileSync('src/lib/firestoreService.ts', 'utf8');

const newCode = `
export async function checkAadhaarExists(aadhaarNumber: string, excludeStudentId?: string): Promise<boolean> {
  if (!aadhaarNumber || aadhaarNumber.length !== 12) return false;
  try {
    const q = query(
      collection(db, STUDENTS_COLLECTION),
      where("aadhaarNumber", "==", aadhaarNumber)
    );
    const snap = await getDocs(q);
    if (snap.empty) return false;
    
    if (excludeStudentId) {
      // Return true if any doc matches and its ID is not the excluded ID
      return snap.docs.some(doc => doc.id !== excludeStudentId);
    }
    return true;
  } catch (err) {
    console.error("Error checking Aadhaar existence", err);
    return false;
  }
}
`;

code += newCode;

fs.writeFileSync('src/lib/firestoreService.ts', code);
console.log("Added checkAadhaarExists");
