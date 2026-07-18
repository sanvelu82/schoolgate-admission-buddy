import { initializeApp } from "firebase/app";
import { getFirestore, doc, getDoc, getDocs, collection, query, where } from "firebase/firestore";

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
    console.log(`  Driver ID: ${data.driverId || data.driver_id || 'N/A'}`);
    console.log(`  Driver Name: ${data.driverName || 'N/A'}`);
    console.log(`  Driver Phone: ${data.driverPhone || data.phone || 'N/A'}`);
    console.log(`  Assigned Driver: ${data.assignedDriver || 'N/A'}`);
    console.log(`  Raw keys:`, Object.keys(data).filter(k => k.toLowerCase().includes('driver')));
    console.log('---');
  });

  process.exit(0);
}

check().catch(console.error);
