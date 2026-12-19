// The push sent to transport admins when a student's card is scanned on a bus
// that is not theirs (no Firebase imports, so the web tests can use it).
/**
 * Android channel for wrong-bus alerts. On Android 8+ the CHANNEL decides the
 * sound, not the message, so this must never be the bus-stop channel
 * ("parent_bus_alert_v4"). Must match _wrongBusChannelId in the app's
 * notification_service.dart, which gives it the admin_warning sound.
 */
export const WRONG_BUS_NOTIFICATION_CHANNEL_ID = "wrong_bus_alert";
const KEEP_TRYING_MS = 300_000; // an alert older than 5 minutes is no use
export function buildWrongBusPush(alertId, alert, nowMs) {
    return {
        topic: "admin_alerts",
        notification: {
            title: String(alert.title || "Admin Alert"),
            body: String(alert.message || "Wrong Bus Alert"),
        },
        // "bus_alert" is the type the app's notification list already knows.
        data: { type: "bus_alert", alertId },
        android: {
            ttl: KEEP_TRYING_MS,
            priority: "high",
            notification: {
                channelId: WRONG_BUS_NOTIFICATION_CHANNEL_ID,
                sound: "admin_warning", // used only by Android 7 and older
            },
        },
        apns: {
            headers: {
                "apns-expiration": `${Math.floor((nowMs + KEEP_TRYING_MS) / 1000)}`,
                "apns-priority": "10",
            },
            payload: { aps: { sound: "admin_warning.mp3" } },
        },
    };
}
