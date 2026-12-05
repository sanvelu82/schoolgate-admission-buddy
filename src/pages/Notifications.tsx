import { useSearchParams } from "react-router-dom";
import { Bell, BookOpen, Megaphone, MessageSquareHeart } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import HomeworkTab from "@/components/notifications/HomeworkTab";
import AnnouncementsTab from "@/components/notifications/AnnouncementsTab";
import ParentFeedbackTab from "@/components/notifications/ParentFeedbackTab";

const TABS = ["homework", "announcements", "feedback"] as const;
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
        <p className="mt-1 text-sm text-muted-foreground">Send homework and announcements, and read messages from parents</p>
      </div>

      <Tabs value={tab} onValueChange={handleTabChange}>
        <TabsList>
          <TabsTrigger value="homework" className="gap-1.5">
            <BookOpen className="h-4 w-4" /> Homework
          </TabsTrigger>
          <TabsTrigger value="announcements" className="gap-1.5">
            <Megaphone className="h-4 w-4" /> Announcements
          </TabsTrigger>
          <TabsTrigger value="feedback" className="gap-1.5">
            <MessageSquareHeart className="h-4 w-4" /> Parent Messages
          </TabsTrigger>
        </TabsList>

        <TabsContent value="homework" className="mt-4">
          <HomeworkTab />
        </TabsContent>
        <TabsContent value="announcements" className="mt-4">
          <AnnouncementsTab />
        </TabsContent>
        <TabsContent value="feedback" className="mt-4">
          <ParentFeedbackTab />
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default Notifications;
