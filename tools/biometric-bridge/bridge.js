/**
 * Kilelo biometric bridge — run on any PC at the school (same network as the devices).
 *
 *   KILELO_URL=https://api.yourdomain.co.ke/api DEVICE_KEY=<from Kilelo → Attendance → Devices> \
 *   DEVICE_IP=192.168.1.201 node bridge.js
 *
 * Every POLL_SECONDS it reads new attendance logs from the device and posts them to
 * POST /attendance/device/push. The device user ID (PIN) must equal the learner's
 * biometric PIN or admission number in Kilelo.
 */
const ZKLib = require('node-zklib');
const fs = require('fs');

const URL = process.env.KILELO_URL ?? 'http://localhost:4000/api';
const KEY = process.env.DEVICE_KEY;
const IP = process.env.DEVICE_IP ?? '192.168.1.201';
const PORT = Number(process.env.DEVICE_PORT ?? 4370);
const POLL = Number(process.env.POLL_SECONDS ?? 60) * 1000;
const STATE = `.last-${IP}.json`;

if (!KEY) { console.error('Set DEVICE_KEY (create the device in Kilelo first)'); process.exit(1); }

let last = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')).last : 0;

async function tick() {
  const zk = new ZKLib(IP, PORT, 10000, 4000);
  try {
    await zk.createSocket();
    const { data } = await zk.getAttendances();
    const fresh = data
      .map((r) => ({ pin: String(r.deviceUserId), time: new Date(r.recordTime) }))
      .filter((r) => r.time.getTime() > last);
    if (fresh.length) {
      const res = await fetch(`${URL}/attendance/device/push`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-device-key': KEY },
        body: JSON.stringify({ records: fresh.map((r) => ({ pin: r.pin, timestamp: r.time.toISOString() })) }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message ?? res.statusText);
      last = Math.max(...fresh.map((r) => r.time.getTime()));
      fs.writeFileSync(STATE, JSON.stringify({ last }));
      console.log(new Date().toLocaleTimeString(), `sent ${fresh.length}`, body);
    }
  } catch (e) {
    console.error(new Date().toLocaleTimeString(), 'error:', e.message ?? e);
  } finally {
    try { await zk.disconnect(); } catch { /* ignore */ }
  }
}

tick();
setInterval(tick, POLL);
