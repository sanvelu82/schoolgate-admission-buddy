require('dotenv').config();
const { initializeApp } = require('firebase/app');
const { getFirestore, collection, query, where, getDocs, updateDoc, doc } = require('firebase/firestore');

const firebaseConfig = {
  apiKey: process.env.VITE_FIREBASE_API_KEY,
  authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.VITE_FIREBASE_APP_ID,
  databaseURL: process.env.VITE_FIREBASE_DATABASE_URL || "https://agenticai-recuitment-default-rtdb.asia-southeast1.firebasedatabase.app",
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

async function fixNandish() {
  console.log("Searching for S NANDISH...");
  const q = query(collection(db, 'students'), where('studentFullName', '==', 'S NANDISH'));
  const snap = await getDocs(q);
  
  if (snap.empty) {
    // Try uppercase/lowercase variations if exact match fails
    const all = await getDocs(collection(db, 'students'));
    for (const d of all.docs) {
      if (d.data().studentFullName?.toUpperCase().includes('NANDISH')) {
         console.log("Found:", d.id, d.data().studentFullName, "ParentId:", d.data().parentId);
         await updateDoc(doc(db, 'students', d.id), { parentId: "9943883792" });
         console.log("Fixed parentId to 9943883792");
      }
    }
  } else {
    for (const d of snap.docs) {
      console.log("Found exact:", d.id, "ParentId:", d.data().parentId);
      await updateDoc(doc(db, 'students', d.id), { parentId: "9943883792" });
      console.log("Fixed parentId to 9943883792");
    }
  }
}

fixNandish().then(() => process.exit(0)).catch(console.error);
