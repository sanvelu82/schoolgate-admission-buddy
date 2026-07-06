import { initializeApp } from "firebase/app";
import { getFirestore, collection, addDoc } from "firebase/firestore";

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

async function seedMarks() {
  const marksCol = collection(db, "marks");
  
  const studentId = "2330001";
  const numRecords = 15;
  const now = new Date();

  console.log(`Seeding ${numRecords} marks for student ${studentId}...`);

  for (let i = 0; i < numRecords; i++) {
    const d = new Date(now);
    // Subtract weeks
    d.setDate(d.getDate() - (i + 1) * 7);
    
    // Generate random score between 10 and 100
    const maxScore = 100;
    const score = Math.floor(Math.random() * (maxScore - 40 + 1)) + 40; // 40 to 100
    
    const monthStr = d.toLocaleString('default', { month: 'short' }).toUpperCase();
    const weekNo = Math.floor((d.getDate() - 1) / 7) + 1;

    const data = {
      className: "II",
      date: d.toISOString(),
      description: "Auto generated mark",
      maxScore: maxScore,
      score: score,
      section: "A",
      studentId: studentId,
      subject: ["Maths", "Science", "English", "History"][Math.floor(Math.random() * 4)],
      teacherId: "SVVF06",
      title: `${monthStr} (Week ${weekNo})`,
      type: "exam_mark"
    };

    await addDoc(marksCol, data);
    console.log(`Added record ${i + 1}: ${data.title} - Score: ${data.score}`);
  }

  console.log("Done!");
  process.exit(0);
}

seedMarks().catch(console.error);
