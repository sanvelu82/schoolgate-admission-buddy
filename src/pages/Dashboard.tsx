import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Users, UserPlus, IndianRupee, ClipboardCheck, TrendingUp } from "lucide-react";

const stats = [
  {
    title: "Total Students",
    value: "342",
    icon: Users,
    change: "+12 this month",
    iconBg: "bg-indigo-100",
    iconColor: "text-indigo-600",
    trend: "+3.6%",
  },
  {
    title: "New Admissions",
    value: "28",
    icon: UserPlus,
    change: "This academic year",
    iconBg: "bg-sky-100",
    iconColor: "text-sky-600",
    trend: "+8.2%",
  },
  {
    title: "Fee Collected",
    value: "₹8,45,000",
    icon: IndianRupee,
    change: "This month",
    iconBg: "bg-emerald-100",
    iconColor: "text-emerald-600",
    trend: "+12.5%",
  },
  {
    title: "Attendance Today",
    value: "94%",
    icon: ClipboardCheck,
    change: "328 / 342 present",
    iconBg: "bg-violet-100",
    iconColor: "text-violet-600",
    trend: "+1.2%",
  },
];

const Dashboard = () => {
  return (
    <div className="p-6 space-y-6 max-w-screen-xl mx-auto w-full">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Welcome back! Here's your school overview.</p>
        </div>
        <div className="text-right hidden sm:block">
          <p className="text-xs text-muted-foreground">Academic Year</p>
          <p className="text-sm font-semibold text-foreground">Current Year</p>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat) => (
          <Card key={stat.title} className="border-0 shadow-sm hover:shadow-md transition-shadow">
            <CardContent className="pt-5 pb-4 px-5">
              <div className="flex items-start justify-between mb-3">
                <div className={`h-10 w-10 rounded-xl ${stat.iconBg} flex items-center justify-center`}>
                  <stat.icon className={`h-5 w-5 ${stat.iconColor}`} />
                </div>
                <span className="flex items-center gap-1 text-xs font-medium text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">
                  <TrendingUp className="h-3 w-3" />
                  {stat.trend}
                </span>
              </div>
              <div className="text-2xl font-bold text-foreground">{stat.value}</div>
              <p className="text-sm font-medium text-foreground mt-0.5">{stat.title}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{stat.change}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Content Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2 border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">Recent Admissions</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <div className="h-12 w-12 rounded-full bg-indigo-50 flex items-center justify-center mb-3">
                <UserPlus className="h-6 w-6 text-indigo-400" />
              </div>
              <p className="text-sm font-medium text-foreground">No admissions yet</p>
              <p className="text-xs text-muted-foreground mt-1">
                Use <span className="font-medium text-indigo-600">Students → Admission</span> to register students.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">Quick Stats</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {[
              { label: "Classes", value: "12", color: "bg-indigo-500" },
              { label: "Teachers", value: "24", color: "bg-sky-500" },
              { label: "Pending Fees", value: "₹1,20,000", color: "bg-amber-500" },
            ].map((item) => (
              <div key={item.label} className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className={`h-2 w-2 rounded-full ${item.color}`} />
                  <span className="text-sm text-muted-foreground">{item.label}</span>
                </div>
                <span className="text-sm font-semibold text-foreground">{item.value}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default Dashboard;
