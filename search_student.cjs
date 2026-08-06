const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const serviceAccount = require('./serviceAccountKey.json');
initializeApp({
  credential: cert(serviceAccount)
});

const db = getFirestore();

async function search() {
    const number = "9566315168";
    console.log(`Searching for students with number: ${number}`);
    
    const studentsRef = db.collection('students');
    const snapshot = await studentsRef.get();
    
    let matches = [];
    
    snapshot.forEach(doc => {
        const data = doc.data();
        const fMob = data.fatherMobile || "";
        const mMob = data.motherMobile || "";
        const pMob = data.phone || "";
        
        if (fMob.includes(number) || mMob.includes(number) || pMob.includes(number)) {
            matches.push({
                id: doc.id,
                name: data.studentFullName || data.name,
                fatherName: data.fatherName,
                motherName: data.motherName,
                fatherMobile: fMob,
                motherMobile: mMob,
                regNo: data.registrationNumber
            });
        }
    });
    
    console.log(JSON.stringify(matches, null, 2));
}

search().catch(console.error);
