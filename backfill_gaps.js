import { initializeApp } from "firebase/app";
import { getFirestore, collection, getDocs, doc, setDoc } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyApMzMRKoITLEaNdQDM0V9ycb1FNq7W45s",
  authDomain: "agenticai-recuitment.firebaseapp.com",
  projectId: "agenticai-recuitment",
  storageBucket: "agenticai-recuitment.firebasestorage.app",
  messagingSenderId: "909807254330",
  appId: "1:909807254330:web:e2f96f759fff0a22ccae03",
  databaseURL: "https://agenticai-recuitment-default-rtdb.asia-southeast1.firebasedatabase.app",
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

async function run() {
  const coll = collection(db, "students");
  const snapshot = await getDocs(coll);
  
  const serialsByPrefix = {};

  snapshot.docs.forEach(doc => {
    const data = doc.data();
    const regNo = String(data.registrationNumber ?? "").trim();
    if (regNo.length >= 7) {
      const prefix = regNo.slice(0, 4); // e.g. 2633
      const serialStr = regNo.slice(4);
      if (/^\d+$/.test(serialStr)) {
        if (!serialsByPrefix[prefix]) serialsByPrefix[prefix] = new Set();
        serialsByPrefix[prefix].add(parseInt(serialStr, 10));
      }
    }
  });

  for (const [prefix, usedSet] of Object.entries(serialsByPrefix)) {
    const maxSerial = Math.max(...Array.from(usedSet));
    const availableGaps = [];
    
    // Check all numbers from 1 up to maxSerial
    for (let i = 1; i < maxSerial; i++) {
      if (!usedSet.has(i)) {
        availableGaps.push(i);
      }
    }

    if (availableGaps.length > 0) {
      console.log(`Prefix: ${prefix}, Max: ${maxSerial}, Gaps:`, availableGaps);
      const counterRef = doc(db, "counters", `REG_${prefix}`);
      await setDoc(counterRef, { availableGaps }, { merge: true });
      console.log(`Updated counters/REG_${prefix} with availableGaps`);
    } else {
      console.log(`Prefix: ${prefix}, Max: ${maxSerial}, No gaps found.`);
    }
  }

  console.log("Finished gap detection and update.");
  process.exit(0);
}

run().catch(console.error);
