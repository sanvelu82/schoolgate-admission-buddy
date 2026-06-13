import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ClipboardCheck } from "lucide-react";

const Attendance = () => (
  <div className="p-6 space-y-6">
    <h1 className="text-2xl font-bold text-foreground">Attendance</h1>
    <Card>
      <CardHeader>
        <CardTitle className="text-lg flex items-center gap-2"><ClipboardCheck className="h-5 w-5" /> Daily Attendance</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">Attendance tracking features will be available here.</p>
      </CardContent>
    </Card>
  </div>
);

export default Attendance;
