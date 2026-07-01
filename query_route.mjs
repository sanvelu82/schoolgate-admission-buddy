import { initializeApp } from "firebase/app";
import { getFirestore, doc, getDoc } from "firebase/firestore";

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

async function queryRoute() {
  const routeDoc = await getDoc(doc(db, "routes", "SVVR004"));
  if (routeDoc.exists()) {
    console.log("Route SVVR004 found!");
    console.log("Stops:", JSON.stringify(routeDoc.data().stopIds, null, 2));
    const stopsData = [];
    if (routeDoc.data().stopIds) {
        for (const stopId of routeDoc.data().stopIds) {
            const s = await getDoc(doc(db, "stops", stopId));
            if (s.exists()) {
                stopsData.push({id: s.id, ...s.data()});
            }
        }
    }
    console.log("Stops Data:", JSON.stringify(stopsData, null, 2));
  } else {
    console.log("Route SVVR004 not found!");
  }
  process.exit(0);
}

queryRoute().catch(console.error);
