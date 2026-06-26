import fs from 'fs';
const file = 'src/pages/StockManagement.tsx';
let content = fs.readFileSync(file, 'utf8');

content = content.replace(/\{item\.hasSubCategories[\s\S]*?\)\s*:\s*null\}/, '');

fs.writeFileSync(file, content);
console.log("Removed subcategories UI");
