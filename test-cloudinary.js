import fs from 'fs';

async function test() {
  // 1x1 transparent png
  const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  const formData = new FormData();
  formData.append("file", dataUrl);
  formData.append("upload_preset", "schoolgate_unsigned");
  formData.append("public_id", "test_student_overwrite");
  formData.append("folder", "schoolgate/test");

  try {
    const res = await fetch("https://api.cloudinary.com/v1_1/drsasl2kt/image/upload", {
      method: "POST",
      body: formData
    });
    const json = await res.json();
    console.log("Status:", res.status);
    console.log("Response:", JSON.stringify(json, null, 2));
  } catch (err) {
    console.error(err);
  }
}
test();
