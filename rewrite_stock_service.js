import fs from 'fs';

const file = 'src/lib/stockService.ts';
let content = fs.readFileSync(file, 'utf8');

// 1. Types
content = content.replace(
  /export interface StockItem \{/,
  `export interface StockSubCategory {
  id: string;
  name: string;
  currentStock: number;
}

export interface StockItem {`
);

content = content.replace(
  /currentStock: number;\n  isActive: boolean;\n\}/,
  `currentStock: number;
  isActive: boolean;
  hasSubCategories?: boolean;
  subCategories?: StockSubCategory[];
}`
);

content = content.replace(
  /itemName: string;\n  type:/,
  `itemName: string;
  subCategoryId?: string;
  subCategoryName?: string;
  type:`
);

content = content.replace(
  /openingStock: number;\n\}/,
  `openingStock: number;
  hasSubCategories?: boolean;
  subCategories?: { id: string; name: string; openingStock: number }[];
}`
);

content = content.replace(
  /itemId: string;\n  quantity: number;/,
  `itemId: string;
  subCategoryId?: string;
  quantity: number;`
);

content = content.replace(
  /itemId: string;\n  classApplyingFor: string;/,
  `itemId: string;
  subCategoryId?: string;
  classApplyingFor: string;`
);

content = content.replace(
  /itemId: string;\n  quantity: number;\n  student/,
  `itemId: string;
  subCategoryId?: string;
  quantity: number;
  student`
);

// 2. toStockItem
content = content.replace(
  /isActive: Boolean\(data.isActive \?\? true\),\n  \};/,
  `isActive: Boolean(data.isActive ?? true),
    hasSubCategories: Boolean(data.hasSubCategories ?? false),
    subCategories: (data.subCategories as StockSubCategory[]) || [],
  };`
);

fs.writeFileSync(file, content);
console.log("Replaced types and toStockItem!");
