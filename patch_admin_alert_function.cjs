const fs = require('fs');
const file = 'functions/src/index.ts';
let code = fs.readFileSync(file, 'utf8');

const newFunc = `
export const onAdminTrackingAlert = onDocumentCreated(
  {
    document: "admin_notifications/{docId}",
    region: "asia-southeast1",
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const data = snap.data();
    if (data.type !== 'tracking_toggled') return;

    const driverName = data.driverName || 'Driver';
    const busId = data.busId || 'A Bus';
    const started = data.started;

    try {
      await messaging.send({
        topic: 'admin_alerts',
        data: {
          type: 'admin_voice_alert',
          driverName: String(driverName),
          busId: String(busId),
          started: String(started)
        },
        android: {
          priority: 'high',
          ttl: 0,
        },
        apns: {
          headers: { "apns-priority": "10" },
          payload: {
            aps: {
              contentAvailable: true,
            }
          }
        }
      });
      logger.info('Admin TTS alert sent', { busId, started });
    } catch (e) {
      logger.error('Failed to send admin TTS alert', { error: String(e) });
    }
  }
);
`;

if (!code.includes('onAdminTrackingAlert')) {
  code += '\n' + newFunc;
  fs.writeFileSync(file, code);
  console.log("Patched successfully.");
} else {
  console.log("Already patched.");
}
