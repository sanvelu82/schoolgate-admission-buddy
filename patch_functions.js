import fs from 'fs';

const file = 'functions/src/index.ts';
let content = fs.readFileSync(file, 'utf8');

const cleanupFunction = `
// ─── Pickup Cleanup ─────────────────────────────────────────────────────────

export const cleanupOldPickups = onSchedule("every 24 hours", async (event) => {
  const threeDaysAgo = new Date();
  threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

  const snapshot = await firestore
    .collection("pickups")
    .where("createdAt", "<", threeDaysAgo)
    .get();

  if (snapshot.empty) {
    console.log("No old pickups found to delete.");
    return;
  }

  const batch = firestore.batch();
  let count = 0;

  snapshot.docs.forEach((docSnap) => {
    batch.delete(docSnap.ref);
    count++;
  });

  await batch.commit();
  console.log(\`Successfully deleted \${count} old pickup records.\`);
});
`;

if (!content.includes("export const cleanupOldPickups")) {
  content += "\n" + cleanupFunction;
  fs.writeFileSync(file, content);
  console.log("Added cleanupOldPickups to functions/src/index.ts");
} else {
  console.log("cleanupOldPickups already exists in functions/src/index.ts");
}
