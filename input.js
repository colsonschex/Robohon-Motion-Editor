// input.js (ESM version)
// Centralized input manager for the new Motion Editor.
// Handles: joint selection, camera freeze, TransformControls activation,
// keyboard shortcuts, and integration with Timeline.

import { Raycaster, Vector2 } from '../js/three.module.js';
import { Timeline } from './timeline.js';
import { ServoRig } from './servoRig.js';

console.log("input.js loaded (ESM)");

export const Input = {

    root: null,
    camera: null,
    renderer: null,
    orbit: null,
    transform: null,

    hoveredJoint: null,
    selectedJoint: null,

    raycaster: null,
    mouse: null,

    init({ root, camera, renderer, orbit, transform }) {

        this.root = root;
        this.camera = camera;
        this.renderer = renderer;
        this.orbit = orbit;
        this.transform = transform;

        this.raycaster = new Raycaster();
        this.mouse = new Vector2();

        // Pointer events
        renderer.domElement.addEventListener("pointermove", e => this.onPointerMove(e));
        renderer.domElement.addEventListener("pointerdown", e => this.onPointerDown(e));
        renderer.domElement.addEventListener("pointerup",   e => this.onPointerUp(e));

        window.addEventListener("keydown", e => this.onKeyDown(e));

        console.log("Input system initialized");
    },

    // ------------------------------------------------------------
    // Pointer → raycast → hover highlight
    // ------------------------------------------------------------
    onPointerMove(event) {

        const rect = this.renderer.domElement.getBoundingClientRect();
        this.mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        this.mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

        this.raycaster.setFromCamera(this.mouse, this.camera);

        // Raycast against ALL objects in the scene
        const hits = this.raycaster.intersectObjects(this.root.children, true);

        // Find the nearest joint in the parent chain
        let joint = null;
        if (hits.length > 0) {
            let obj = hits[0].object;
            while (obj && !obj.userData.isJoint) {
                obj = obj.parent;
            }
            joint = obj;
        }

        // Hover logic
        if (joint) {
            if (this.hoveredJoint !== joint) {
                this.hoveredJoint = joint;
                this.renderer.domElement.style.cursor = "pointer";
            }
        } else {
            this.hoveredJoint = null;
            this.renderer.domElement.style.cursor = "default";
        }
    },

    // ------------------------------------------------------------
    // Pointer down → select joint OR deselect
    // ------------------------------------------------------------
    onPointerDown(event) {
        if (event.button !== 0) return; // left click only
        if (this.transform.dragging) return;

        if (this.hoveredJoint) {
            this.selectJoint(this.hoveredJoint);
            this.orbit.enabled = false;
        } else {
            // ⭐ Deselect when clicking background
            this.selectedJoint = null;
            this.transform.detach();
        }
    },

    // ------------------------------------------------------------
    // Pointer up → re-enable orbit
    // ------------------------------------------------------------
    onPointerUp() {
    // Don't re-enable orbit here — dragging-changed handles it
    // Only re-enable if we're not mid-drag
    if (!this.transform.dragging) {
        this.orbit.enabled = true;
    }
},

    // ------------------------------------------------------------
    // Select a joint + apply axis limits
    // ------------------------------------------------------------
    selectJoint(joint) {
        this.selectedJoint = joint;
        this.transform.attach(joint);

        // ⭐ Apply servo axis limits (same logic as old app.js)
// Reset all axes ON before applying limits
this.transform.showX = true;
this.transform.showY = true;
this.transform.showZ = true;

// Apply servo axis limits
const servo = ServoRig[joint.name];
if (servo) {
    const axis = servo.axis;
    this.transform.showX = axis[0] !== 0;
    this.transform.showY = axis[1] !== 0;
    this.transform.showZ = axis[2] !== 0;
}

        console.log("Selected joint:", joint.name);
    },

    // ------------------------------------------------------------
    // Keyboard shortcuts
    // ------------------------------------------------------------
    onKeyDown(event) {

        switch (event.key.toLowerCase()) {

            case "f": // frame capture
                if (Timeline.frames.length === 0) {
                    Timeline.addFrame(this.root);
                } else {
                    Timeline.captureFrame(Timeline.currentFrame, this.root);
                }
                console.log("Captured frame", Timeline.currentFrame);
                break;

            case "n": // new frame
                Timeline.addFrame(this.root);
                Timeline.currentFrame = Timeline.frames.length - 1;
                console.log("Added new frame", Timeline.currentFrame);
                break;

            case " ": // spacebar → play/pause
                if (Timeline.playing) Timeline.stop();
                else Timeline.play();
                break;

            case "arrowleft":
                if (Timeline.currentFrame > 0) {
                    Timeline.currentFrame--;
                    Timeline.applyFrame(Timeline.currentFrame, this.root);
                }
                break;

            case "arrowright":
                if (Timeline.currentFrame < Timeline.frames.length - 1) {
                    Timeline.currentFrame++;
                    Timeline.applyFrame(Timeline.currentFrame, this.root);
                }
                break;
        }
    }
};
