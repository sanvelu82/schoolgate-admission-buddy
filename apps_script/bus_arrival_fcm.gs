/**
 * Schoolgate bus-arrival push notifications via Google Apps Script.
 *
 * This is a no-Cloud-Functions fallback: poll bus locations every minute,
 * detect arrivals near assigned parent stop, and send FCM notifications.
 *
 * Required Script Properties:
 * - PROJECT_ID
 * - RTDB_URL (example: https://your-project-id-default-rtdb.asia-southeast1.firebasedatabase.app)
 * - SERVICE_ACCOUNT_CLIENT_EMAIL
 * - SERVICE_ACCOUNT_PRIVATE_KEY (with literal \n; it will be converted)
 */

const CFG = {
  stopArrivalRadiusKm: 0.15,
  notificationCooldownMs: 60 * 1000,
  minProcessIntervalMs: 5000,
  rtdbBusLocationsPath: 'busLocations',
  rtdbRuntimeRoot: 'stopArrivalRuntime',
  firestoreBusCollection: 'buses',
  firestoreStopsCollection: 'busStops',
  firestoreParentsCollection: 'parents',
  fcmRegion: 'asia-southeast1',
};

function processBusArrivalAlerts() {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);

  try {
    const busLocations = rtdbGet_(CFG.rtdbBusLocationsPath);
    if (!busLocations || typeof busLocations !== 'object') {
      console.log('No bus locations available.');
      return;
    }

    const entries = Object.entries(busLocations);
    for (let i = 0; i < entries.length; i += 1) {
      const busKey = entries[i][0];
      const payload = entries[i][1] || {};
      const lat = toNumber_(payload.latitude ?? payload.lat);
      const lng = toNumber_(payload.longitude ?? payload.lng ?? payload.lon);
      if (!isFinite(lat) || !isFinite(lng)) {
        continue;
      }

      const busId = resolveBusId_(String(busKey || ''), payload);
      if (!busId) {
        continue;
      }

      processOneBus_(busId, { lat: lat, lng: lng });
    }
  } finally {
    lock.releaseLock();
  }
}

function processOneBus_(busId, busPosition) {
  const nowMs = Date.now();
  const runtimePath = `${CFG.rtdbRuntimeRoot}/${encodeKey_(busId)}`;
  const runtime = rtdbGet_(runtimePath) || {};

  const lastProcessedAtMs = Number(runtime.lastProcessedAtMs || 0);
  if (lastProcessedAtMs && nowMs - lastProcessedAtMs < CFG.minProcessIntervalMs) {
    return;
  }

  const stops = getStopsByBusId_(busId);
  if (!stops.length) {
    return;
  }

  const lastNotifiedStopIds = Array.isArray(runtime.lastNotifiedStopIds)
    ? runtime.lastNotifiedStopIds.map((x) => String(x))
    : [];
  const lastNotifiedSet = new Set(lastNotifiedStopIds);
  const nowNotifiedIds = [];

  for (let i = 0; i < stops.length; i += 1) {
    const stop = stops[i];
    if (!isFinite(stop.lat) || !isFinite(stop.lng)) {
      continue;
    }

    const distanceKm = haversineKm_(busPosition, stop);
    if (distanceKm > CFG.stopArrivalRadiusKm) {
      continue;
    }

    nowNotifiedIds.push(stop.id);

    if (lastNotifiedSet.has(stop.id)) {
      const lastSentPath = `${CFG.rtdbRuntimeRoot}/lastSent/${encodeKey_(`${busId}:${stop.id}`)}`;
      const lastSentAt = Number(rtdbGet_(lastSentPath) || 0);
      if (lastSentAt && nowMs - lastSentAt < CFG.notificationCooldownMs) {
        continue;
      }
    }

    const tokens = getParentTokensForStop_(busId, stop.id);
    if (!tokens.length) {
      continue;
    }

    const title = `Bus arriving at ${stop.name}`;
    const body = `Your school bus has arrived at ${stop.name}. Get ready!`;

    let successCount = 0;
    for (let t = 0; t < tokens.length; t += 1) {
      const ok = sendFcmToToken_(tokens[t], {
        title: title,
        body: body,
        data: {
          type: 'bus_arrival',
          busId: busId,
          stopId: stop.id,
          stopName: stop.name,
        },
      });
      if (ok) {
        successCount += 1;
      }
    }

    if (successCount > 0) {
      const lastSentPath = `${CFG.rtdbRuntimeRoot}/lastSent/${encodeKey_(`${busId}:${stop.id}`)}`;
      rtdbSet_(lastSentPath, nowMs);
      console.log(`Sent ${successCount}/${tokens.length} notifications for bus=${busId}, stop=${stop.id}`);
    }
  }

  rtdbSet_(runtimePath, {
    lastNotifiedStopIds: nowNotifiedIds,
    lastProcessedAtMs: nowMs,
  });
}

