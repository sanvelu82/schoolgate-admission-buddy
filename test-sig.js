import { initializeApp } from "firebase/app";
import { getFunctions, httpsCallable } from "firebase/functions";
import dotenv from "dotenv";

dotenv.config({ path: "functions/.env" });

const firebaseConfig = {
  projectId: "agenticai-recuitment",
};

const app = initializeApp(firebaseConfig);
const cloudFunctions = getFunctions(app, "asia-southeast1");

const testSig = async () => {
  try {
    const getSignature = httpsCallable(cloudFunctions, "getCloudinarySignature");
    const sigResult = await getSignature({ folder: "test", public_id: "test", overwrite: true });
    console.log(sigResult.data);
  } catch (err) {
    console.error("Error calling function:", err);
  }
};
testSig();
