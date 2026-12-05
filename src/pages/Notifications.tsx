import { useSearchParams } from "react-router-dom";
import { Bell, BookOpen, Megaphone } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import HomeworkTab from "@/components/notifications/HomeworkTab";

const TABS = ["homework", "announcements"] as const;
type NotificationTab = (typeof TABS)[number];
const isTab = (t: string | null): t is NotificationTab => TABS.includes(t as NotificationTab);

const Notifications = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab: NotificationTab = isTab(tabParam) ? tabParam : "homework";

  const handleTabChange = (value: string) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", value);
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-screen-xl mx-auto w-full">
      <div className="min-w-0">
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl flex items-center gap-2">
          <Bell className="h-7 w-7 text-primary" /> Notifications
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">Send homework and announcements to parents</p>
      </div>

      <Tabs value={tab} onValueChange={handleTabChange}>
        <TabsList>
          <TabsTrigger value="homework" className="gap-1.5">
            <BookOpen className="h-4 w-4" /> Homework
          </TabsTrigger>
          <TabsTrigger value="announcements" className="gap-1.5">
            <Megaphone className="h-4 w-4" /> Announcements
          </TabsTrigger>
        </TabsList>

        <TabsContent value="homework" className="mt-4">
          <HomeworkTab />
        </TabsContent>
        <TabsContent value="announcements">
          <Placeholder icon={Megaphone} title="Announcements" />
        </TabsContent>
      </Tabs>
    </div>
  );
};

function Placeholder({ icon: Icon, title }: { icon: typeof Bell; title: string }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center justify-center gap-3 py-16 text-center">
        <div className="rounded-full bg-primary/10 p-4">
          <Icon className="h-8 w-8 text-primary" />
        </div>
        <h2 className="text-lg font-semibold text-foreground">{title}</h2>
        <p className="max-w-sm text-sm text-muted-foreground">Coming soon.</p>
      </CardContent>
    </Card>
  );
}

export default Notifications;
