import fs from 'fs';
const file = 'src/pages/StockManagement.tsx';
let content = fs.readFileSync(file, 'utf8');

content = content.replace(
  /deleteStockItem,\n  deleteStockItem,/,
  `deleteStockItem,`
);

content = content.replace(
  /async function handleDeleteStock\(itemId: string, itemName: string\) \{\n    if \(!window.confirm\(`Are you sure you want to delete "\$\{itemName\}"\?`\)\) return;\n    try \{\n      await deleteStockItem\(itemId\);\n      toast.success\(`"\$\{itemName\}" deleted`\);\n    \} catch \(err\) \{\n      toast.error\("Failed to delete stock item"\);\n    \}\n  \}\n\n  async function handleDeleteStock\(itemId: string, itemName: string\) \{/,
  `async function handleDeleteStock(itemId: string, itemName: string) {`
);

fs.writeFileSync(file, content);
console.log("Fixed duplicates!");
