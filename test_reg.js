const admin = require('firebase-admin');
const serviceAccount = require('./.firebase/schoolgate-7d121-firebase-adminsdk-hsw5a-8b8393e8e2.json');

// Check if we can initialize
try {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
} catch(e) {}

const db = admin.firestore();
async function run() {
  const snap = await db.collection('students').get();
  console.log(`Found ${snap.size} students`);
  const regNos = {};
  snap.forEach(doc => {
    const data = doc.data();
    if (data.registrationNumber) {
      if (regNos[data.registrationNumber]) {
        console.log(`Duplicate registration number: ${data.registrationNumber} (Docs: ${regNos[data.registrationNumber]}, ${doc.id})`);
      }
      regNos[data.registrationNumber] = doc.id;
    }
  });
}
run();
