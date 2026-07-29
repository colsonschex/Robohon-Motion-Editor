// rigController.js (ESM)
// Drift-free servo-angle rig controller using axis-projection math.
// All public angles are NORMALIZED: -1.0 (full negative) to +1.0 (full positive)
// Internal math uses radians. PLEN units never leave this file.

import * as THREE from "../js/three.module.js";
import { ServoRig } from "./servoRig.js";
import { jointSign } from "./joints.js";

// Max PLEN-unit swing used for normalization.
// 1800 = 180 degrees in 0.1deg units — full mechanical range reference.
const PLEN_MAX = 1800;

export class RigController {

    constructor(root) {
        this.root  = root;
        this.nodes = {};   // servoName → THREE.Object3D
        this.home  = {};   // servoName → home quaternion
        this.axis  = {};   // servoName → THREE.Vector3
        this._init();
    }

    _init() {
        for (const name in ServoRig) {
            const cfg  = ServoRig[name];
            const node = this.root.getObjectByName(cfg.node);

		if (!node) {
			console.warn("Servo node missing:", name);
			continue; // skip but do NOT fail rig
		}

            this.nodes[name] = node;
            this.home[name]  = node.quaternion.clone();

            const axis = new THREE.Vector3(...cfg.axis);
            axis.normalize();
            this.axis[name] = axis;
        }
    }

    // ------------------------------------------------------------
    // INTERNAL: GLB node → PLEN units (0.1 deg)
    // ------------------------------------------------------------
    _getPlenAngle(name) {
        const node = this.nodes[name];
        if (!node) return 0;

        const rel  = this.home[name].clone().invert().multiply(node.quaternion);
        const axis = this.axis[name];

        const v          = new THREE.Vector3(rel.x, rel.y, rel.z);
        const proj       = v.dot(axis);
        const theta_half = Math.atan2(proj, rel.w);
        let   theta      = theta_half * 2;

        if (jointSign[name] === -1) theta = -theta;

        return Math.round(theta * 1800 / Math.PI);
    }

    // ------------------------------------------------------------
    // INTERNAL: PLEN units → set GLB node rotation
    // ------------------------------------------------------------
    _setPlenAngle(name, plen) {
        const cfg  = ServoRig[name];
        const node = this.nodes[name];
        if (!node) return;

        // Clamp to physical limits if defined
        if (cfg.min != null && cfg.max != null) {
            plen = Math.max(cfg.min, Math.min(cfg.max, plen));
        }

        let theta = plen * Math.PI / 1800;
        if (jointSign[name] === -1) theta = -theta;

        const q = new THREE.Quaternion();
        q.setFromAxisAngle(this.axis[name], theta);
        node.quaternion.copy(this.home[name]).multiply(q);
    }

    // ------------------------------------------------------------
    // PUBLIC: get normalized angle -1..+1
    // ------------------------------------------------------------
    getAngle(name) {
        const plen = this._getPlenAngle(name);
        return Math.max(-1, Math.min(1, plen / PLEN_MAX));
    }

    // ------------------------------------------------------------
    // PUBLIC: set from normalized angle -1..+1
    // ------------------------------------------------------------
    setAngle(name, norm) {
        const n    = Math.max(-1, Math.min(1, norm ?? 0));
        const plen = Math.round(n * PLEN_MAX);
        this._setPlenAngle(name, plen);
    }

    // ------------------------------------------------------------
    // Extract all normalized angles (for saving a frame / sending)
    // ------------------------------------------------------------
    getAngleMap() {
        const map = {};
        for (const name in this.nodes) {
            map[name] = this.getAngle(name);
        }
        return map;
    }

    // ------------------------------------------------------------
    // Apply a saved normalized angle map (for snapping to a frame)
    // ------------------------------------------------------------
    applyAngleMap(map) {
        if (!map) return;

        if (Array.isArray(map)) {
            let i = 0;
            for (const name in this.nodes) {
                this.setAngle(name, map[i++]);
            }
            return;
        }

        for (const name in map) {
            if (this.nodes[name]) {
                this.setAngle(name, map[name]);
            }
        }
    }

    // ------------------------------------------------------------
    // Extract normalized angle from a dragged Object3D
    // (used during live drag before committing to node)
    // ------------------------------------------------------------
    updateFromObject3D(name, joint) {
        if (!this.nodes[name]) return 0;

        const rel  = this.home[name].clone().invert().multiply(joint.quaternion);
        const axis = this.axis[name];

        const v          = new THREE.Vector3(rel.x, rel.y, rel.z);
        const proj       = v.dot(axis);
        const theta_half = Math.atan2(proj, rel.w);
        let   theta      = theta_half * 2;

        if (jointSign[name] === -1) theta = -theta;

        const plen = Math.round(theta * 1800 / Math.PI);
        return Math.max(-1, Math.min(1, plen / PLEN_MAX));
    }
}