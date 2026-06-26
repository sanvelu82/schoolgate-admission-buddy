import fs from 'fs';
const file = 'src/components/TopNav.tsx';
let content = fs.readFileSync(file, 'utf8');

// 1. Add ShieldCheck to imports
content = content.replace(
  /Menu, Sparkles,/,
  `Menu, Sparkles, ShieldCheck,`
);

// 2. Add Pickup to studentItems
content = content.replace(
  /const studentItems = \[\n  \{ title: "Admission", url: "\/admission", icon: UserPlus, desc: "Register & enroll new students", color: "bg-gradient-to-br from-pink-500 to-rose-500" \},\n  \{ title: "Fee Management", url: "\/fees", icon: IndianRupee, desc: "Collect fees & generate receipts", color: "bg-gradient-to-br from-emerald-500 to-teal-500" \},\n  \{ title: "Student List", url: "\/students", icon: Users, desc: "Browse & manage all students", color: "bg-gradient-to-br from-blue-500 to-indigo-500" \},\n\];/,
  `const studentItems = [
  { title: "Admission", url: "/admission", icon: UserPlus, desc: "Register & enroll new students", color: "bg-gradient-to-br from-pink-500 to-rose-500" },
  { title: "Fee Management", url: "/fees", icon: IndianRupee, desc: "Collect fees & generate receipts", color: "bg-gradient-to-br from-emerald-500 to-teal-500" },
  { title: "Student List", url: "/students", icon: Users, desc: "Browse & manage all students", color: "bg-gradient-to-br from-blue-500 to-indigo-500" },
  { title: "Emergency Pickup", url: "/pickup", icon: ShieldCheck, desc: "Verify student and parent IDs", color: "bg-gradient-to-br from-orange-500 to-red-500" },
];`
);

// 3. Add to mobile menu
content = content.replace(
  /<MobileNavLink title="Students" url="\/students" icon=\{Users\} active=\{isStudentActive\} \/>/,
  `<MobileNavLink title="Students" url="/students" icon={Users} active={isStudentActive} />
                <MobileNavLink title="Emergency Pickup" url="/pickup" icon={ShieldCheck} active={location.pathname === "/pickup"} />`
);

fs.writeFileSync(file, content);
console.log("Fixed TopNav!");
