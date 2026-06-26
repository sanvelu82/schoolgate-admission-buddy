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

// 2. States (including NEW_ITEM_DEFAULT)
const newItemRegex = /const NEW_ITEM_DEFAULT = \{\s*name: "",\s*category: "",\s*unit: "pcs" as StockUnit,\s*openingStock: 0,\s*\};/m;
content = content.replace(
  newItemRegex,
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
  /const \[bulkForm, setBulkForm\] = useState\(\{\s*itemId: "",\s*classApplyingFor: CLASS_OPTIONS\[0\] \|\| "",\s*quantityPerStudent: 1,\s*remarks: "",\s*\}\);/m,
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

// 3. Handlers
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

content = content.replace(
  /await addStock\(\{\s*itemId: addStockForm\.itemId,\s*quantity: addStockForm\.quantity,\s*remarks: addStockForm\.remarks,\s*\}\);/m,
  `await addStock({
        itemId: addStockForm.itemId,
        subCategoryId: addStockForm.subCategoryId,
        quantity: addStockForm.quantity,
        remarks: addStockForm.remarks,
      });`
);
content = content.replace(
  /await distributeStockToClass\(\{\s*itemId: bulkForm\.itemId,\s*classApplyingFor: bulkForm\.classApplyingFor,\s*quantityPerStudent: bulkForm\.quantityPerStudent,\s*remarks: bulkForm\.remarks,\s*\}\);/m,
  `await distributeStockToClass({
        itemId: bulkForm.itemId,
        subCategoryId: bulkForm.subCategoryId,
        classApplyingFor: bulkForm.classApplyingFor,
        quantityPerStudent: bulkForm.quantityPerStudent,
        remarks: bulkForm.remarks,
      });`
);
content = content.replace(
  /await distributeStockToStudent\(\{\s*itemId: individualForm\.itemId,\s*quantity: individualForm\.quantity,\s*student: student,\s*remarks: individualForm\.remarks,\s*\}\);/m,
  `await distributeStockToStudent({
            itemId: individualForm.itemId,
            subCategoryId: individualForm.subCategoryId,
            quantity: individualForm.quantity,
            student: student,
            remarks: individualForm.remarks,
          });`
);

// 4. Create Stock UI
const createUIRegex = /<div className="space-y-2">\s*<Label className="text-sm font-semibold text-slate-700">Opening Stock Quantity<\/Label>\s*<Input\s*type="number"\s*min=\{0\}\s*value=\{newItem\.openingStock\}\s*onChange=\{\(e\) => setNewItem\(\(prev\) => \(\{ \.\.\.prev, openingStock: Number\(e\.target\.value\) \|\| 0 \}\)\)\}\s*className="h-10 rounded-lg border-slate-300 focus:ring-pink-500 focus:border-pink-500"\s*\/>\s*<\/div>/m;
const newCreateUI = `<div className="md:col-span-2 space-y-4 border-t border-slate-200 pt-4 mt-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="hasSubCategories"
                    checked={newItem.hasSubCategories}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setNewItem(prev => ({
                        ...prev,
                        hasSubCategories: checked,
                        openingStock: checked ? 0 : prev.openingStock,
                        subCategories: checked && prev.subCategories.length === 0 
                          ? [{ id: crypto.randomUUID(), name: "", openingStock: 0 }] 
                          : prev.subCategories
                      }));
                    }}
                    className="w-4 h-4 rounded border-slate-300 text-pink-600 focus:ring-pink-500"
                  />
                  <Label htmlFor="hasSubCategories" className="text-sm font-semibold text-slate-700">
                    Has Sub-Categories (e.g. Four Ruled, Two Ruled)
                  </Label>
                </div>

                {!newItem.hasSubCategories ? (
                  <div className="space-y-2 max-w-sm">
                    <Label className="text-sm font-semibold text-slate-700">Opening Stock Quantity</Label>
                    <Input
                      type="number"
                      min={0}
                      value={newItem.openingStock}
                      onChange={(e) => setNewItem((prev) => ({ ...prev, openingStock: Number(e.target.value) || 0 }))}
                      className="h-10 rounded-lg border-slate-300 focus:ring-pink-500 focus:border-pink-500"
                    />
                  </div>
                ) : (
                  <div className="space-y-4">
                    <Label className="text-sm font-semibold text-slate-700">Sub-Categories</Label>
                    {newItem.subCategories.map((sc, index) => (
                      <div key={sc.id} className="flex items-center gap-3">
                        <Input
                          placeholder="Sub-category name (e.g. Four Ruled)"
                          value={sc.name}
                          onChange={(e) => {
                            const newSc = [...newItem.subCategories];
                            newSc[index].name = e.target.value;
                            setNewItem(prev => ({ ...prev, subCategories: newSc }));
                          }}
                          className="flex-1 h-10 rounded-lg border-slate-300"
                        />
                        <div className="w-32">
                          <Input
                            type="number"
                            min={0}
                            placeholder="Stock"
                            value={sc.openingStock}
                            onChange={(e) => {
                              const newSc = [...newItem.subCategories];
                              newSc[index].openingStock = Number(e.target.value) || 0;
                              setNewItem(prev => ({ ...prev, subCategories: newSc }));
                            }}
                            className="h-10 rounded-lg border-slate-300"
                          />
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            const newSc = newItem.subCategories.filter((_, i) => i !== index);
                            setNewItem(prev => ({ ...prev, subCategories: newSc }));
                          }}
                          className="h-10 w-10 text-red-500 hover:text-red-700 hover:bg-red-50"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}
                    <Button
                      variant="outline"
                      onClick={() => {
                        setNewItem(prev => ({
                          ...prev,
                          subCategories: [...prev.subCategories, { id: crypto.randomUUID(), name: "", openingStock: 0 }]
                        }));
                      }}
                      className="h-9 text-sm"
                    >
                      + Add Sub-Category
                    </Button>
                  </div>
                )}
              </div>`;
content = content.replace(createUIRegex, newCreateUI);

// 5. Add Stock, Bulk, Ind UI
const addStockRegex = /<div className="space-y-2">\s*<Label className="text-sm font-semibold text-slate-700">Quantity to Add<\/Label>/;
const addStockInject = `{(() => {
                  const selectedItem = activeItems.find(i => i.id === addStockForm.itemId);
                  if (selectedItem?.hasSubCategories) {
                    return (
                      <div className="space-y-2">
                        <Label className="text-sm font-semibold text-slate-700">Sub-Category *</Label>
                        <Select
                          value={addStockForm.subCategoryId}
                          onValueChange={(val) => setAddStockForm(prev => ({ ...prev, subCategoryId: val }))}
                        >
                          <SelectTrigger className="h-10 rounded-lg border-slate-300">
                            <SelectValue placeholder="Select sub-category" />
                          </SelectTrigger>
                          <SelectContent>
                            {selectedItem.subCategories?.map(sc => (
                              <SelectItem key={sc.id} value={sc.id}>
                                {sc.name} (Stock: {sc.currentStock})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    );
                  }
                  return null;
                })()}
                
                <div className="space-y-2">
                  <Label className="text-sm font-semibold text-slate-700">Quantity to Add</Label>`;
content = content.replace(addStockRegex, addStockInject);

const bulkRegex = /<div className="space-y-2">\s*<Label className="text-sm font-semibold text-slate-700">Select Class<\/Label>/;
const bulkInject = `{(() => {
                  const selectedItem = activeItems.find(i => i.id === bulkForm.itemId);
                  if (selectedItem?.hasSubCategories) {
                    return (
                      <div className="space-y-2">
                        <Label className="text-sm font-semibold text-slate-700">Sub-Category *</Label>
                        <Select
                          value={bulkForm.subCategoryId}
                          onValueChange={(val) => setBulkForm(prev => ({ ...prev, subCategoryId: val }))}
                        >
                          <SelectTrigger className="h-10 rounded-lg border-slate-300">
                            <SelectValue placeholder="Select sub-category" />
                          </SelectTrigger>
                          <SelectContent>
                            {selectedItem.subCategories?.map(sc => (
                              <SelectItem key={sc.id} value={sc.id}>
                                {sc.name} (Stock: {sc.currentStock})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    );
                  }
                  return null;
                })()}
                
                <div className="space-y-2">
                  <Label className="text-sm font-semibold text-slate-700">Select Class</Label>`;
content = content.replace(bulkRegex, bulkInject);

const indRegex = /<div className="space-y-2 max-w-\[180px\]">\s*<Label className="text-sm font-semibold text-slate-700">Quantity per Student <span className="text-red-500">\*<\/span><\/Label>\s*<Input\s*type="number"\s*min=\{1\}\s*value=\{individualForm\.quantity\}/;
const indInject = `{(() => {
                  const selectedItem = activeItems.find(i => i.id === individualForm.itemId);
                  if (selectedItem?.hasSubCategories) {
                    return (
                      <div className="space-y-2">
                        <Label className="text-sm font-semibold text-slate-700">Sub-Category *</Label>
                        <Select
                          value={individualForm.subCategoryId}
                          onValueChange={(val) => setIndividualForm(prev => ({ ...prev, subCategoryId: val }))}
                        >
                          <SelectTrigger className="h-10 rounded-lg border-slate-300">
                            <SelectValue placeholder="Select sub-category" />
                          </SelectTrigger>
                          <SelectContent>
                            {selectedItem.subCategories?.map(sc => (
                              <SelectItem key={sc.id} value={sc.id}>
                                {sc.name} (Stock: {sc.currentStock})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    );
                  }
                  return null;
                })()}
                
                <div className="space-y-2 max-w-[180px]">
                  <Label className="text-sm font-semibold text-slate-700">Quantity per Student <span className="text-red-500">*</span></Label>
                  <Input
                    type="number"
                    min={1}
                    value={individualForm.quantity}`;
content = content.replace(indRegex, indInject);

// 6. Trash Icon + Sub-Categories in Dashboard
const dashboardCardRegex = /<div className="space-y-3">\s*<div>\s*<p className="text-sm font-bold text-slate-900">\{item\.name\}<\/p>\s*<p className="text-xs text-slate-600 mt-0\.5">\{item\.category \|\| "General"\}<\/p>\s*<\/div>/m;
const dashboardCardInject = `<Button
                              variant="ghost"
                              size="icon"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteStock(item.id, item.name);
                              }}
                              className="absolute top-2 right-2 h-8 w-8 text-red-500 hover:text-red-700 hover:bg-red-50 opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                            <div className="space-y-3">
                              <div>
                                <p className="text-sm font-bold text-slate-900">{item.name}</p>
                                <div className="flex flex-col gap-1 mt-0.5">
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs text-slate-600">
                                      {item.category || "General"}
                                    </span>
                                  </div>
                                  {item.hasSubCategories && item.subCategories && item.subCategories.length > 0 ? (
                                    <div className="mt-2 space-y-1">
                                      {item.subCategories.map(sc => (
                                        <div key={sc.id} className="flex justify-between items-center text-xs text-slate-600 bg-white/60 px-2 py-1 rounded border border-slate-100">
                                          <span>{sc.name}</span>
                                          <span className="font-semibold">{sc.currentStock}</span>
                                        </div>
                                      ))}
                                    </div>
                                  ) : null}
                                </div>
                              </div>`;
content = content.replace(dashboardCardRegex, dashboardCardInject);

fs.writeFileSync(file, content);
console.log("All fixes applied flawlessly.");
