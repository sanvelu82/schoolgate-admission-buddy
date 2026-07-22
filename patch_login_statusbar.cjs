const fs = require('fs');
const file = 'schoolgate_app/lib/screens/login_screen.dart';
let code = fs.readFileSync(file, 'utf8');

const importStr = "import 'package:flutter/services.dart';";

if (!code.includes('package:flutter/services.dart')) {
  code = code.replace("import 'package:flutter/material.dart';", "import 'package:flutter/material.dart';\n" + importStr);
}

if (!code.includes('AnnotatedRegion<SystemUiOverlayStyle>')) {
  code = code.replace('return Scaffold(', 'return AnnotatedRegion<SystemUiOverlayStyle>(\n      value: SystemUiOverlayStyle.dark,\n      child: Scaffold(');
  code = code.replace('); // Scaffold', ');\n    ); // AnnotatedRegion');
  // Just replacing the first instance of "    return Scaffold("
  code = code.replace('    return Scaffold(', '    return AnnotatedRegion<SystemUiOverlayStyle>(\n      value: SystemUiOverlayStyle.dark,\n      child: Scaffold(');
  code = code.replace('    );', '    ),\n    );'); // This is risky, I'll use a better approach
}

fs.writeFileSync(file, code);
