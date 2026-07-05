const admin = require("firebase-admin");
admin.initializeApp({ projectId: "schoolgate-6e0fa" });
admin.firestore().collection("students").get().then(snap => {
  snap.docs.forEach(d => console.log(d.id, d.data().className, d.data().section));
  process.exit(0);
}).catch(console.error);
