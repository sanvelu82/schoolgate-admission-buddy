import crypto from 'crypto';

const CLOUDINARY_CLOUD_NAME = "drsasl2kt";
const CLOUDINARY_API_KEY = "925256894759128";
const CLOUDINARY_API_SECRET = "Qlrb0AgbJ95YByvbhBYiBsW3rxc";

const upload = async () => {
  const folder = "schoolgate/students";
  const public_id = "test_123_student";
  const overwrite = true;
  const timestamp = Math.round(new Date().getTime() / 1000);

  let paramsToSign = `folder=${folder}&overwrite=${overwrite}&public_id=${public_id}&timestamp=${timestamp}`;
  const signature = crypto.createHash("sha1").update(paramsToSign + CLOUDINARY_API_SECRET).digest("hex");

  const formData = new FormData();
  formData.append("file", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==");
  formData.append("public_id", public_id);
  formData.append("folder", folder);
  formData.append("timestamp", String(timestamp));
  formData.append("api_key", CLOUDINARY_API_KEY);
  formData.append("signature", signature);
  formData.append("overwrite", "true");

  try {
    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
      { method: "POST", body: formData }
    );
    if (!res.ok) {
      const errBody = await res.json();
      console.error("Failed:", errBody);
    } else {
      const json = await res.json();
      console.log("Success! secure_url:", json.secure_url);
    }
  } catch (err) {
    console.error("Error:", err);
  }
};
upload();
