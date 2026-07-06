const { initializeApp } = require('firebase/app');
const { getFirestore, collection, getDocs, query, where, connectFirestoreEmulator } = require('firebase/firestore');

const app = initializeApp({ projectId: 'demo-schoolgate' });
const db = getFirestore(app);
connectFirestoreEmulator(db, '127.0.0.1', 8080);

async function run() {
  const q = query(collection(db, "feeBills"), where("regNo", "==", "2330001"));
  const snap = await getDocs(q);
  snap.forEach(doc => console.log(doc.id, "=>", doc.data()));
  process.exit(0);
}
run();
