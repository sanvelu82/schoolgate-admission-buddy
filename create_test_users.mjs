import { initializeApp } from "firebase/app";
import { getFirestore, doc, setDoc, serverTimestamp } from "firebase/firestore";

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

async function main() {
  console.log("Creating test parent...");
  await setDoc(doc(db, "parents", "PARENT001"), {
    parentName: "Play Store Reviewer",
    phone: "9876543210",
    pin: "123456",
    email: "reviewer@schoolgate.local",
    createdAt: serverTimestamp(),
  });

  console.log("Creating test driver...");
  await setDoc(doc(db, "staff", "DRIVER001"), {
    name: "Test Driver Reviewer",
    phone: "9876543211",
    pin: "654321",
    email: "driver.reviewer@schoolgate.local",
    role: "driver",
    assignedBusNumber: "BUS-REVIEW",
    isActive: true,
    createdAt: serverTimestamp(),
  });

  console.log("Creating test student for parent...");
  await setDoc(doc(db, "students", "STUDENT_REVIEW_001"), {
    firstName: "Reviewer",
    lastName: "Student",
    parentId: "PARENT001",
    grade: "Grade 1",
    busNumber: "BUS-REVIEW",
    createdAt: serverTimestamp(),
  });

  console.log("Done!");
  process.exit(0);
}

main().catch(console.error);
