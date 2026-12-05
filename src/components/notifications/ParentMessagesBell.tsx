import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, MessageSquareHeart } from "lucide-react";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { FEEDBACK_TOPIC_INFO, watchNewFeedback, type ParentFeedback } from "@/lib/feedbackService";

const ago = (d: Date | null) => {
  if (!d) return "just now";
  const m = Math.round((Date.now() - d.getTime()) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

/**
 * Header bell: lights up for parent messages the office has not opened yet,
 * lists the latest few, and shows a toast when one arrives while the site is open.
 */
export function ParentMessagesBell() {
  const navigate = useNavigate();
  const [items, setItems] = useState<ParentFeedback[]>([]);
  const [open, setOpen] = useState(false);
  const known = useRef<Set<string> | null>(null);

  useEffect(
    () =>
      watchNewFeedback((list) => {
        if (known.current) {
          const fresh = list.filter((f) => !known.current!.has(f.id));
          if (fresh.length === 1) {
            const f = fresh[0];
            toast(`New message from ${f.parentName}`, {
              description: `${FEEDBACK_TOPIC_INFO[f.topic].emoji} ${f.studentName ? `${f.studentName} · ` : ""}${f.message.slice(0, 90)}`,
              action: { label: "Open", onClick: () => navigate("/notifications?tab=feedback") },
            });
          } else if (fresh.length > 1) {
            toast(`${fresh.length} new messages from parents`, {
              action: { label: "Open", onClick: () => navigate("/notifications?tab=feedback") },
            });
          }
        }
        known.current = new Set(list.map((f) => f.id));
        setItems(list);
      }),
    [navigate],
  );

  const count = items.length;
  const goAll = () => {
    setOpen(false);
    navigate("/notifications?tab=feedback");
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border text-foreground transition-colors hover:bg-muted"
          aria-label={count ? `${count} new parent message${count === 1 ? "" : "s"}` : "Parent messages"}
        >
          <Bell className="h-[18px] w-[18px]" />
          {count > 0 && (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[11px] font-bold text-white ring-2 ring-background">
              {count > 99 ? "99+" : count}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[340px] p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <MessageSquareHeart className="h-4 w-4 text-primary" /> Parent messages
          </p>
          {count > 0 && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700 dark:bg-rose-500/20 dark:text-rose-200">{count} new</span>}
        </div>
        {count === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">You're all caught up.</p>
        ) : (
          <ul className="max-h-[360px] divide-y overflow-y-auto">
            {items.slice(0, 6).map((f) => (
              <li key={f.id}>
                <button type="button" onClick={goAll} className="flex w-full gap-3 px-4 py-3 text-left hover:bg-muted">
                  <span className="mt-0.5 text-lg leading-none">{FEEDBACK_TOPIC_INFO[f.topic].emoji}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-semibold">{f.parentName}</span>
                      <span className="shrink-0 text-[11px] text-muted-foreground">{ago(f.createdAt)}</span>
                    </span>
                    {f.studentName && (
                      <span className="block truncate text-xs text-muted-foreground">
                        {f.studentName}{f.className ? ` · Class ${f.className}${f.section ? `-${f.section}` : ""}` : ""}
                      </span>
                    )}
                    <span className="mt-0.5 line-clamp-2 text-xs text-foreground/80">{f.message}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" onClick={goAll} className={cn("w-full border-t px-4 py-2.5 text-center text-sm font-medium text-primary hover:bg-muted")}>
          View all messages
        </button>
      </PopoverContent>
    </Popover>
  );
}
