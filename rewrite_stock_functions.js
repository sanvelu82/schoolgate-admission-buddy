import fs from 'fs';

const file = 'src/lib/stockService.ts';
let content = fs.readFileSync(file, 'utf8');

// createStockItem
const createRegex = /export async function createStockItem\([\s\S]*?return ref\.id;\n\}/;
content = content.replace(createRegex, `export async function createStockItem(input: CreateStockItemInput): Promise<string> {
  const openingStock = sanitizeCount(input.openingStock);
  
  let totalStock = openingStock;
  const subCategories = [];
  if (input.hasSubCategories && input.subCategories) {
    totalStock = input.subCategories.reduce((sum, sc) => sum + sanitizeCount(sc.openingStock), 0);
    input.subCategories.forEach(sc => {
      subCategories.push({
        id: sc.id,
        name: sc.name.trim(),
        currentStock: sanitizeCount(sc.openingStock)
      });
    });
  }

  const ref = await addDoc(collection(db, STOCK_ITEMS_COLLECTION), {
    name: input.name.trim(),
    category: input.category.trim(),
    unit: input.unit,
    currentStock: totalStock,
    isActive: true,
    hasSubCategories: input.hasSubCategories ?? false,
    subCategories,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (input.hasSubCategories && input.subCategories) {
    for (const sc of subCategories) {
      if (sc.currentStock > 0) {
        await addDoc(collection(db, STOCK_TRANSACTIONS_COLLECTION), {
          itemId: ref.id,
          itemName: input.name.trim(),
          subCategoryId: sc.id,
          subCategoryName: sc.name,
          type: "stock_in",
          quantity: sc.currentStock,
          remarks: "Opening stock",
          createdAt: serverTimestamp(),
        });
      }
    }
  } else if (totalStock > 0) {
    await addDoc(collection(db, STOCK_TRANSACTIONS_COLLECTION), {
      itemId: ref.id,
      itemName: input.name.trim(),
      type: "stock_in",
      quantity: totalStock,
      remarks: "Opening stock",
      createdAt: serverTimestamp(),
    });
  }

  return ref.id;
}`);

// addStock
const addStockRegex = /export async function addStock\([\s\S]*?\}\);\n\}/;
content = content.replace(addStockRegex, `export async function addStock(input: AddStockInput): Promise<void> {
  const quantity = sanitizeCount(input.quantity);
  if (quantity <= 0) throw new Error("Stock quantity must be greater than zero");

  const itemRef = doc(db, STOCK_ITEMS_COLLECTION, input.itemId);

  await runTransaction(db, async (tx) => {
    const itemSnap = await tx.get(itemRef);
    if (!itemSnap.exists()) throw new Error("Stock item not found");

    const item = toStockItem(itemSnap.id, itemSnap.data() as Record<string, unknown>);
    
    let updatedSubCategories = item.subCategories || [];
    let subCategoryName = undefined;
    
    if (item.hasSubCategories) {
      if (!input.subCategoryId) throw new Error("Sub-category must be selected");
      const scIndex = updatedSubCategories.findIndex(sc => sc.id === input.subCategoryId);
      if (scIndex === -1) throw new Error("Sub-category not found in item");
      
      subCategoryName = updatedSubCategories[scIndex].name;
      updatedSubCategories[scIndex] = {
        ...updatedSubCategories[scIndex],
        currentStock: updatedSubCategories[scIndex].currentStock + quantity
      };
    }

    tx.update(itemRef, {
      currentStock: item.currentStock + quantity,
      subCategories: updatedSubCategories,
      updatedAt: serverTimestamp(),
    });

    const movementRef = doc(collection(db, STOCK_TRANSACTIONS_COLLECTION));
    const txData: any = {
      itemId: item.id,
      itemName: item.name,
      type: "stock_in",
      quantity,
      remarks: input.remarks?.trim() || "Stock added",
      createdAt: serverTimestamp(),
    };
    if (item.hasSubCategories && input.subCategoryId) {
      txData.subCategoryId = input.subCategoryId;
      txData.subCategoryName = subCategoryName;
    }
    tx.set(movementRef, txData);
  });
}`);

fs.writeFileSync(file, content);
console.log("Replaced createStockItem and addStock!");
