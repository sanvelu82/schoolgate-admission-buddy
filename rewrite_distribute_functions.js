import fs from 'fs';

const file = 'src/lib/stockService.ts';
let content = fs.readFileSync(file, 'utf8');

// distributeStockToClass
const distClassRegex = /export async function distributeStockToClass\([\s\S]*?return \{ recipientsCount, totalIssued \};\n\}/;
content = content.replace(distClassRegex, `export async function distributeStockToClass(input: DistributeBulkInput): Promise<{ recipientsCount: number; totalIssued: number }> {
  const classApplyingFor = input.classApplyingFor.trim();
  const quantityPerStudent = sanitizeCount(input.quantityPerStudent);

  if (!classApplyingFor) throw new Error("Class is required");
  if (quantityPerStudent <= 0) throw new Error("Quantity per student must be greater than zero");

  const studentsQ = query(
    collection(db, STUDENTS_COLLECTION),
    where("classApplyingFor", "==", classApplyingFor),
  );
  const studentSnapshot = await getDocs(studentsQ);
  const recipientsCount = studentSnapshot.size;

  if (recipientsCount === 0) {
    throw new Error("No students found in selected class");
  }

  const totalIssued = recipientsCount * quantityPerStudent;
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
      
      if (updatedSubCategories[scIndex].currentStock < totalIssued) {
        throw new Error(\`Insufficient stock in sub-category. Available \${updatedSubCategories[scIndex].currentStock}, required \${totalIssued}\`);
      }
      
      subCategoryName = updatedSubCategories[scIndex].name;
      updatedSubCategories[scIndex] = {
        ...updatedSubCategories[scIndex],
        currentStock: updatedSubCategories[scIndex].currentStock - totalIssued
      };
    } else if (item.currentStock < totalIssued) {
      throw new Error(\`Insufficient stock. Available \${item.currentStock}, required \${totalIssued}\`);
    }

    tx.update(itemRef, {
      currentStock: item.currentStock - totalIssued,
      subCategories: updatedSubCategories,
      updatedAt: serverTimestamp(),
    });

    const movementRef = doc(collection(db, STOCK_TRANSACTIONS_COLLECTION));
    const txData: any = {
      itemId: item.id,
      itemName: item.name,
      type: "distribution_bulk",
      quantity: totalIssued,
      classApplyingFor,
      recipientsCount,
      remarks: input.remarks?.trim() || \`Distributed to class \${classApplyingFor}\`,
      createdAt: serverTimestamp(),
    };
    if (item.hasSubCategories && input.subCategoryId) {
      txData.subCategoryId = input.subCategoryId;
      txData.subCategoryName = subCategoryName;
    }
    tx.set(movementRef, txData);
  });

  return { recipientsCount, totalIssued };
}`);

// distributeStockToStudent
const distStudentRegex = /export async function distributeStockToStudent\([\s\S]*?\}\);\n\}/;
content = content.replace(distStudentRegex, `export async function distributeStockToStudent(input: DistributeIndividualInput): Promise<void> {
  const quantity = sanitizeCount(input.quantity);
  if (quantity <= 0) throw new Error("Quantity must be greater than zero");

  const itemRef = doc(db, STOCK_ITEMS_COLLECTION, input.itemId);
  const studentRef = doc(db, STUDENTS_COLLECTION, input.student.id);

  await runTransaction(db, async (tx) => {
    const [itemSnap, studentSnap] = await Promise.all([tx.get(itemRef), tx.get(studentRef)]);
    if (!itemSnap.exists()) throw new Error("Stock item not found");
    if (!studentSnap.exists()) throw new Error("Student not found");

    const item = toStockItem(itemSnap.id, itemSnap.data() as Record<string, unknown>);
    
    let updatedSubCategories = item.subCategories || [];
    let subCategoryName = undefined;

    if (item.hasSubCategories) {
      if (!input.subCategoryId) throw new Error("Sub-category must be selected");
      const scIndex = updatedSubCategories.findIndex(sc => sc.id === input.subCategoryId);
      if (scIndex === -1) throw new Error("Sub-category not found in item");
      
      if (updatedSubCategories[scIndex].currentStock < quantity) {
        throw new Error(\`Insufficient stock in sub-category. Available \${updatedSubCategories[scIndex].currentStock}, required \${quantity}\`);
      }
      
      subCategoryName = updatedSubCategories[scIndex].name;
      updatedSubCategories[scIndex] = {
        ...updatedSubCategories[scIndex],
        currentStock: updatedSubCategories[scIndex].currentStock - quantity
      };
    } else if (item.currentStock < quantity) {
      throw new Error(\`Insufficient stock. Available \${item.currentStock}, required \${quantity}\`);
    }

    tx.update(itemRef, {
      currentStock: item.currentStock - quantity,
      subCategories: updatedSubCategories,
      updatedAt: serverTimestamp(),
    });

    const movementRef = doc(collection(db, STOCK_TRANSACTIONS_COLLECTION));
    const txData: any = {
      itemId: item.id,
      itemName: item.name,
      type: "distribution_individual",
      quantity,
      studentId: input.student.id,
      studentName: input.student.studentFullName,
      studentCode: input.student.registrationNumber || input.student.admissionNumber,
      classApplyingFor: input.student.classApplyingFor,
      remarks: input.remarks?.trim() || "Distributed to individual student",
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
console.log("Replaced distributeStockToClass and distributeStockToStudent!");
