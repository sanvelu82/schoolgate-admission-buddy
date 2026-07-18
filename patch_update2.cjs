const fs = require('fs');
const file = 'src/lib/firestoreService.ts';
let code = fs.readFileSync(file, 'utf8');

const regex = /(if \(typeof updates\.motherPhoto === "string" && updates\.motherPhoto\.startsWith\("data:"\)\) \{\s*updates\.motherPhoto = await uploadParentPhoto\(updates\.motherPhoto, parentIdentifier, "mother"\);\s*updatedParentPhotos = true;\s*\})/;

const match = code.match(regex);
if (match) {
  const replacement = match[1] + '\n\n  // Recalculate parentId if fatherMobile or parentIdNumber is being updated\n  if (updates.fatherMobile !== undefined || updates.parentIdNumber !== undefined) {\n    const newFatherMobile = normalizePhoneNumber(readString(updates.fatherMobile) ?? null);\n    const newParentIdNumber = typeof updates.parentIdNumber === "string" ? updates.parentIdNumber.trim() : "";\n    \n    if (newFatherMobile) {\n      (updates as any).parentId = newFatherMobile;\n    } else if (newParentIdNumber) {\n      (updates as any).parentId = newParentIdNumber;\n    }\n  }\n';
  code = code.replace(regex, replacement);
  fs.writeFileSync(file, code);
  console.log("Patched successfully");
} else {
  console.error("Regex not found");
  process.exit(1);
}
