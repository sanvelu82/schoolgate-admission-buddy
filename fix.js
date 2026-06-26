import fs from 'fs';
let code = fs.readFileSync('src/lib/firestoreService.ts', 'utf8');

const targetUpload = `export async function uploadToCloudinary(
  dataUrl: string,
  publicId: string,
  folder: string
): Promise<string> {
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
    throw new Error(\`Cloudinary upload failed: \${res.status} — \${errBody?.error?.message ?? JSON.stringify(errBody)}\`);
  }
  const json = await res.json();
  return json.secure_url as string;
}`;

const replacementUpload = `export async function uploadToCloudinary(
  dataUrl: string,
  publicId: string,
  folder: string
): Promise<string> {
  try {
    const getSignature = httpsCallable(functions, "getCloudinarySignature");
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
    console.error("Signed upload failed, falling back to unsigned (may not overwrite)", err);
    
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

if (code.includes(targetUpload)) {
  code = code.replace(targetUpload, replacementUpload);
  console.log("Upload patched!");
} else {
  console.log("Could not find exact upload match! Using regex...");
  const regex = /export async function uploadToCloudinary[\s\S]*?return json\.secure_url as string;\n\}/;
  if (regex.test(code)) {
      code = code.replace(regex, replacementUpload);
      console.log("Upload patched via regex!");
  } else {
      console.log("FAILED to patch upload ToCloudinary");
  }
}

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
    const deleteAsset = httpsCallable(functions, "deleteCloudinaryAsset");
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
  console.log("Could not find exact delete match! Using regex...");
  const regex = /async function deleteFromCloudinary[\s\S]*?\/\/\s*Don't throw - continue with database cleanup\n\s*\}\n\}/;
  if (regex.test(code)) {
      code = code.replace(regex, replacementDelete);
      console.log("Delete patched via regex!");
  } else {
      console.log("FAILED to patch deleteFromCloudinary");
  }
}

fs.writeFileSync('src/lib/firestoreService.ts', code);
