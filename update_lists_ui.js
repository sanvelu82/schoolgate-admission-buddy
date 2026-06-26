import fs from 'fs';

const file = 'src/pages/StockManagement.tsx';
let content = fs.readFileSync(file, 'utf8');

const itemCardRegex = /<h3 className="font-semibold text-slate-800">\{item\.name\}<\/h3>\s*<div className="flex items-center gap-2 mt-1">\s*<span className="text-xs font-medium px-2 py-0\.5 rounded-md bg-slate-100 text-slate-600">\s*\{item\.category\}\s*<\/span>\s*<span className="text-xs font-medium text-slate-500">\s*\{item\.unit\}\s*<\/span>\s*<\/div>/;

const itemCardInject = `<h3 className="font-semibold text-slate-800">{item.name}</h3>
                          <div className="flex flex-col gap-1 mt-1">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                                {item.category}
                              </span>
                              <span className="text-xs font-medium text-slate-500">
                                {item.unit}
                              </span>
                            </div>
                            {item.hasSubCategories && item.subCategories && item.subCategories.length > 0 && (
                              <div className="mt-2 space-y-1">
                                {item.subCategories.map(sc => (
                                  <div key={sc.id} className="flex justify-between items-center text-xs text-slate-600 bg-slate-50 px-2 py-1 rounded">
                                    <span>{sc.name}</span>
                                    <span className="font-semibold">{sc.currentStock}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>`;

content = content.replace(itemCardRegex, itemCardInject);


const txCardRegex = /<p className="font-medium text-slate-900">\{tx\.itemName\}<\/p>\s*<p className="text-xs text-slate-500 mt-0\.5">\{new Date\(tx\.createdAt as string\)\.toLocaleString\(\)\}<\/p>\s*<\/div>/;

const txCardInject = `<p className="font-medium text-slate-900">
                          {tx.itemName}
                          {tx.subCategoryName && <span className="text-slate-500 font-normal"> ({tx.subCategoryName})</span>}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">{new Date(tx.createdAt as string).toLocaleString()}</p>
                      </div>`;

content = content.replace(txCardRegex, txCardInject);

fs.writeFileSync(file, content);
console.log("Lists UI updated!");
