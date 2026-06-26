import fs from 'fs';

const file = 'src/pages/Pickup.tsx';
let content = fs.readFileSync(file, 'utf8');

content = content.replace(
  /const startScanner = async \(\) => \{\n    setCameraError\(""\);\n    setScanStatus\("scanning"\);\n\n    try \{/,
  `const startScanner = async () => {
    setCameraError("");
    setScanStatus("scanning");

    // Allow DOM to update before initializing scanner
    setTimeout(async () => {
      try {`
);

content = content.replace(
  /        \}\n      \);\n    \} catch \(err: any\) \{/,
  `        }
      );
    } catch (err: any) {`
);

content = content.replace(
  /      \}\n    \}\n  \};\n\n  const stopScanner = useCallback/,
  `      }
    }
    }, 150);
  };

  const stopScanner = useCallback`
);

fs.writeFileSync(file, content);
console.log("Fixed scanner startup delay.");
