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

async function createPlayStoreUsers() {
  console.log("Creating Play Store Parent...");
  await setDoc(doc(db, "parents", "PLAYSTORE_PARENT"), {
    id: "PLAYSTORE_PARENT",
    parentName: "PlayStore Parent",
    phone: "0000000001",
    pin: "123456",
    email: "playstore.parent@schoolgate.local",
    createdAt: serverTimestamp(),
  });

  console.log("Creating Play Store Student for Parent...");
  await setDoc(doc(db, "students", "PLAYSTORE_STUDENT"), {
    id: "PLAYSTORE_STUDENT",
    firstName: "PlayStore",
    lastName: "Student",
    parentId: "PLAYSTORE_PARENT",
    grade: "Grade 1",
    busId: "tn29dw7992",
    busNumber: "BUS-PLAYSTORE",
    targetStopId: "SVVSP003",
    createdAt: serverTimestamp(),
  });

  console.log("Creating Play Store Teacher...");
  await setDoc(doc(db, "staff", "PLAYSTORE_TEACHER"), {
    id: "PLAYSTORE_TEACHER",
    name: "PlayStore Teacher",
    role: "teacher",
    phone: "0000000002",
    pin: "123456",
    email: "playstore.teacher@schoolgate.local",
    needsTransport: true,
    assignedBusId: "tn29dw7992",
    assignedBusNumber: "BUS-PLAYSTORE",
    targetStopId: "SVVSP003",
    isActive: true,
    createdAt: serverTimestamp(),
  });

  console.log("Creating Play Store Transport Admin...");
  await setDoc(doc(db, "staff", "PLAYSTORE_ADMIN"), {
    id: "PLAYSTORE_ADMIN",
    name: "PlayStore Admin",
    role: "transport_admin",
    phone: "0000000003",
    pin: "123456",
    email: "playstore.admin@schoolgate.local",
    isActive: true,
    createdAt: serverTimestamp(),
  });

  console.log("Creating Play Store Driver...");
  await setDoc(doc(db, "staff", "PLAYSTORE_DRIVER"), {
    id: "PLAYSTORE_DRIVER",
    name: "PlayStore Driver",
    role: "driver",
    phone: "0000000004",
    pin: "123456",
    email: "playstore.driver@schoolgate.local",
    assignedBusId: "tn29dw7992",
    assignedBusNumber: "BUS-PLAYSTORE",
    isActive: true,
    createdAt: serverTimestamp(),
  });

  console.log("Successfully created all dummy users for Google Play Store testing.");
  process.exit(0);
}

createPlayStoreUsers().catch(console.error);
