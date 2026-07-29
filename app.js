console.log("APP.JS STARTED (ROBOHON 3-BUS VERSION)");

/* =========================================================
   IMPORTS (ES MODULES)
   ========================================================= */

import {
    Scene,
    PerspectiveCamera,
    WebGLRenderer,
    Color,
    Vector2,
    Vector3,
    Group,
    HemisphereLight,
    DirectionalLight,
    AmbientLight,
    PlaneGeometry,
    MeshPhongMaterial,
    Mesh,
    Box3,
    DoubleSide,
    GridHelper
} from './js/three.module.js';

import { OrbitControls }     from './js/OrbitControls.js';
import { TransformControls } from './js/TransformControls.js';
import { GLTFLoader }        from './js/GLTFLoader.js';
import { ServoRig, Buses }   from './core/servoRig.js';
import { RigController }     from './core/rigController.js';
import { Timeline }          from './core/timeline.js';
import { importMotion as importRoBoHoNMotion } from "./core/importer.js";
import * as Exporter from "./core/exporter.js";
import { Joints }            from './core/joints.js';
import { RobohonController } from './js/RobohonController.js';
import { Input }             from './core/input.js';

// ===============================
// ROBOT CONTROLLER (USB + BLE + WiFi)
// ===============================
window.controller = new RobohonController();

/* =========================================================
   USB CONNECT (WebSerial)
   ========================================================= */
window.connectRobot = async function () {
    try {
        await controller.connectSerial();
        console.log("USB connected");
    } catch (e) {
        console.error("USB connect failed:", e);
        alert("USB connection failed");
    }
};

/* =========================================================
   BLE CONNECT (WebBluetooth)
   ========================================================= */
window.connectRobotBle = async function () {
    console.log("BLE button clicked");
    try {
        await controller.connectBle();
        console.log("BLE connected");
    } catch (e) {
        console.error("BLE connect failed:", e);
        alert("BLE connection failed: " + e);
    }
};

/* =========================================================
   ⭐ NEW: Wi‑Fi CONNECT (WebSocket)
   ========================================================= */
window.connectRobotWifi = async function () {
    console.log("WiFi button clicked");

    const ip = prompt("Enter robot IP address (e.g. 192.168.1.42):");
    if (!ip) return;

    try {
        await controller.connectWifi(ip);
        console.log("WiFi connected");
    } catch (e) {
        console.error("WiFi connect failed:", e);
        alert("WiFi connection failed: " + e);
    }
};

/* =========================================================
   ⭐ NEW: Hybrid transport-ready helper
   ========================================================= */
window.transportReady = function () {
    const wifiReady = controller?.socket?.readyState === WebSocket.OPEN;
    const bleReady  = controller?.bleRxChar && controller?.bleDevice?.gatt?.connected;
    const usbReady  = controller?.writer;

    return wifiReady || bleReady || usbReady;
};

/* =========================================================
   GLOBALS
   ========================================================= */

let scene, camera, renderer;
let orbitControls, transformControls;
let root;

const gltfLoader = new GLTFLoader();
let plen  = null;
let rig   = null;
let model = null;

let frameTimelineEl = null;

// Rate-limit for continuous send
let _lastSendTime      = 0;
const SEND_INTERVAL_MS = 20;   // 50 Hz — tune down once stable

// Motion properties — persists across export calls
const motionProps = {
    slot: 0,
    name: "New Motion",
    loop: { enabled: false, begin: 0, end: 0, count: 255 },
    jump: { enabled: false, begin: 0, end: 0, slot: 0 }
};

window.Timeline    = Timeline;
window.motionProps = motionProps;

/* =========================================================
   STARTUP
   ========================================================= */

init();
animate();

/* =========================================================
   INIT
   ========================================================= */

