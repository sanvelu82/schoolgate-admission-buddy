import fs from 'fs';

const file = 'src/pages/StockManagement.tsx';
let content = fs.readFileSync(file, 'utf8');

const addStockRegex = /<div className="space-y-2">\s*<Label className="text-sm font-semibold text-slate-700">Quantity to Add\*<\/Label>/;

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
                  <Label className="text-sm font-semibold text-slate-700">Quantity to Add*</Label>`;

content = content.replace(addStockRegex, addStockInject);

const bulkRegex = /<div className="space-y-2">\s*<Label className="text-sm font-semibold text-slate-700">Class applying for\*<\/Label>/;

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
                  <Label className="text-sm font-semibold text-slate-700">Class applying for*</Label>`;

content = content.replace(bulkRegex, bulkInject);


const indRegex = /<div className="space-y-2">\s*<Label className="text-sm font-semibold text-slate-700">Quantity per student\*<\/Label>\s*<Input\s*type="number"\s*min=\{1\}\s*value=\{individualForm\.quantity\}/;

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
                
                <div className="space-y-2">
                  <Label className="text-sm font-semibold text-slate-700">Quantity per student*</Label>
                  <Input
                    type="number"
                    min={1}
                    value={individualForm.quantity}`;

content = content.replace(indRegex, indInject);


fs.writeFileSync(file, content);
console.log("Add, Bulk, Ind UI updated!");