function getStopsByBusId_(busId) {
  const docs = firestoreRunEqualsQuery_(
    CFG.firestoreStopsCollection,
    'busId',
    { stringValue: String(busId) }
  );

  const stops = [];
  for (let i = 0; i < docs.length; i += 1) {
    const doc = docs[i];
    const data = doc.data;
    const lat = toNumber_(data.lat ?? data.latitude);
    const lng = toNumber_(data.lng ?? data.longitude ?? data.lon);
    if (!isFinite(lat) || !isFinite(lng)) {
      continue;
    }
    stops.push({
      id: doc.id,
      name: String(data.name || data.stopName || 'Stop'),
      lat: lat,
      lng: lng,
    });
  }
  return stops;
}

function getParentTokensForStop_(busId, stopId) {
  const normalizedStopId = normalize_(stopId);
  const normalizedBusId = normalize_(busId);

  const candidateDocs = [];
  const byStopId = firestoreRunEqualsQuery_(
    CFG.firestoreParentsCollection,
    'stopId',
    { stringValue: String(stopId) }
  );
  const byAssignedStopId = firestoreRunEqualsQuery_(
    CFG.firestoreParentsCollection,
    'assignedStopId',
    { stringValue: String(stopId) }
  );

  for (let i = 0; i < byStopId.length; i += 1) {
    candidateDocs.push(byStopId[i]);
  }
  for (let i = 0; i < byAssignedStopId.length; i += 1) {
    candidateDocs.push(byAssignedStopId[i]);
  }

  const seenParents = new Set();
  const tokenSet = new Set();

  for (let i = 0; i < candidateDocs.length; i += 1) {
    const parent = candidateDocs[i];
    if (seenParents.has(parent.id)) {
      continue;
    }
    seenParents.add(parent.id);

    const data = parent.data;
    const parentStopId = normalize_(String(data.stopId || data.assignedStopId || ''));
    const parentBusId = normalize_(String(data.busId || data.assignedBusId || ''));

    if (!parentStopId || parentStopId !== normalizedStopId) {
      continue;
    }
    if (parentBusId && parentBusId !== normalizedBusId) {
      continue;
    }

    const fcmTokens = Array.isArray(data.fcmTokens) ? data.fcmTokens : [];
    for (let t = 0; t < fcmTokens.length; t += 1) {
      const token = String(fcmTokens[t] || '').trim();
      if (token) {
        tokenSet.add(token);
      }
    }

    const singleToken = String(data.fcmToken || '').trim();
    if (singleToken) {
      tokenSet.add(singleToken);
    }
  }

  return Array.from(tokenSet);
}

function sendFcmToToken_(token, payload) {
  const projectId = getRequiredProperty_('PROJECT_ID');
  const url = `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`;
  const accessToken = getAccessToken_();

  const body = {
    message: {
      token: token,
      notification: {
        title: String(payload.title || ''),
        body: String(payload.body || ''),
      },
      data: payload.data || {},
      android: { priority: 'high' },
      apns: {
        headers: { 'apns-priority': '10' },
        payload: {
          aps: {
            sound: 'default',
            'content-available': 1,
          },
        },
      },
    },
  };

  const resp = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: { Authorization: `Bearer ${accessToken}` },
    payload: JSON.stringify(body),
  });

  const code = resp.getResponseCode();
  if (code >= 200 && code < 300) {
    return true;
  }

  console.log(`FCM send failed (${code}): ${resp.getContentText()}`);
  return false;
}

function resolveBusId_(busKey, payload) {
  const normalizedBusKey = normalize_(busKey);
  if (normalizedBusKey) {
    const direct = firestoreGetDoc_(CFG.firestoreBusCollection, normalizedBusKey);
    if (direct) {
      return direct.id;
    }
  }

  const payloadBusId = normalize_(String((payload || {}).busId || ''));
  const candidates = [];
  if (normalizedBusKey) {
    candidates.push(normalizedBusKey);
  }
  if (payloadBusId && payloadBusId !== normalizedBusKey) {
    candidates.push(payloadBusId);
  }

  const fields = ['id', 'busId', 'busID', 'busNumber', 'registrationNumber', 'vehicleNumber', 'number'];
  for (let c = 0; c < candidates.length; c += 1) {
    const candidate = candidates[c];
    for (let f = 0; f < fields.length; f += 1) {
      const docs = firestoreRunEqualsQuery_(
        CFG.firestoreBusCollection,
        fields[f],
        { stringValue: candidate },
        1
      );
      if (docs.length) {
        return docs[0].id;
      }
    }
  }

  return null;
}

