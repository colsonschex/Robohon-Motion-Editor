// core/servoRig.js
// Range values empirically measured June 2026

// ============================================================
// BUS → PIN MAPPING (matches firmware routing)
// ============================================================
//
// LEG bus       -> UART1 TX on GPIO 4 -> busId 0
// HEAD bus      -> Bit-bang TX on GPIO 6 -> busId 1
// SHOULDER bus  -> Bit-bang TX on GPIO 5 -> busId 2
//
export const Buses = {
    LEG: 0,
    HEAD: 1,        // matches BUS_HEAD_ID = 1
    SHOULDER: 2     // matches BUS_SHOULDER_ID = 2
};

// ============================================================
// ServoRig: Joint definitions
// ============================================================

export const ServoRig = {

    /* ============================================================
       SHOULDER BUS (IDs 1–2)
       ============================================================ */

    LEFT_SHOULDER: {
        bus: Buses.SHOULDER,
        sid: 1,
        home: 2839,
        dPos: 21800,
        dNeg: -27000,
        node: "LEFT_SHOULDER",
        axis: [1, 0, 0]
    },

    RIGHT_SHOULDER: {
        bus: Buses.SHOULDER,
        sid: 2,
        home: -2330,
        dPos: 26400,
        dNeg: -22000,
        node: "RIGHT_SHOULDER",
        axis: [1, 0, 0]
    },

    /* ============================================================
       HEAD / ELBOW BUS (IDs 1–5)
       ============================================================ */

    NECK_TURN: {
        bus: Buses.HEAD,
        sid: 1,
        home: 239,
        dPos: 14600,
        dNeg: -15400,
        node: "HEAD",
        axis: [0, 1, 0]
    },

    HEAD_NOD: {
        bus: Buses.HEAD,
        sid: 2,
        home: -2530,
        dPos: 3000,
        dNeg: -200,
        node: "HEAD",
        axis: [1, 0, 0]
    },

    HEAD_TILT: {
        bus: Buses.HEAD,
        sid: 3,
        home: 2270,
        dPos: 5400,
        dNeg: -4400,
        node: "HEAD",
        axis: [0, 0, 1]
    },

    LEFT_ELBOW: {
        bus: Buses.HEAD,
        sid: 4,
        home: 1565,
        dPos: 14400,
        dNeg: -3400,
        node: "LEFT_ELBOW",
        axis: [0, 0, 1]
    },

    RIGHT_ELBOW: {
        bus: Buses.HEAD,
        sid: 5,
        home: -1256,
        dPos: 3000,
        dNeg: -15000,
        node: "RIGHT_ELBOW",
        axis: [0, 0, 1]
    },

    /* ============================================================
       LEG BUS (IDs 1–6)
       ============================================================ */

    LEFT_HIP: {
        bus: Buses.LEG,
        sid: 1,
        home: 1439,
        dPos: 20000,
        dNeg: -19400,
        node: "LEFT_HIP",
        axis: [1, 0, 0]
    },

    LEFT_FOOT: {
        bus: Buses.LEG,
        sid: 2,
        home: -2330,
        dPos: 15000,
        dNeg: -18200,
        node: "LEFT_FOOT",
        axis: [1, 0, 0]
    },

    LEFT_ANKLE: {
        bus: Buses.LEG,
        sid: 3,
        home: -36,
        dPos: 1800,
        dNeg: -5600,
        node: "LEFT_ANKLE",
        axis: [0, 0, 1]
    },

    RIGHT_HIP: {
        bus: Buses.LEG,
        sid: 4,
        home: 1565,
        dPos: 17400,
        dNeg: -22400,
        node: "RIGHT_HIP",
        axis: [1, 0, 0]
    },

    RIGHT_FOOT: {
        bus: Buses.LEG,
        sid: 5,
        home: -1256,
        dPos: 18200,
        dNeg: -14000,
        node: "RIGHT_FOOT",
        axis: [1, 0, 0]
    },

    // ⭐ NEW: Real servo (SID6)
    RIGHT_ANKLE: {
        bus: Buses.LEG,
        sid: 6,
        home: 109,        // confirmed trailer home value
        dPos: 5400,       // based on your sweep
        dNeg: -5600,      // symmetric with left ankle
        node: "RIGHT_ANKLE",
        axis: [0, 0, 1]
    }
};

// ============================================================
// Helper: Convert normalized [-1..+1] → servo position
// ============================================================

Object.defineProperty(ServoRig, "toPosition", {
    value: function (servoName, norm) {
        const j = ServoRig[servoName];
        if (!j) return 0;

        const n = Math.max(-1, Math.min(1, norm ?? 0));
        const delta = n >= 0 ? j.dPos * n : Math.abs(j.dNeg) * n;

        return Math.round(j.home + delta);
    },
    enumerable: false
});
