#!/usr/bin/env node
/**
 * Publishes a packaged extension .zip to the Chrome Web Store via Official API v2
 * (https://chromewebstore.googleapis.com/v2). Zero third-party dependencies.
 *
 * Accepts either:
 *   - CWS_ACCESS_TOKEN (e.g. from Google Cloud Workload Identity Federation), or
 *   - CWS_CLIENT_ID + CWS_CLIENT_SECRET + CWS_REFRESH_TOKEN
 * Plus:
 *   - CWS_PUBLISHER_ID
 *   - CWS_EXTENSION_ID
 *   - Optional: CWS_SKIP_PUBLISH=true (uploads draft without submitting for review)
 */
import fs from 'node:fs';

const zipPath = process.argv[2];
if (!zipPath || !fs.existsSync(zipPath)) {
  console.error(`Usage: node scripts/publish-cws.mjs <path-to-extension.zip> (missing: ${zipPath ?? 'none'})`);
  process.exit(1);
}

const {
  CWS_PUBLISHER_ID,
  CWS_EXTENSION_ID,
  CWS_ACCESS_TOKEN,
  CWS_CLIENT_ID,
  CWS_CLIENT_SECRET,
  CWS_REFRESH_TOKEN,
  CWS_SKIP_PUBLISH,
} = process.env;

if (!CWS_PUBLISHER_ID || !CWS_EXTENSION_ID) {
  console.error('Missing required environment variables: CWS_PUBLISHER_ID and CWS_EXTENSION_ID.');
  process.exit(1);
}

async function getAccessToken() {
  if (CWS_ACCESS_TOKEN) return CWS_ACCESS_TOKEN;
  if (!CWS_CLIENT_ID || !CWS_CLIENT_SECRET || !CWS_REFRESH_TOKEN) {
    console.error('Provide either CWS_ACCESS_TOKEN or CWS_CLIENT_ID + CWS_CLIENT_SECRET + CWS_REFRESH_TOKEN.');
    process.exit(1);
  }
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: CWS_CLIENT_ID,
      client_secret: CWS_CLIENT_SECRET,
      refresh_token: CWS_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) {
    console.error('Failed to exchange OAuth refresh token:', data);
    process.exit(1);
  }
  return data.access_token;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const token = await getAccessToken();
const authHeaders = { Authorization: `Bearer ${token}` };
const itemName = `publishers/${CWS_PUBLISHER_ID}/items/${CWS_EXTENSION_ID}`;

console.log(`Uploading ${zipPath} to Chrome Web Store (${itemName})...`);
const uploadRes = await fetch(`https://chromewebstore.googleapis.com/upload/v2/${itemName}:upload`, {
  method: 'POST',
  headers: { ...authHeaders, 'Content-Type': 'application/zip' },
  body: fs.readFileSync(zipPath),
});
let status = await uploadRes.json();
if (!uploadRes.ok) {
  console.error('Chrome Web Store upload failed:', JSON.stringify(status, null, 2));
  process.exit(1);
}

for (let attempt = 0; status.uploadState === 'IN_PROGRESS' && attempt < 30; attempt++) {
  console.log('Upload processing in progress, polling status...');
  await sleep(3000);
  const pollRes = await fetch(`https://chromewebstore.googleapis.com/v2/${itemName}:fetchStatus`, {
    headers: authHeaders,
  });
  const pollData = await pollRes.json();
  if (!pollRes.ok) {
    console.error('Failed to poll upload status:', JSON.stringify(pollData, null, 2));
    process.exit(1);
  }
  status = { uploadState: pollData.lastAsyncUploadState, crxVersion: pollData.publishedItemRevisionStatus };
}

if (status.uploadState !== 'SUCCEEDED') {
  console.error('Chrome Web Store upload did not succeed:', JSON.stringify(status, null, 2));
  process.exit(1);
}
console.log(`Upload succeeded (${status.crxVersion ?? 'draft ready'}).`);

if (CWS_SKIP_PUBLISH === 'true') {
  console.log('CWS_SKIP_PUBLISH=true — uploaded as draft without submitting for review.');
  process.exit(0);
}

console.log('Submitting item for Chrome Web Store review/publication...');
const publishRes = await fetch(`https://chromewebstore.googleapis.com/v2/${itemName}:publish`, {
  method: 'POST',
  headers: { ...authHeaders, 'Content-Type': 'application/json' },
  body: JSON.stringify({}),
});
const publishData = await publishRes.json();
if (!publishRes.ok) {
  console.error('Chrome Web Store publish call failed:', JSON.stringify(publishData, null, 2));
  process.exit(1);
}
console.log('Chrome Web Store submission complete:', JSON.stringify(publishData));
