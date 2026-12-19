/**
 * Danube demo-request receiver.
 * Paste into a Google Sheet → Extensions → Apps Script, then deploy as a Web app.
 * Every website demo request becomes a new row, and you get an email.
 */

// Your email for the "new demo request" alert. Leave "" for no email.
const NOTIFY_EMAIL = "";

const HEADERS = ["Time", "Name", "School", "Role", "Students", "Phone", "City", "Message", "Page"];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const clean = (v) => String(v || "").slice(0, 1000).replace(/^[=+\-@]/, "'$&"); // block formula injection
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
    if (sheet.getLastRow() === 0) sheet.appendRow(HEADERS);

    const row = [
      new Date(),
      clean(d.name), clean(d.school), clean(d.role), clean(d.students),
      clean(d.phone), clean(d.city), clean(d.message), clean(d.page),
    ];
    sheet.appendRow(row);

    if (NOTIFY_EMAIL) {
      MailApp.sendEmail(
        NOTIFY_EMAIL,
        "New demo request: " + clean(d.school),
        HEADERS.slice(1).map((h, i) => h + ": " + row[i + 1]).join("\n")
      );
    }
    return ContentService.createTextOutput("ok");
  } finally {
    lock.releaseLock();
  }
}
