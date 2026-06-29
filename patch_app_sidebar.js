const fs = require('fs');
const content = fs.readFileSync('src/components/AppSidebar.tsx', 'utf8');
const target = `{ title: "All Faculty",    url: "/faculty",          icon: GraduationCap },`;
const replacement = `{ title: "All Faculty",    url: "/faculty",          icon: GraduationCap },\n  { title: "Attendance",     url: "/faculty/attendance", icon: ClipboardCheck },`;
fs.writeFileSync('src/components/AppSidebar.tsx', content.replace(target, replacement));
