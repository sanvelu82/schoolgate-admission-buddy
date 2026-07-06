import { initializeApp } from "firebase/app";
import { getFirestore, collection, query, where, getDocs } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyApMzMRKoITLEaNdQDM0V9ycb1FNq7W45s",
  authDomain: "agenticai-recuitment.firebaseapp.com",
  projectId: "agenticai-recuitment",
  storageBucket: "agenticai-recuitment.firebasestorage.app",
  messagingSenderId: "909807254330",
  appId: "1:909807254330:web:e2f96f759fff0a22ccae03",
  databaseURL: "https://agenticai-recuitment-default-rtdb.asia-southeast1.firebasedatabase.app"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

async function run() {
  const q = query(collection(db, "students"), where("admissionNumber", "==", "2330001"));
  const snap = await getDocs(q);
  snap.forEach(doc => {
    console.log("Student 2330001:", doc.data());
  });
  process.exit(0);
}

run().catch(console.error);
