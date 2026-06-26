import fs from 'fs';
const file = 'src/pages/StockManagement.tsx';
let lines = fs.readFileSync(file, 'utf8').split('\n');

const startIndex = lines.findIndex(line => line.includes('const NEW_ITEM_DEFAULT = {'));
if (startIndex !== -1) {
  lines.splice(startIndex, 6, 
    'const NEW_ITEM_DEFAULT = {',
    '  name: "",',
    '  category: "",',
    '  unit: "pcs" as StockUnit,',
    '  openingStock: 0,',
    '  hasSubCategories: false,',
    '  subCategories: [] as { id: string; name: string; openingStock: number }[],',
    '};'
  );
  fs.writeFileSync(file, lines.join('\n'));
  console.log("Fixed state!");
}