function firestoreGetDoc_(collectionId, docId) {
  const projectId = getRequiredProperty_('PROJECT_ID');
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${collectionId}/${encodeURIComponent(docId)}`;
  const accessToken = getAccessToken_();

  const resp = UrlFetchApp.fetch(url, {
    method: 'get',
    muteHttpExceptions: true,
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  const code = resp.getResponseCode();
  if (code === 404) {
    return null;
  }
  if (code < 200 || code >= 300) {
    throw new Error(`firestoreGetDoc_ failed (${code}): ${resp.getContentText()}`);
  }

  const raw = JSON.parse(resp.getContentText());
  return parseFirestoreDocument_(raw);
}

function firestoreRunEqualsQuery_(collectionId, fieldPath, value, limit) {
  const projectId = getRequiredProperty_('PROJECT_ID');
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:runQuery`;
  const accessToken = getAccessToken_();

  const body = {
    structuredQuery: {
      from: [{ collectionId: collectionId }],
      where: {
        fieldFilter: {
          field: { fieldPath: fieldPath },
          op: 'EQUAL',
          value: value,
        },
      },
    },
  };

  if (typeof limit === 'number' && limit > 0) {
    body.structuredQuery.limit = limit;
  }

  const resp = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: { Authorization: `Bearer ${accessToken}` },
    payload: JSON.stringify(body),
  });

  const code = resp.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error(`firestoreRunEqualsQuery_ failed (${code}): ${resp.getContentText()}`);
  }

  const rows = JSON.parse(resp.getContentText());
  const docs = [];
  for (let i = 0; i < rows.length; i += 1) {
    if (rows[i] && rows[i].document) {
      docs.push(parseFirestoreDocument_(rows[i].document));
    }
  }
  return docs;
}

function parseFirestoreDocument_(doc) {
  const name = String(doc.name || '');
  const parts = name.split('/');
  const id = parts.length ? parts[parts.length - 1] : '';
  const rawFields = doc.fields || {};
  const data = {};

  const keys = Object.keys(rawFields);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    data[key] = fromFirestoreValue_(rawFields[key]);
  }

  return { id: id, data: data };
}

function fromFirestoreValue_(value) {
  if (!value || typeof value !== 'object') {
    return null;
  }
  if (Object.prototype.hasOwnProperty.call(value, 'stringValue')) {
    return value.stringValue;
  }
  if (Object.prototype.hasOwnProperty.call(value, 'integerValue')) {
    return Number(value.integerValue);
  }
  if (Object.prototype.hasOwnProperty.call(value, 'doubleValue')) {
    return Number(value.doubleValue);
  }
  if (Object.prototype.hasOwnProperty.call(value, 'booleanValue')) {
    return Boolean(value.booleanValue);
  }
  if (Object.prototype.hasOwnProperty.call(value, 'timestampValue')) {
    return value.timestampValue;
  }
  if (Object.prototype.hasOwnProperty.call(value, 'nullValue')) {
    return null;
  }
  if (Object.prototype.hasOwnProperty.call(value, 'geoPointValue')) {
    return value.geoPointValue;
  }
  if (Object.prototype.hasOwnProperty.call(value, 'arrayValue')) {
    const arr = (value.arrayValue && value.arrayValue.values) || [];
    const out = [];
    for (let i = 0; i < arr.length; i += 1) {
      out.push(fromFirestoreValue_(arr[i]));
    }
    return out;
  }
  if (Object.prototype.hasOwnProperty.call(value, 'mapValue')) {
    const rawFields = (value.mapValue && value.mapValue.fields) || {};
    const out = {};
    const keys = Object.keys(rawFields);
    for (let i = 0; i < keys.length; i += 1) {
      out[keys[i]] = fromFirestoreValue_(rawFields[keys[i]]);
    }
    return out;
  }
  return null;
}

