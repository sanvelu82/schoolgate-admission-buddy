import fs from 'fs';

const file = 'src/pages/StockManagement.tsx';
let content = fs.readFileSync(file, 'utf8');

// handleAddStock
content = content.replace(
  /await addStock\(\{\n\s*itemId: addStockForm\.itemId,\n\s*quantity: addStockForm\.quantity,\n\s*remarks: addStockForm\.remarks,\n\s*\}\);/,
  `await addStock({
        itemId: addStockForm.itemId,
        subCategoryId: addStockForm.subCategoryId,
        quantity: addStockForm.quantity,
        remarks: addStockForm.remarks,
      });`
);

// handleBulkDistribution
content = content.replace(
  /await distributeStockToClass\(\{\n\s*itemId: bulkForm\.itemId,\n\s*classApplyingFor: bulkForm\.classApplyingFor,\n\s*quantityPerStudent: bulkForm\.quantityPerStudent,\n\s*remarks: bulkForm\.remarks,\n\s*\}\);/,
  `await distributeStockToClass({
        itemId: bulkForm.itemId,
        subCategoryId: bulkForm.subCategoryId,
        classApplyingFor: bulkForm.classApplyingFor,
        quantityPerStudent: bulkForm.quantityPerStudent,
        remarks: bulkForm.remarks,
      });`
);

// handleIndividualDistribution
content = content.replace(
  /await distributeStockToStudent\(\{\n\s*itemId: individualForm\.itemId,\n\s*quantity: individualForm\.quantity,\n\s*student: student,\n\s*remarks: individualForm\.remarks,\n\s*\}\);/,
  `await distributeStockToStudent({
            itemId: individualForm.itemId,
            subCategoryId: individualForm.subCategoryId,
            quantity: individualForm.quantity,
            student: student,
            remarks: individualForm.remarks,
          });`
);

fs.writeFileSync(file, content);
console.log("Handlers updated!");
