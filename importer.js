import { ServoRig } from "./servoRig.js";

export function importMotion(firmwareMotion) {
  const frames = firmwareMotion.frames.map((frame, index) => {
    // The editor expects:
    // { index, transition, angles: { servoName: normValue } }

    const angles = {};

    for (const servoName in frame.angles) {
      const val = frame.angles[servoName];
      angles[servoName] = val ?? 0;
    }

    return {
      index,
      transition: frame.transition ?? 300,
      angles
    };
  });

  return {
    name: firmwareMotion.name ?? "Imported Motion",
    slot: firmwareMotion.slot ?? 0,
    frames
  };
}
