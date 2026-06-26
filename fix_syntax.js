import fs from 'fs';

const file = 'src/pages/StockManagement.tsx';
let lines = fs.readFileSync(file, 'utf8').split('\n');

// Find the line that has the duplicate </div> around 750
const index = lines.findIndex((line, i) => line.trim() === '</div>' && lines[i+1].trim() === '</div>' && lines[i+2].trim() === '' && lines[i+3].trim() === '{/* Stock Level Bar */}');

if (index !== -1) {
  lines.splice(index, 1);
  fs.writeFileSync(file, lines.join('\n'));
  console.log("Syntax fixed!");
} else {
  console.log("Could not find syntax error lines.");
}
