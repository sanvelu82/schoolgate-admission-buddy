const fs = require('fs');
const path = require('path');

const fsPath = path.join(__dirname, 'src/lib/firestoreService.ts');
let fsCode = fs.readFileSync(fsPath, 'utf8');

const regex = /throw new Error\(\`Cannot update: Another student already has Registration Number \$\{reg\}\`\);/;

const replacement = `throw new Error(\`Cannot update: Registration Number conflict. Tried to update \${id} to \${reg}, but \${reg} already exists.\`);`;

fsCode = fsCode.replace(regex, replacement);
fs.writeFileSync(fsPath, fsCode);
console.log("Updated error message");
