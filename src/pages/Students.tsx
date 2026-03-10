import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Users } from "lucide-react";

const Students = () => (
  <div className="p-6 space-y-6">
    <h1 className="text-2xl font-bold text-foreground">Students</h1>
    <Card>
      <CardHeader>
        <CardTitle className="text-lg flex items-center gap-2"><Users className="h-5 w-5" /> All Students</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">Student list will appear here after registrations. Use "New Admission" to add students.</p>
      </CardContent>
    </Card>
  </div>
);

export default Students;