function init() {

    frameTimelineEl = document.getElementById("frame-timeline");

    /* --- SCENE --- */
    scene = new Scene();
    scene.background = new Color(0x0d0f12);

    /* --- CAMERA --- */
    camera = new PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 2000);
    window.camera = camera;
    camera.position.set(200, 200, 300);

    /* --- RENDERER --- */
    renderer = new WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    document.body.appendChild(renderer.domElement);

    /* --- ORBIT CONTROLS --- */
    orbitControls = new OrbitControls(camera, renderer.domElement);
    orbitControls.enableDamping = true;
    orbitControls.dampingFactor = 0.08;

    /* --- TRANSFORM CONTROLS --- */
    transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setMode("rotate");
    transformControls.setSpace("local");
    scene.add(transformControls);

    transformControls.addEventListener("dragging-changed", (event) => {
        orbitControls.enabled = !event.value;
    });

    /* =========================================================
       LIVE ROBOT SYNC + FRAME WRITEBACK (DURING DRAG)
       ========================================================= */
    transformControls.addEventListener("objectChange", () => {
        if (!rig) return;

        const joint = transformControls.object;
        if (!joint) return;

        const angles = rig.getAngleMap();

        const frame = Timeline.frames[Timeline.currentFrame];
        if (frame) frame.angles = angles;

        // Transport checks (USB or BLE or WiFi)
        const usbReady  = controller?.writer;
        const bleReady  = controller?.bleRxChar && controller?.bleDevice?.gatt?.connected;
        const wifiReady = controller?.socket?.readyState === WebSocket.OPEN;   // ⭐ NEW

        if (wifiReady || bleReady || usbReady) {                               // ⭐ UPDATED
            controller.sendFullFrame(angles);
        }
    });

    transformControls.addEventListener("mouseUp", () => {
        if (!rig) return;
        const idx = Timeline.currentFrame;
        if (Timeline.frames[idx]) {
            captureFrameThumbnail(idx);
            renderFrameTimeline();
        }
    });

    /* --- LIGHTS --- */
    scene.add(new HemisphereLight(0xffffff, 0x444444, 1.0));
    const dir = new DirectionalLight(0xffffff, 1.0);
    dir.position.set(100, 200, 100);
    scene.add(dir);
    scene.add(new AmbientLight(0xffffff, 0.4));

    /* --- GRID + FLOOR --- */
    const grid = new GridHelper(1000, 4, 0x00ffff, 0x0088ff);
    grid.material.opacity    = 0.9;
    grid.material.transparent = true;
    scene.add(grid);

    const floor = new Mesh(
        new PlaneGeometry(1000, 1000),
        new MeshPhongMaterial({ color: 0x050505, shininess: 40 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    /* --- ROOT GROUP --- */
    root = new Group();
    scene.add(root);

    /* --- LOAD ROBOT --- */
    loadRobot();

    /* --- ROBOHON CONTROLLER --- */
    plen = controller;      // both names point to the SAME object
    window.usb = controller;
}

window.startSync = () => {

    const usbReady  = controller && controller.writer;
    const bleReady  = controller && controller.bleRxChar;
    const wifiReady = controller?.socket?.readyState === WebSocket.OPEN;   // ⭐ NEW

    if (!rig || (!usbReady && !bleReady && !wifiReady)) {                  // ⭐ UPDATED
        console.warn("Cannot start sync — robot not connected or rig not ready.");
        return;
    }

    Timeline.playing  = true;
    Timeline.elapsed  = 0;
    Timeline.lastTime = performance.now();

    console.log("Robohon Sync started (USB, BLE, or WiFi).");              // ⭐ UPDATED
};

window.stopSync = () => {
    Timeline.playing = false;
    console.log("Robohon Sync stopped.");
};


    /* =========================================================
       OPEN MOTION (file input handler)
       ========================================================= */
    document.getElementById("open-motion-input").addEventListener("change", (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (ev) => {
            try {
                const motion = JSON.parse(ev.target.result);
                importMotion(motion);
            } catch (err) {
                console.error("Failed to parse motion file:", err);
                alert("Invalid motion file — could not parse JSON.");
            }
        };
        reader.readAsText(file);
        e.target.value = "";
    });

    /* =========================================================
       MOTION PROPERTIES DIALOG
       ========================================================= */
    window.openMotionProps = () => {
        document.getElementById("prop-slot").value = motionProps.slot;
        document.getElementById("prop-name").value = motionProps.name;

        const loopCb = document.getElementById("prop-loop-enabled");
        loopCb.checked = motionProps.loop.enabled;
        document.getElementById("loop-section").classList
            .toggle("disabled", !motionProps.loop.enabled);
        document.getElementById("prop-loop-begin").value = motionProps.loop.begin;
        document.getElementById("prop-loop-end").value   = motionProps.loop.end;
        document.getElementById("prop-loop-count").value = motionProps.loop.count;

        const jumpCb = document.getElementById("prop-jump-enabled");
        jumpCb.checked = motionProps.jump.enabled;
        document.getElementById("jump-section").classList
            .toggle("disabled", !motionProps.jump.enabled);
        document.getElementById("prop-jump-begin").value = motionProps.jump.begin;
        document.getElementById("prop-jump-end").value   = motionProps.jump.end;
        document.getElementById("prop-jump-slot").value  = motionProps.jump.slot;

        document.getElementById("motion-props-overlay").classList.add("open");
    };

    window.closeMotionProps = () => {
        document.getElementById("motion-props-overlay").classList.remove("open");
    };

    window.saveMotionProps = () => {
        motionProps.slot = parseInt(
            document.getElementById("prop-slot").value,
            10
        ) || 0;
        motionProps.name = document.getElementById("prop-name").value.trim() || "New Motion";

        motionProps.loop.enabled = document.getElementById("prop-loop-enabled").checked;
        motionProps.loop.begin   = parseInt(
            document.getElementById("prop-loop-begin").value,
            10
        ) || 0;
        motionProps.loop.end     = parseInt(
            document.getElementById("prop-loop-end").value,
            10
        ) || 0;
        motionProps.loop.count   = parseInt(
            document.getElementById("prop-loop-count").value,
            10
        ) || 255;

        motionProps.jump.enabled = document.getElementById("prop-jump-enabled").checked;
        motionProps.jump.begin   = parseInt(
            document.getElementById("prop-jump-begin").value,
            10
        ) || 0;
        motionProps.jump.end     = parseInt(
            document.getElementById("prop-jump-end").value,
            10
        ) || 0;
        motionProps.jump.slot    = parseInt(
            document.getElementById("prop-jump-slot").value,
            10
        ) || 0;

        window.closeMotionProps();
    };
	document.getElementById("motion-props-overlay").addEventListener("click", (e) => {
        if (e.target === document.getElementById("motion-props-overlay")) {
            window.closeMotionProps();
        }
    });

    /* --- EXPORT --- */
    window.exportMotion = () => {
        const editorMotion = {
            slot: motionProps.slot,
            name: motionProps.name,
            loop: motionProps.loop,
            jump: motionProps.jump,
            frames: Timeline.frames
        };

        const motion = Exporter.exportMotion(editorMotion);
        Exporter.downloadMotion(motion, `${motionProps.name || "motion"}.json`);
    };

    /* =========================================================
       FRAME CONTROL BUTTONS
       ========================================================= */
    window.nextFrame = () => {
        Timeline.playing  = false;
        Timeline.elapsed  = 0;
        Timeline.lastTime = performance.now();
        Timeline.nextFrame();
        snapRobotToCurrentFrame();
        renderFrameTimeline();
    };

    window.prevFrame = () => {
        Timeline.playing  = false;
        Timeline.elapsed  = 0;
        Timeline.lastTime = performance.now();
        Timeline.prevFrame();
        snapRobotToCurrentFrame();
        renderFrameTimeline();
    };

    window.togglePlay = () => {
        Timeline.playing  = !Timeline.playing;
        Timeline.elapsed  = 0;
        Timeline.lastTime = performance.now();
        renderFrameTimeline();
    };

    window.addEventListener("resize", onWindowResize);

/* =========================================================
   IMPORT MOTION (RoBoHoN-only)
   ========================================================= */

function importMotion(motion) {
    if (!rig) {
        alert("Robot not loaded yet — wait for the model to finish loading.");
        return;
    }

    // Validate RoBoHoN format
    if (!motion.frames ||
        !Array.isArray(motion.frames) ||
        motion.frames.length === 0 ||
        !motion.frames[0].angles) {
        alert("Invalid RoBoHoN motion file — missing frames or angles.");
        return;
    }

    Timeline.playing  = false;
    Timeline.elapsed  = 0;
    Timeline.lastTime = performance.now();
    transformControls.detach();

    let imported;

    try {
        imported = importRoBoHoNMotion(motion);
    } catch (err) {
        console.error("importMotion failed:", err);
        alert("Could not parse RoBoHoN motion — check console.");
        return;
    }

    motionProps.slot = imported.slot ?? 0;
    motionProps.name = imported.name ?? "New Motion";
    motionProps.loop = { enabled: false, begin: 0, end: 0, count: 255 };
    motionProps.jump = { enabled: false, begin: 0, end: 0, slot: 0 };

    Timeline.frames = imported.frames.map((f, i) => ({
        index:      i,
        angles:     f.angles,
        transition: f.transition ?? 300,
        thumbnail:  ""
    }));
    Timeline.currentFrame = 0;

    snapRobotToCurrentFrame();
    renderFrameTimeline();

    captureThumbnailsSequentially(0, () => {
        Timeline.currentFrame = 0;
        snapRobotToCurrentFrame();
        renderFrameTimeline();
    });

    console.log(`Imported "${motionProps.name}" — ${Timeline.frames.length} frames`);
}

/* =========================================================
   SEQUENTIAL THUMBNAIL CAPTURE
   ========================================================= */

function captureThumbnailsSequentially(index, onComplete) {
    if (index >= Timeline.frames.length) {
        if (onComplete) onComplete();
        return;
    }
    rig.applyAngleMap(Timeline.frames[index].angles);
    requestAnimationFrame(() => {
        captureFrameThumbnail(index);
        renderFrameTimeline();
        captureThumbnailsSequentially(index + 1, onComplete);
    });
}

/* =========================================================
   LOAD ROBOT
   ========================================================= */

function loadRobot() {
    gltfLoader.load(
        "assets/glb/robot_v2.glb",
        (gltf) => {
            model = gltf.scene;

            model.traverse((obj) => {
                if (obj.isMesh) {
                    obj.castShadow    = true;
                    obj.receiveShadow = true;
                    if (obj.material) obj.material.side = DoubleSide;
                }
            });

            Joints.applyTags(model);
            root.add(model);

            const box = new Box3().setFromObject(model);
            model.position.y -= box.min.y;

            rig        = new RigController(model);
            window.rig = rig;

            Timeline.addFrame(rig);

            const fullBox = new Box3().setFromObject(root);
            const center  = new Vector3();
            fullBox.getCenter(center);
            orbitControls.target.copy(center);

            const size = fullBox.getSize(new Vector3()).length();
            camera.position.set(center.x, center.y + size * 0.5, center.z + size * 2.5);
            orbitControls.update();

            window.model    = model;
            window.ServoRig = ServoRig;

            Input.init({
                root,
                camera,
                renderer,
                orbit: orbitControls,
                transform: transformControls
            });

            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    captureFrameThumbnail(0);
                    renderFrameTimeline();
                });
            });
        },
        undefined,
        (err) => console.error("GLB load failed:", err)
    );
}

