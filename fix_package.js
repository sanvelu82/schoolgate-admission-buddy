import fs from 'fs';

const file = 'functions/package.json';
let content = fs.readFileSync(file, 'utf8');

content = content.replace(
  /"deploy": "npm run build && firebase deploy --only functions"/,
  `"deploy": "npm run build && npx firebase-tools deploy --only functions"`
);

content = content.replace(
  /"serve": "npm run build && firebase emulators:start --only functions"/,
  `"serve": "npm run build && npx firebase-tools emulators:start --only functions"`
);

fs.writeFileSync(file, content);
console.log("Fixed deploy script.");
