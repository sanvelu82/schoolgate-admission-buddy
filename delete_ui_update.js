import fs from 'fs';

const file = 'src/pages/StockManagement.tsx';
let content = fs.readFileSync(file, 'utf8');

// Imports
content = content.replace(
  /import \{ Boxes, LayoutDashboard, PackagePlus, ScanLine, Send, User, Users, X \} from "lucide-react";/,
  `import { Boxes, LayoutDashboard, PackagePlus, ScanLine, Send, User, Users, X, Trash2 } from "lucide-react";`
);

content = content.replace(
  /distributeStockToStudent,/,
  `distributeStockToStudent,\n  deleteStockItem,`
);

// Add handleDeleteStock
content = content.replace(
  /async function handleBulkDistribution\(\) \{/,
  `async function handleDeleteStock(itemId: string, itemName: string) {
    if (!window.confirm(\`Are you sure you want to delete "\${itemName}"?\`)) return;
    try {
      await deleteStockItem(itemId);
      toast.success(\`"\${itemName}" deleted\`);
    } catch (err) {
      toast.error("Failed to delete stock item");
    }
  }

  async function handleBulkDistribution() {`
);

// Add Delete Button to item card
const itemCardRegex = /\{item\.hasSubCategories && item\.subCategories && item\.subCategories\.length > 0 && \(/;

const newCardCode = `</div>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDeleteStock(item.id, item.name)}
                            className="absolute top-2 right-2 h-8 w-8 text-red-500 hover:text-red-700 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                          {item.hasSubCategories && item.subCategories && item.subCategories.length > 0 && (`;

content = content.replace(itemCardRegex, newCardCode);

// Add group class to the card so group-hover works
content = content.replace(
  /<div key=\{item\.id\} className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow">/,
  `<div key={item.id} className="relative group bg-white border border-slate-200 rounded-xl p-4 shadow-sm hover:shadow-md transition-shadow">`
);

fs.writeFileSync(file, content);
console.log("Delete UI injected!");
