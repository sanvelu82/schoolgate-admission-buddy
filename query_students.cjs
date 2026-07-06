const { initializeApp } = require('firebase/app');
const { getFirestore, collection, getDocs, connectFirestoreEmulator } = require('firebase/firestore');

const app = initializeApp({ projectId: 'demo-schoolgate' });
const db = getFirestore(app);
connectFirestoreEmulator(db, '127.0.0.1', 8080);

async function checkStudents() {
  const snapshot = await getDocs(collection(db, 'students'));
  snapshot.docs.slice(0, 5).forEach(doc => {
    const data = doc.data();
    if (data.transportRequired === 'yes') {
      console.log(doc.id, 'vanNumber:', data.vanNumber, 'pickupLocation:', data.pickupLocation);
    }
  });
}
checkStudents().catch(console.error);
