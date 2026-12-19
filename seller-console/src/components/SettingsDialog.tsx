import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ConsoleSettings } from "../lib/settings";

interface Props {
  open: boolean;
  settings: ConsoleSettings;
  onClose: () => void;
  onSave: (s: ConsoleSettings) => void;
}

export function SettingsDialog({ open, settings, onClose, onSave }: Props) {
  const [form, setForm] = useState(settings);
  useEffect(() => {
    if (open) setForm(settings);
  }, [open, settings]);

  const setSupport = (key: keyof ConsoleSettings["support"], value: string) => setForm((f) => ({ ...f, support: { ...f.support, [key]: value } }));
  const days = Number(form.defaultTrialDays);
  const daysOk = Number.isInteger(days) && days >= 1 && days <= 90;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>
            Your contact is saved with each school's license the next time you change it, and shown on that school's warning banners and “service
            paused” screen.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="s-name">Contact name</Label>
            <Input id="s-name" value={form.support.name} onChange={(e) => setSupport("name", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-phone">Phone</Label>
            <Input id="s-phone" type="tel" placeholder="+91 …" value={form.support.phone} onChange={(e) => setSupport("phone", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-email">Email</Label>
            <Input id="s-email" type="email" value={form.support.email} onChange={(e) => setSupport("email", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-trial">Default trial length (days)</Label>
            <Input
              id="s-trial"
              inputMode="numeric"
              value={String(form.defaultTrialDays)}
              onChange={(e) => setForm((f) => ({ ...f, defaultTrialDays: Number(e.target.value.replace(/\D/g, "")) }))}
              aria-invalid={!daysOk}
            />
            {!daysOk && <p className="text-xs text-destructive">1 to 90 days.</p>}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!daysOk}
            onClick={() => {
              onSave({
                support: { name: form.support.name.trim(), phone: form.support.phone.trim(), email: form.support.email.trim() },
                defaultTrialDays: days,
              });
              onClose();
            }}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
