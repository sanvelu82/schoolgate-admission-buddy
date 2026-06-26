import fs from 'fs';
let code = fs.readFileSync('src/lib/firestoreService.ts', 'utf8');
const replacementDelete = `async function deleteFromCloudinary(publicId: string): Promise<void> {
  try {
    const deleteAsset = httpsCallable(cloudFunctions, "deleteCloudinaryAsset");
    const fullPublicId = publicId.includes("student") ? \`schoolgate/students/\${publicId}\` : \`schoolgate/parents/\${publicId}\`;
    console.log(\`[Cloudinary Cleanup] Deleting: \${fullPublicId}\`);
    await deleteAsset({ public_id: fullPublicId });
  } catch (err) {
    console.warn(\`Failed to delete Cloudinary asset (\${publicId}):\`, err);
  }
}`;

const lines = code.split('\n');
const startIdx = 849; // Line 850
const endIdx = 858; // Line 858
lines.splice(startIdx, endIdx - startIdx, replacementDelete);
code = lines.join('\n');
fs.writeFileSync('src/lib/firestoreService.ts', code);
console.log("Delete replaced via splice!");
