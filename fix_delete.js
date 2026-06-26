import fs from 'fs';
let code = fs.readFileSync('src/lib/firestoreService.ts', 'utf8');

const targetDelete = `async function deleteFromCloudinary(publicId: string): Promise<void> {
  try {
    // Cloudinary deletion requires authentication; using API key/secret via backend is secure
    // For now, we'll log the intention. In production, use Firestore Callable Function for secure deletion
    console.log(\`[Cloudinary Cleanup] Would delete: \${publicId}\`);
    // In a real scenario, call a Cloud Function that handles Cloudinary deletion with API secret
  } catch (err) {
    console.warn(\`Failed to delete Cloudinary asset (\${publicId}):\`, err);
    // Don't throw - continue with database cleanup
  }
}`;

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

if (code.includes(targetDelete)) {
  code = code.replace(targetDelete, replacementDelete);
  console.log("Delete patched!");
} else {
  console.log("Failed to find exact delete code");
}
fs.writeFileSync('src/lib/firestoreService.ts', code);