function rtdbGet_(path) {
  const baseUrl = normalizeDbUrl_(getRequiredProperty_('RTDB_URL'));
  const accessToken = getAccessToken_();
  const url = `${baseUrl}/${path}.json`;

  const resp = UrlFetchApp.fetch(url, {
    method: 'get',
    muteHttpExceptions: true,
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const code = resp.getResponseCode();
  if (code === 404) {
    return null;
  }
  if (code < 200 || code >= 300) {
    throw new Error(`rtdbGet_ failed (${code}): ${resp.getContentText()}`);
  }

  const text = resp.getContentText();
  return text ? JSON.parse(text) : null;
}

function rtdbSet_(path, value) {
  const baseUrl = normalizeDbUrl_(getRequiredProperty_('RTDB_URL'));
  const accessToken = getAccessToken_();
  const url = `${baseUrl}/${path}.json`;

  const resp = UrlFetchApp.fetch(url, {
    method: 'put',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: { Authorization: `Bearer ${accessToken}` },
    payload: JSON.stringify(value),
  });

  const code = resp.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error(`rtdbSet_ failed (${code}): ${resp.getContentText()}`);
  }
}

function getAccessToken_() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get('SERVICE_ACCESS_TOKEN');
  if (cached) {
    return cached;
  }

  const clientEmail = getRequiredProperty_('SERVICE_ACCOUNT_CLIENT_EMAIL');
  const privateKey = getRequiredProperty_('SERVICE_ACCOUNT_PRIVATE_KEY').replace(/\\n/g, '\n');

  const nowSec = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const claim = {
    iss: clientEmail,
    scope: 'https://www.googleapis.com/auth/cloud-platform',
    aud: 'https://oauth2.googleapis.com/token',
    exp: nowSec + 3600,
    iat: nowSec,
  };

  const encodedHeader = base64UrlEncode_(JSON.stringify(header));
  const encodedClaim = base64UrlEncode_(JSON.stringify(claim));
  const toSign = `${encodedHeader}.${encodedClaim}`;
  const signatureBytes = Utilities.computeRsaSha256Signature(toSign, privateKey);
  const signature = Utilities.base64EncodeWebSafe(signatureBytes).replace(/=+$/, '');
  const jwt = `${toSign}.${signature}`;

  const resp = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post',
    muteHttpExceptions: true,
    payload: {
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    },
  });

  const code = resp.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error(`OAuth token exchange failed (${code}): ${resp.getContentText()}`);
  }

  const json = JSON.parse(resp.getContentText());
  const token = String(json.access_token || '');
  const expiresInSec = Number(json.expires_in || 3600);
  if (!token) {
    throw new Error('OAuth token exchange returned empty access_token');
  }

  cache.put('SERVICE_ACCESS_TOKEN', token, Math.max(60, expiresInSec - 120));
  return token;
}

function base64UrlEncode_(text) {
  return Utilities.base64EncodeWebSafe(text).replace(/=+$/, '');
}

function normalizeDbUrl_(url) {
  return String(url || '').replace(/\/+$/, '');
}

function getRequiredProperty_(key) {
  const value = PropertiesService.getScriptProperties().getProperty(key);
  if (!value || !String(value).trim()) {
    throw new Error(`Missing script property: ${key}`);
  }
  return String(value).trim();
}

function normalize_(value) {
  return String(value || '').trim().toLowerCase();
}

function encodeKey_(value) {
  return encodeURIComponent(String(value || ''));
}

function toNumber_(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : Number.NaN;
}

function haversineKm_(a, b) {
  const R = 6371;
  const dLat = degToRad_(b.lat - a.lat);
  const dLng = degToRad_(b.lng - a.lng);
  const x =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(degToRad_(a.lat)) * Math.cos(degToRad_(b.lat)) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function degToRad_(v) {
  return (v * Math.PI) / 180;
}

function installEveryMinuteTrigger() {
  const existing = ScriptApp.getProjectTriggers();
  for (let i = 0; i < existing.length; i += 1) {
    if (existing[i].getHandlerFunction() === 'processBusArrivalAlerts') {
      ScriptApp.deleteTrigger(existing[i]);
    }
  }

  ScriptApp.newTrigger('processBusArrivalAlerts')
    .timeBased()
    .everyMinutes(1)
    .create();
}

function removeBusArrivalTriggers() {
  const existing = ScriptApp.getProjectTriggers();
  for (let i = 0; i < existing.length; i += 1) {
    if (existing[i].getHandlerFunction() === 'processBusArrivalAlerts') {
      ScriptApp.deleteTrigger(existing[i]);
    }
  }
}
