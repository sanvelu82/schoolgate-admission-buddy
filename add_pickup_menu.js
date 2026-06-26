import fs from 'fs';

const file = 'src/components/AppSidebar.tsx';
let content = fs.readFileSync(file, 'utf8');

content = content.replace(
  /ChevronRight,\n} from "lucide-react";/,
  `ChevronRight,\n  ShieldCheck,\n} from "lucide-react";`
);

content = content.replace(
  /\{ title: "Students",       url: "\/students",     icon: Users \},/,
  `{ title: "Students",       url: "/students",     icon: Users },\n  { title: "Pickup",         url: "/pickup",       icon: ShieldCheck },`
);

fs.writeFileSync(file, content);
console.log("Added Pickup menu item.");
