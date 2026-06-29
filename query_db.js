const { initializeApp } = require('firebase/app');
const { getFirestore, collection, getDocs, query, where } = require('firebase/firestore');

const firebaseConfig = {
  projectId: 'demo-schoolgate', // Assuming local emulator
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

async function run() {
  const q = query(collection(db, "students"), where("studentFullName", "==", "SANDEEP V"));
  const snap = await getDocs(q);
  snap.forEach(doc => {
    console.log(doc.id, "=>", doc.data());
  });
}

// Since we are running outside the browser, this might fail if not using admin sdk.
// Alternatively I can just grep the source for firebase config and check emulator usage.
