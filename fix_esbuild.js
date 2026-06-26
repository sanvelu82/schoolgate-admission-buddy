import fs from 'fs';
const file = 'src/pages/StockManagement.tsx';
let content = fs.readFileSync(file, 'utf8');

content = content.replace(
  /item\.hasSubCategories && item\.subCategories && item\.subCategories\.length > 0 && \(/g,
  `item.hasSubCategories && item.subCategories && item.subCategories.length > 0 ? (`
);
content = content.replace(
  /                                    <\/div>\n                                  \)\}/g,
  `                                    </div>\n                                  ) : null}`
);

fs.writeFileSync(file, content);
console.log("Fixed esbuild bug!");
