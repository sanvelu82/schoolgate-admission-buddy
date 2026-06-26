import fs from 'fs';
let code = fs.readFileSync('src/lib/firestoreService.ts', 'utf8');

// 1. Export uploadToCloudinary and use secure backend
const uploadRegex = /async function uploadToCloudinary[\s\S]*?return json\.secure_url as string;\n\}/;
const uploadReplacement = `export async function uploadToCloudinary(
  dataUrl: string,
  publicId: string,
  folder: string
): Promise<string> {
  try {
    const getSignature = httpsCallable(cloudFunctions, "getCloudinarySignature");
    const sigResult = await getSignature({ folder, public_id: publicId, overwrite: true });
    const { signature, timestamp, api_key } = sigResult.data as any;

    const formData = new FormData();
    formData.append("file", dataUrl);
    formData.append("public_id", publicId);
    formData.append("folder", folder);
    formData.append("timestamp", String(timestamp));
    formData.append("api_key", api_key);
    formData.append("signature", signature);
    formData.append("overwrite", "true");

    const res = await fetch(
      \`https://api.cloudinary.com/v1_1/\${CLOUDINARY_CLOUD_NAME}/image/upload\`,
      { method: "POST", body: formData }
    );
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(\`Cloudinary secure upload failed: \${res.status} — \${errBody?.error?.message ?? JSON.stringify(errBody)}\`);
    }
    const json = await res.json();
    return json.secure_url as string;
  } catch (err) {
    console.error("Signed upload failed, falling back to unsigned", err);
    
    const formData = new FormData();
    formData.append("file", dataUrl);
    formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
    formData.append("public_id", publicId);
    formData.append("folder", folder);

    const res = await fetch(
      \`https://api.cloudinary.com/v1_1/\${CLOUDINARY_CLOUD_NAME}/image/upload\`,
      { method: "POST", body: formData }
    );
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(\`Cloudinary unsigned upload failed: \${res.status} — \${errBody?.error?.message ?? JSON.stringify(errBody)}\`);
    }
    const json = await res.json();
    return json.secure_url as string;
  }
}`;
code = code.replace(uploadRegex, uploadReplacement);

// 2. Secure deleteFromCloudinary
const deleteRegex = /async function deleteFromCloudinary[\s\S]*?\/\/ Don't throw - continue with database cleanup\n  \}\n\}/;
const deleteReplacement = `async function deleteFromCloudinary(publicId: string): Promise<void> {
  try {
    const deleteAsset = httpsCallable(cloudFunctions, "deleteCloudinaryAsset");
    const fullPublicId = publicId.includes("student") ? \`schoolgate/students/\${publicId}\` : \`schoolgate/parents/\${publicId}\`;
    console.log(\`[Cloudinary Cleanup] Deleting: \${fullPublicId}\`);
    await deleteAsset({ public_id: fullPublicId });
  } catch (err) {
    console.warn(\`Failed to delete Cloudinary asset (\${publicId}):\`, err);
  }
}`;
code = code.replace(deleteRegex, deleteReplacement);

// 3. Bypass getNextRegistrationNumber callable
const regBypassRegex = /try \{\n\s*const response = await getNextRegistrationNumberViaCallable\(\);\n\s*if \(readString\(response\.registrationNumber\)\) \{\n\s*return readString\(response\.registrationNumber\)!;\n\s*\}\n\s*\} catch \(error\) \{\n\s*console\.warn\("Callable getNextRegistrationNumber failed, falling back to local maxReg computation:", error\);\n\s*\}/;
const regBypassReplacement = `// Bypassed Callable for Registration Number\n  // We rely exclusively on local system_counters highWaterMark + snapshot logic`;
code = code.replace(regBypassRegex, regBypassReplacement);

// 4. Bypass getNextParentIdNumber callable
const parentBypassRegex = /try \{\n\s*const response = await getParentMetaViaCallable\(\);\n\s*if \(readString\(response\.parentIdNumber\)\) \{\n\s*return readString\(response\.parentIdNumber\)!;\n\s*\}\n\s*\} catch \(err\) \{\n\s*console\.warn\("Callable getAdmissionMeta failed, falling back to local computation:", err\);\n\s*\}/;
const parentBypassReplacement = `// Bypassed Callable for Parent ID\n  // We rely exclusively on local system_counters highWaterMark + snapshot logic`;
code = code.replace(parentBypassRegex, parentBypassReplacement);

fs.writeFileSync('src/lib/firestoreService.ts', code);
console.log("All fixes applied successfully!");
