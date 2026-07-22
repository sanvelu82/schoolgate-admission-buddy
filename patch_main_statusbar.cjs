const fs = require('fs');
const file = 'schoolgate_app/lib/main.dart';
let code = fs.readFileSync(file, 'utf8');

const importStr = "import 'package:flutter/services.dart';";
const overlayStyle = `
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(
    statusBarColor: Colors.transparent,
    statusBarIconBrightness: Brightness.dark,
    statusBarBrightness: Brightness.light,
  ));
`;

if (!code.includes('SystemChrome.setSystemUIOverlayStyle')) {
  if (!code.includes('package:flutter/services.dart')) {
    code = code.replace("import 'package:flutter/material.dart';", "import 'package:flutter/material.dart';\n" + importStr);
  }
  code = code.replace('WidgetsFlutterBinding.ensureInitialized();', 'WidgetsFlutterBinding.ensureInitialized();\n' + overlayStyle);
  fs.writeFileSync(file, code);
  console.log("Patched main.dart successfully.");
} else {
  console.log("Already patched main.dart.");
}
