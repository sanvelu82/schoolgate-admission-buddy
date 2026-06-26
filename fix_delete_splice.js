import fs from 'fs';

const file = 'src/pages/StockManagement.tsx';
const lines = fs.readFileSync(file, 'utf8').split('\n');

const startIndex = lines.findIndex(line => line.includes('<div className="space-y-3">') && lines[lines.indexOf(line) + 1].includes('<div>') && lines[lines.indexOf(line) + 2].includes('{item.name}'));

if (startIndex !== -1) {
  const replacement = `                            <Button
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
                                  {item.hasSubCategories && item.subCategories && item.subCategories.length > 0 && (
                                    <div className="mt-2 space-y-1">
                                      {item.subCategories.map(sc => (
                                        <div key={sc.id} className="flex justify-between items-center text-xs text-slate-600 bg-white/60 px-2 py-1 rounded border border-slate-100">
                                          <span>{sc.name}</span>
                                          <span className="font-semibold">{sc.currentStock}</span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>`.split('\n');

  lines.splice(startIndex, 4, ...replacement); // Remove the 4 lines of original <div className="space-y-3"> ... </div>
  fs.writeFileSync(file, lines.join('\n'));
  console.log("Spliced successfully!");
} else {
  console.log("Could not find index!");
}
