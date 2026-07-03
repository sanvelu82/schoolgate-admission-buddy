const fs = require('fs');
const path = require('path');
const tsPath = path.join(process.cwd(), 'src/pages/Students.tsx');
let tsCode = fs.readFileSync(tsPath, 'utf8');

const targetStr = `    if (sortKey && sortDir) {
      list.sort((a, b) => {
        const av = String(a[sortKey] ?? "");
        const bv = String(b[sortKey] ?? "");
        
        if (sortKey === "class") {
          const ai = CLASS_OPTIONS.indexOf(av);
          const bi = CLASS_OPTIONS.indexOf(bv);
          const aIndex = ai === -1 ? 999 : ai;
          const bIndex = bi === -1 ? 999 : bi;
          const cmp = aIndex - bIndex;
          if (cmp !== 0) return sortDir === "asc" ? cmp : -cmp;
          // Fallback if same class
          return sortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
        }

        const cmp = av.localeCompare(bv);
        return sortDir === "asc" ? cmp : -cmp;
      });
    }`;

const replaceStr = `    if (sortKey && sortDir) {
      list.sort((a, b) => {
        const av = String(a[sortKey] ?? "");
        const bv = String(b[sortKey] ?? "");
        
        if (sortKey === "class") {
          const ai = CLASS_OPTIONS.indexOf(av);
          const bi = CLASS_OPTIONS.indexOf(bv);
          const aIndex = ai === -1 ? 999 : ai;
          const bIndex = bi === -1 ? 999 : bi;
          const cmp = aIndex - bIndex;
          if (cmp !== 0) return sortDir === "asc" ? cmp : -cmp;
          
          // Fallback if same class
          const areg = String(a.reg ?? "");
          const breg = String(b.reg ?? "");
          return areg.localeCompare(breg);
        }

        const cmp = av.localeCompare(bv);
        if (cmp !== 0) return sortDir === "asc" ? cmp : -cmp;
        
        // Secondary sort by reg no asc
        const areg = String(a.reg ?? "");
        const breg = String(b.reg ?? "");
        return areg.localeCompare(breg);
      });
    }`;

if (tsCode.includes(targetStr)) {
  tsCode = tsCode.replace(targetStr, replaceStr);
  fs.writeFileSync(tsPath, tsCode);
  console.log("Sort logic updated successfully");
} else {
  console.error("Target string not found for sort logic");
}
