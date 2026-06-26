import fs from 'fs';

const file = 'src/pages/StockManagement.tsx';
let content = fs.readFileSync(file, 'utf8');

// 1. Imports
content = content.replace(
  /import \{ Boxes, LayoutDashboard, PackagePlus, ScanLine, Send, User, Users, X \} from "lucide-react";/,
  `import { Boxes, LayoutDashboard, PackagePlus, ScanLine, Send, User, Users, X, Trash2 } from "lucide-react";`
);
content = content.replace(
  /distributeStockToStudent,/,
  `distributeStockToStudent,\n  deleteStockItem,`
);

// 2. States
content = content.replace(
  /const NEW_ITEM_DEFAULT = \{\n  name: "",\n  category: "",\n  unit: "pcs" as StockUnit,\n  openingStock: 0,\n\};/,
  `const NEW_ITEM_DEFAULT = {
  name: "",
  category: "",
  unit: "pcs" as StockUnit,
  openingStock: 0,
  hasSubCategories: false,
  subCategories: [] as { id: string; name: string; openingStock: number }[],
};`
);
content = content.replace(
  /const \[addStockForm, setAddStockForm\] = useState\(\{ itemId: "", quantity: 0, remarks: "" \}\);/,
  `const [addStockForm, setAddStockForm] = useState({ itemId: "", subCategoryId: "", quantity: 0, remarks: "" });`
);
content = content.replace(
  /const \[bulkForm, setBulkForm\] = useState\(\{\n    itemId: "",\n    classApplyingFor: CLASS_OPTIONS\[0\] \|\| "",\n    quantityPerStudent: 1,\n    remarks: "",\n  \}\);/,
  `const [bulkForm, setBulkForm] = useState({
    itemId: "",
    subCategoryId: "",
    classApplyingFor: CLASS_OPTIONS[0] || "",
    quantityPerStudent: 1,
    remarks: "",
  });`
);
content = content.replace(
  /const \[individualForm, setIndividualForm\] = useState\(\{ itemId: "", quantity: 1, remarks: "" \}\);/,
  `const [individualForm, setIndividualForm] = useState({ itemId: "", subCategoryId: "", quantity: 1, remarks: "" });`
);

// 3. Delete Stock Handler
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

fs.writeFileSync(file, content);
console.log("Reapplied Part 1");
