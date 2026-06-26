import fs from 'fs';
let code = fs.readFileSync('src/lib/firestoreService.ts', 'utf8');

const replacementUpload = `export async function uploadToCloudinary(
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

const lines = code.split('\n');
const startIdx = 30; // 0-indexed for line 31
const endIdx = 52;   // 0-indexed for line 52

lines.splice(startIdx, endIdx - startIdx, replacementUpload);
code = lines.join('\n');

fs.writeFileSync('src/lib/firestoreService.ts', code);
console.log("Successfully replaced uploadToCloudinary via splice!");
