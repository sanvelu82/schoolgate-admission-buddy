import { initializeApp } from "firebase/app";
import { getFirestore, getDocs, collection } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyApMzMRKoITLEaNdQDM0V9ycb1FNq7W45s",
  authDomain: "agenticai-recuitment.firebaseapp.com",
  projectId: "agenticai-recuitment",
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

async function check() {
  const docs = await getDocs(collection(db, "buses"));
  docs.forEach(d => {
    const data = d.data();
    console.log(`Bus: ${data.number || d.id}`);
    console.log(`  Driver value:`, typeof data.driver === 'object' ? JSON.stringify(data.driver) : data.driver);
  });
  process.exit(0);
}

check().catch(console.error);
