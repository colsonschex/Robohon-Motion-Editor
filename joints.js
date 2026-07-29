// joints.js (ESM version)
// Joint registry for the new single‑GLB robot.
// Matches the ALL‑CAPS bone names in the updated GLB.

console.log("Joints registry initialized (ESM)");

export const Joints = {};

// ============================================================
// Servo joint list — MUST match firmware order exactly
// ============================================================

Joints.names = [
    "LEFT_SHOULDER",   // 0
    "RIGHT_SHOULDER",  // 1

    "NECK_TURN",       // 2
    "HEAD_NOD",        // 3
    "HEAD_TILT",       // 4
    "LEFT_ELBOW",      // 5
    "RIGHT_ELBOW",     // 6

    "LEFT_HIP",        // 7
    "LEFT_FOOT",       // 8
    "LEFT_ANKLE",      // 9
    "RIGHT_HIP",       // 10
    "RIGHT_FOOT",      // 11
    "RIGHT_ANKLE"      // 12 (NEW)
];

// ============================================================
// Metadata (optional, used for UI)
// ============================================================

Joints.meta = {
    LEFT_SHOULDER: { type: "shoulder", side: "left" },
    RIGHT_SHOULDER: { type: "shoulder", side: "right" },

    NECK_TURN: { type: "neck" },
    HEAD_NOD: { type: "head" },
    HEAD_TILT: { type: "head" },

    LEFT_ELBOW: { type: "elbow", side: "left" },
    RIGHT_ELBOW: { type: "elbow", side: "right" },

    LEFT_HIP: { type: "hip", side: "left" },
    LEFT_FOOT: { type: "foot", side: "left" },
    LEFT_ANKLE: { type: "ankle", side: "left" },

    RIGHT_HIP: { type: "hip", side: "right" },
    RIGHT_FOOT: { type: "foot", side: "right" },
    RIGHT_ANKLE: { type: "ankle", side: "right" }
};

// ============================================================
// Tag a GLB object as a joint
// ============================================================

Joints.tag = function (obj) {
    obj.userData.isJoint = true;
    const meta = Joints.meta[obj.name];
    if (meta) {
        obj.userData.jointType = meta.type;
        obj.userData.side = meta.side || null;
    }
};

// Called from app.js after GLB load
Joints.applyTags = function (model) {
    model.traverse(obj => {
        if (Joints.names.includes(obj.name)) {
            Joints.tag(obj);
        }
    });
};

// ============================================================
// jointSign — required by rigController.js
// ============================================================

export const jointSign = {
    LEFT_SHOULDER: 1,
    RIGHT_SHOULDER: -1,

    NECK_TURN: 1,
    HEAD_NOD: 1,
    HEAD_TILT: 1,

    LEFT_ELBOW: -1,
    RIGHT_ELBOW: -1,

    LEFT_HIP: 1,
    LEFT_FOOT: -1,
    LEFT_ANKLE: -1,

    RIGHT_HIP: -1,
    RIGHT_FOOT: 1,
    RIGHT_ANKLE: 1
};
