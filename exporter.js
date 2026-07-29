// exporter.js — UPDATED FOR REAL ROBOHON PROTOCOL (2026)
import { Buses, ServoRig } from "./servoRig.js";

// ------------------------------------------------------------
// Correct per‑bus servo ordering (matches firmware exactly)
// ------------------------------------------------------------
const BUS_SERVO_ORDER = {
  [Buses.SHOULDER]: [
    "LEFT_SHOULDER",   // SID1
    "RIGHT_SHOULDER"   // SID2
  ],

  [Buses.HEAD]: [
    "NECK_TURN",       // SID1
    "HEAD_NOD",        // SID2
    "HEAD_TILT",       // SID3
    "LEFT_ELBOW",      // SID4
    "RIGHT_ELBOW"      // SID5
  ],

  [Buses.LEG]: [
    "LEFT_HIP",        // SID1
    "LEFT_FOOT",       // SID2
    "LEFT_ANKLE",      // SID3
    "RIGHT_HIP",       // SID4
    "RIGHT_FOOT",      // SID5
    "RIGHT_ANKLE"      // SID6 (NEW)
  ]
};

// ------------------------------------------------------------
// Editor → Firmware bus ID mapping
// Firmware: 0=LEG, 1=HEAD, 2=SHOULDER
// ------------------------------------------------------------
const BUS_ID_MAP = {
  [Buses.LEG]: 0,
  [Buses.HEAD]: 1,
  [Buses.SHOULDER]: 2
};

// ------------------------------------------------------------
// Exporter: editorMotion → firmwareMotion (JSON)
// ------------------------------------------------------------
export function exportMotion(editorMotion) {
  const frames = editorMotion.frames.map(frame => {
    const angles = {};

    for (const key in frame.angles) {
      angles[key] = frame.angles[key];
    }

    return {
      transition: frame.transition ?? 300,
      angles
    };
  });

  return {
    slot: editorMotion.slot ?? 0,
    name: editorMotion.name ?? "New Motion",
    loop: editorMotion.loop ?? { enabled: false, begin: 0, end: 0, count: 255 },
    jump: editorMotion.jump ?? { enabled: false, begin: 0, end: 0, slot: 0 },
    frames
  };
}

// ------------------------------------------------------------
// Download helper
// ------------------------------------------------------------
export function downloadMotion(motion, filename = "motion.json") {
  const blob = new Blob([JSON.stringify(motion, null, 2)], {
    type: "application/json"
  });

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ------------------------------------------------------------
// Build a correct 30‑byte RoBoHoN frame for a specific bus
// ------------------------------------------------------------
export function exportFrameForBridge(busId, angles) {

  const buf = new Uint8Array(30);

  // Header
  buf[0] = 0x77;
  buf[1] = 0x80;
  buf[2] = BUS_ID_MAP[busId];   // 0=LEG, 1=HEAD, 2=SHOULDER
  buf[3] = 0x03;
  buf[4] = 0x06;                // ALWAYS 6 servos (Sharp protocol)
  buf[5] = 0x00;

  const order = BUS_SERVO_ORDER[busId];
  let idx = 6;

  // Write SID1..SID5 normally
  for (let sid = 1; sid <= 5; sid++) {
    const servoName = order[sid - 1];
    const norm = angles?.[servoName] ?? 0;
    const pos = ServoRig.toPosition(servoName, norm);

    buf[idx++] = pos & 0xFF;
    buf[idx++] = (pos >> 8) & 0xFF;
    buf[idx++] = 0x40;
    buf[idx++] = sid;
  }

  // SID6 (trailer)
  const servoName6 = order[5];
  const norm6 = angles?.[servoName6] ?? 0;
  const pos6 = ServoRig.toPosition(servoName6, norm6);

  buf[26] = pos6 & 0xFF;
  buf[27] = (pos6 >> 8) & 0xFF;
  buf[28] = 0x40;   // SID6 has no ID byte

  // Checksum: sum bytes [6..28]
  let sum = 0;
  for (let i = 6; i < 29; i++) sum += buf[i];
  buf[29] = (256 - (sum & 0xFF)) & 0xFF;

  return buf;
}
