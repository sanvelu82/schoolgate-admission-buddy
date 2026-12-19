import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { buildWrongBusPush, WRONG_BUS_NOTIFICATION_CHANNEL_ID } from "../../functions/src/wrongBusLogic";

const APP = "schoolgate_app";
const RAW = `${APP}/android/app/src/main/res/raw`;
const service = readFileSync(`${APP}/lib/services/notification_service.dart`, "utf8");

describe("wrong-bus alert for transport admins", () => {
  const push = buildWrongBusPush("wb_1", { title: "Wrong Bus Boarding Alert", message: "Sample Child VII - A from BUS 2 trying to board in different bus BUS 1" }, 1_000_000);

  it("uses its own channel, never the bus-stop one", () => {
    expect(push.android.notification.channelId).toBe("wrong_bus_alert");
    expect(push.android.notification.channelId).not.toBe("parent_bus_alert_v4");
    expect(push.topic).toBe("admin_alerts");
    expect(push.data).toEqual({ type: "bus_alert", alertId: "wb_1" });
    expect(push.notification.body).toContain("Sample Child");
    expect(push.apns.headers["apns-expiration"]).toBe("1300");
  });

  it("still says something when the alert has no text", () => {
    expect(buildWrongBusPush("x", {}, 0).notification).toEqual({ title: "Admin Alert", body: "Wrong Bus Alert" });
  });

  it("the app creates the same channel with the admin_warning sound", () => {
    expect(service).toContain(`_wrongBusChannelId = '${WRONG_BUS_NOTIFICATION_CHANNEL_ID}'`);
    const channel = service.slice(service.indexOf("_wrongBusChannel ="), service.indexOf("_feeChannel ="));
    expect(channel).toContain("RawResourceAndroidNotificationSound('admin_warning')");
    expect(service).toContain("createNotificationChannel(_wrongBusChannel)");
  });

  it("every notification sound exists and is kept in release builds", () => {
    const sounds = new Set([...service.matchAll(/RawResourceAndroidNotificationSound\('(\w+)'\)/g)].map((m) => m[1]));
    expect(sounds).toEqual(new Set(["admin_warning", "notification"]));
    const keep = readFileSync(`${RAW}/keep.xml`, "utf8");
    for (const s of sounds) {
      expect(existsSync(`${RAW}/${s}.mp3`)).toBe(true);
      expect(keep).toContain(`@raw/${s}`);
    }
  });
});
