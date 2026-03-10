import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IndianRupee } from "lucide-react";

const FeeManagement = () => (
  <div className="p-6 space-y-6">
    <h1 className="text-2xl font-bold text-foreground">Fee Management</h1>
    <Card>
      <CardHeader>
        <CardTitle className="text-lg flex items-center gap-2"><IndianRupee className="h-5 w-5" /> Fee Collection</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">Fee management features including collection, receipts, and pending payments will be available here.</p>
      </CardContent>
    </Card>
  </div>
);

export default FeeManagement;
