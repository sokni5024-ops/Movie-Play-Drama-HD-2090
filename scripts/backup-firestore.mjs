/**
 * 100% Free Spark-Plan Firestore JSON Backup Exporter
 * Uses zero-dependency Node.js 20 + Google OAuth2 JWT + Firestore REST API.
 * Never uses paid Cloud Functions or paid Cloud Storage export buckets.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const COLLECTIONS = [
  'settings',
  'movies',
  'ads',
  'sponsors',
  'promo_videos',
  'announcements',
  'vip_requests',
  'vip_passes',
  'quota_metrics',
  'admins',
];

function base64url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function getAccessToken(serviceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64url(
    JSON.stringify({
      iss: serviceAccount.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );
  const sign = crypto.createSign('RSA-SHA256');
  sign.update(`${header}.${payload}`);
  const signature = sign
    .sign(serviceAccount.private_key, 'base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${payload}.${signature}`,
    }),
  });
  if (!res.ok) {
    throw new Error(`OAuth token exchange failed: ${res.status} ${await res.text()}`);
  }
  const data = await res.json();
  return data.access_token;
}

function decodeFirestoreValue(val) {
  if (!val || typeof val !== 'object') return val;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    return (val.arrayValue.values || []).map(decodeFirestoreValue);
  }
  if ('mapValue' in val) {
    const out = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return val;
}

async function fetchCollection(projectId, databaseId, collectionName, token) {
  const docs = [];
  let pageToken = '';
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents/${collectionName}`;

  do {
    const url = pageToken ? `${baseUrl}?pageSize=200&pageToken=${encodeURIComponent(pageToken)}` : `${baseUrl}?pageSize=200`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 404) break;
    if (!res.ok) {
      throw new Error(`Failed reading ${collectionName}: ${res.status} ${await res.text()}`);
    }
    const json = await res.json();
    for (const doc of json.documents || []) {
      const id = doc.name.split('/').pop();
      const data = {};
      for (const [k, v] of Object.entries(doc.fields || {})) {
        data[k] = decodeFirestoreValue(v);
      }
      docs.push({ id, ...data });
    }
    pageToken = json.nextPageToken || '';
  } while (pageToken);

  return docs;
}

async function main() {
  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!rawServiceAccount) {
    throw new Error('Missing FIREBASE_SERVICE_ACCOUNT_JSON GitHub Secret.');
  }
  const serviceAccount = JSON.parse(rawServiceAccount);
  const projectId = process.env.FIREBASE_PROJECT_ID || serviceAccount.project_id;
  const databaseId = process.env.FIREBASE_DATABASE_ID || '(default)';

  const token = await getAccessToken(serviceAccount);
  const snapshot = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    projectId,
    databaseId,
    collections: {},
  };

  for (const col of COLLECTIONS) {
    snapshot.collections[col] = await fetchCollection(projectId, databaseId, col, token);
  }

  const outDir = path.resolve(process.cwd(), 'backups');
  fs.mkdirSync(outDir, { recursive: true });
  const dateStamp = new Date().toISOString().slice(0, 10);
  const outPath = path.join(outDir, `firestore-backup-${dateStamp}.json`);
  fs.writeFileSync(outPath, JSON.stringify(snapshot, null, 2), 'utf8');
  console.log(`Backup written successfully to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
