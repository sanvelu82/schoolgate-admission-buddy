import fs from 'fs';

const file = 'functions/src/index.ts';
let content = fs.readFileSync(file, 'utf8');

content = content.replace(
  /import \{ onCall \} from "firebase-functions\/v2\/https";/,
  `import { onCall } from "firebase-functions/v2/https";\nimport { onSchedule } from "firebase-functions/v2/scheduler";`
);

content = content.replace(
  /export const cleanupOldPickups = onSchedule\("every 24 hours", async \(event\) => \{/,
  `export const cleanupOldPickups = onSchedule("every 24 hours", async (event: any) => {`
);

fs.writeFileSync(file, content);
console.log("Added onSchedule import.");