/* =========================================================
   SNAP ROBOT TO SELECTED FRAME
   ========================================================= */

function snapRobotToCurrentFrame() {
    const i = Timeline.currentFrame;
    if (i == null || !Timeline.frames[i]) return;
    rig.applyAngleMap(Timeline.frames[i].angles);
}

/* =========================================================
   FRAME THUMBNAILS + TIMELINE UI
   ========================================================= */

function captureFrameThumbnail(frameIndex) {
    const frame = Timeline.frames[frameIndex];
    if (!frame) return;

    const wasVisible          = transformControls.visible;
    transformControls.visible = false;
    renderer.render(scene, camera);

    try {
        frame.thumbnail = renderer.domElement.toDataURL("image/png");
    } catch (e) {
        console.warn("Thumbnail capture failed:", e);
    }

    transformControls.visible = wasVisible;
}
function renderFrameTimeline() {
    if (!frameTimelineEl || !Timeline.frames) return;

    frameTimelineEl.innerHTML = "";
    const currentIndex = Timeline.currentFrame;

    Timeline.frames.forEach((frame, index) => {
        const item = document.createElement("div");
        item.className = "frame-item";
        if (index === currentIndex) item.classList.add("selected");

        const img = document.createElement("img");
        img.className = "frame-thumb";
        img.src       = frame.thumbnail || "";
        item.appendChild(img);

        const meta = document.createElement("div");
        meta.className   = "frame-meta";
        meta.textContent = `Frame: ${index}`;
        item.appendChild(meta);

        const trans = document.createElement("div");
        trans.className   = "frame-meta";
        const tv          = frame.transition ?? 300;
        trans.textContent = `Transition: ${tv} ms`;
        item.appendChild(trans);

        const slider      = document.createElement("input");
        slider.type       = "range";
        slider.className  = "frame-slider";
        slider.min        = "50";
        slider.max        = "5000";
        slider.step       = "10";
        slider.value      = tv.toString();
        slider.addEventListener("input", (e) => {
            const val        = parseInt(e.target.value, 10) || 300;
            frame.transition = val;
            trans.textContent = `Transition: ${val} ms`;
        });
        item.appendChild(slider);

        item.addEventListener("click", () => {
            Timeline.playing  = false;
            Timeline.elapsed  = 0;
            Timeline.lastTime = performance.now();
            Timeline.currentFrame = index;
            snapRobotToCurrentFrame();
            renderFrameTimeline();
        });

        frameTimelineEl.appendChild(item);
    });

    const addBtn       = document.createElement("div");
    addBtn.className   = "add-frame-button";
    addBtn.textContent = "+";
    addBtn.addEventListener("click", () => {
        if (!rig) return;
        Timeline.playing  = false;
        Timeline.elapsed  = 0;
        Timeline.lastTime = performance.now();
        const idx         = Timeline.addFrame(rig);
        Timeline.currentFrame = idx;
        captureFrameThumbnail(idx);
        snapRobotToCurrentFrame();
        renderFrameTimeline();
    });
    frameTimelineEl.appendChild(addBtn);
}

/* =========================================================
   RESIZE
   ========================================================= */

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

/* =========================================================
   ANIMATE
   ========================================================= */

function animate() {
    requestAnimationFrame(animate);
    orbitControls.update();

    const now = performance.now();

    if (rig) {
        if (Timeline.playing) {
            Timeline.update(rig);
        }

        // Continuous send — only during playback, not during drag
        if (plen && plen.writer && typeof plen.sendFullFrame === "function") {
            if (Timeline.playing && now - _lastSendTime >= SEND_INTERVAL_MS) {
                _lastSendTime = now;
                plen.sendFullFrame(rig.getAngleMap());
            }
        }
    }

    renderer.render(scene, camera);
}