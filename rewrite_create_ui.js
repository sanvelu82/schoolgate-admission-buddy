import fs from 'fs';

const file = 'src/pages/StockManagement.tsx';
let content = fs.readFileSync(file, 'utf8');

const createUIRegex = /<div className="space-y-2">\s*<Label className="text-sm font-semibold text-slate-700">Opening Stock Quantity<\/Label>\s*<Input\s*type="number"\s*min=\{0\}\s*value=\{newItem\.openingStock\}\s*onChange=\{\(e\) => setNewItem\(\(prev\) => \(\{ \.\.\.prev, openingStock: Number\(e\.target\.value\) \|\| 0 \}\)\)\}\s*className="h-10 rounded-lg border-slate-300 focus:ring-pink-500 focus:border-pink-500"\s*\/>\s*<\/div>/;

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

fs.writeFileSync(file, content);
console.log("Create UI updated!");
