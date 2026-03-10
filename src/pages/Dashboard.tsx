import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Users, UserPlus, IndianRupee, ClipboardCheck } from "lucide-react";

const stats = [
  { title: "Total Students", value: "342", icon: Users, change: "+12 this month" },
  { title: "New Admissions", value: "28", icon: UserPlus, change: "This academic year" },
  { title: "Fee Collected", value: "₹8,45,000", icon: IndianRupee, change: "This month" },
  { title: "Attendance Today", value: "94%", icon: ClipboardCheck, change: "328 / 342 present" },
];

const Dashboard = () => {
  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Welcome back! Here's your school overview.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat) => (
          <Card key={stat.title}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{stat.title}</CardTitle>
              <stat.icon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-foreground">{stat.value}</div>
              <p className="text-xs text-muted-foreground mt-1">{stat.change}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Recent Admissions</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">No recent admissions to display. Use the "New Admission" menu to register students.</p>
        </CardContent>
      </Card>
    </div>
  );
};

export default Dashboard;
