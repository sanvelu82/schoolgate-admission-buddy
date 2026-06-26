import fs from 'fs';

const file = 'src/pages/Pickup.tsx';
let content = fs.readFileSync(file, 'utf8');

// 1. Add import for recordPickup
content = content.replace(
  /import \{ collection, query, where, getDocs \} from "firebase\/firestore";/,
  `import { collection, query, where, getDocs } from "firebase/firestore";\nimport { recordPickup } from "@/lib/firestoreService";`
);

// 2. Call recordPickup on successful verification
content = content.replace(
  /setParentVerifiedId\(parentId\);\n          speak\("Successfully verified"\);\n          toast\.success\("Parent Successfully Verified!", \{ style: \{ background: "#10b981", color: "#fff" \} \}\);/,
  `setParentVerifiedId(parentId);
          speak("Successfully verified");
          toast.success("Parent Successfully Verified!", { style: { background: "#10b981", color: "#fff" } });
          
          // Record pickup to database
          recordPickup(
            parentId,
            currentStudents.map(s => ({
              id: s.id,
              name: s.studentFullName,
              registrationNumber: s.registrationNumber || s.admissionNumber
            }))
          ).catch(err => console.error("Failed to record pickup", err));`
);

fs.writeFileSync(file, content);
console.log("Patched Pickup.tsx");
