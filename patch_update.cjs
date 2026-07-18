const fs = require('fs');
const file = 'src/lib/firestoreService.ts';
let code = fs.readFileSync(file, 'utf8');

const findMotherPhotoStr = '  if (typeof updates.motherPhoto === "string" && updates.motherPhoto.startsWith("data:")) {\n    updates.motherPhoto = await uploadParentPhoto(updates.motherPhoto, parentIdentifier, "mother");\n    updatedParentPhotos = true;\n  }';

if (code.includes(findMotherPhotoStr)) {
  const replacement = findMotherPhotoStr + '\n\n  // Recalculate parentId if fatherMobile or parentIdNumber is being updated\n  if (updates.fatherMobile !== undefined || updates.parentIdNumber !== undefined) {\n    const newFatherMobile = normalizePhoneNumber(readString(updates.fatherMobile) ?? null);\n    const newParentIdNumber = typeof updates.parentIdNumber === "string" ? updates.parentIdNumber.trim() : "";\n    \n    if (newFatherMobile) {\n      (updates as any).parentId = newFatherMobile;\n    } else if (newParentIdNumber) {\n      (updates as any).parentId = newParentIdNumber;\n    }\n  }';
  code = code.replace(findMotherPhotoStr, replacement);
  fs.writeFileSync(file, code);
  console.log("Patched successfully");
} else {
  console.error("String not found");
  process.exit(1);
}
