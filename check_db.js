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
  // Check the specific ID 2330003
  const docRef = doc(db, "students", "2330003");
  const snap = await getDoc(docRef);
  console.log("Document 2330003 exists?", snap.exists());
  if (snap.exists()) {
    console.log("Data for 2330003:", snap.data());
  }

  // Check if a student with registration number 2633007 exists
  const q = query(collection(db, "students"), where("registrationNumber", "==", "2633007"));
  const docs = await getDocs(q);
  console.log("Students with reg 2633007:", docs.docs.length);
  docs.forEach(d => {
    console.log("Found reg 2633007 at ID:", d.id);
  });

  // What about admission number 706?
  const q2 = query(collection(db, "students"), where("admissionNumber", "==", "706"));
  const docs2 = await getDocs(q2);
  console.log("Students with adm 706:", docs2.docs.length);
  docs2.forEach(d => {
    console.log("Found adm 706 at ID:", d.id);
  });

  process.exit(0);
}

check().catch(console.error);
