import fs from 'fs';

const file = 'functions/src/index.ts';
let content = fs.readFileSync(file, 'utf8');

if (!content.includes('import { onSchedule }')) {
  content = content.replace(
    /import \{ onCall, HttpsError \} from "firebase-functions\/v2\/https";/,
    `import { onCall, HttpsError } from "firebase-functions/v2/https";\nimport { onSchedule } from "firebase-functions/v2/scheduler";`
  );
  fs.writeFileSync(file, content);
  console.log("Added onSchedule import.");
} else {
  console.log("onSchedule already imported.");
}
