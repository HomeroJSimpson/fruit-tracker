/**
 * Fruit Tracker backend (Google Apps Script web app).
 *
 * Script Properties (Project Settings > Script Properties):
 *   SHEET_ID         ID of the Google Sheet (from its URL)
 *   PHOTO_FOLDER_ID  ID of the Drive folder for photos
 *   API_TOKEN        Shared secret; must match backend.apiToken in config/app.json
 *
 * Deploy: Deploy > New deployment > Web app
 *   Execute as: Me
 *   Who has access: Anyone
 */

const SUBMITTED_HEADER = "Saved at (server)";
const MAP_HEADER = "Map link";

function doGet() {
  return json_({ ok: true, service: "fruit-tracker" });
}

function doPost(e) {
  const props = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock();

  try {
    const body = JSON.parse(e.postData.contents);

    if (body.token !== props.getProperty("API_TOKEN")) {
      return json_({ ok: false, error: "Unauthorized" });
    }

    const order = body.fieldOrder || [];
    const labels = body.labels || {};
    const unique = body.unique || [];
    const rec = body.record || {};

    lock.waitLock(30000);

    const ss = SpreadsheetApp.openById(props.getProperty("SHEET_ID"));
    const sheet = ss.getSheets()[0];

    // Header row: config field labels, then server-side columns
    if (sheet.getLastRow() === 0) {
      const headers = order
        .map((k) => labels[k] || k)
        .concat([SUBMITTED_HEADER, MAP_HEADER]);
      sheet.appendRow(headers);
      sheet.setFrozenRows(1);
    }

    // Uniqueness checks (case-insensitive)
    const lastRow = sheet.getLastRow();
    for (const key of unique) {
      const col = order.indexOf(key) + 1;
      if (col === 0 || lastRow < 2) continue;
      const existing = sheet
        .getRange(2, col, lastRow - 1, 1)
        .getValues()
        .map((r) => String(r[0]).trim().toLowerCase());
      const candidate = String(rec[key] || "").trim().toLowerCase();
      if (candidate && existing.includes(candidate)) {
        return json_({ ok: false, error: `"${rec[key]}" already exists` });
      }
    }

    // Photos to Drive
    const folder = DriveApp.getFolderById(props.getProperty("PHOTO_FOLDER_ID"));
    const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyyMMdd-HHmmss");
    const photoUrls = (rec.photos || []).map((p, i) => {
      const blob = Utilities.newBlob(
        Utilities.base64Decode(p.data),
        p.mimeType || "image/jpeg",
        `${safeName_(rec.name)}_${stamp}_${i + 1}.jpg`
      );
      const file = folder.createFile(blob);
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      return file.getUrl();
    });

    // Build the row in the same order as the header
    const row = order.map((key) => {
      if (key === "photos") return photoUrls.join("\n");
      if (key === "timestamp" && rec[key]) return new Date(rec[key]);
      const v = rec[key];
      if (v && typeof v === "object") {
        return v.lat != null ? `${v.lat}, ${v.lng}` : JSON.stringify(v);
      }
      return v == null ? "" : v;
    });

    const loc = rec.location;
    const mapLink = loc && loc.lat != null
      ? `https://maps.google.com/?q=${loc.lat},${loc.lng}`
      : "";

    row.push(new Date(), mapLink);
    sheet.appendRow(row);

    return json_({ ok: true, photos: photoUrls.length });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (_) { /* lock was never acquired */ }
  }
}

function safeName_(name) {
  return String(name || "tree").replace(/[^\w\- ]/g, "").trim().slice(0, 40) || "tree";
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
