// js/RobohonController.js
import { ServoRig, Buses } from "../core/servoRig.js";
import { exportFrameForBridge } from "../core/exporter.js";

const NUS_SERVICE_UUID = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
const NUS_RX_CHAR_UUID = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";
const NUS_TX_CHAR_UUID = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";

export class RobohonController {

    constructor() {
        // USB transport
        this.port   = null;
        this.writer = null;

        // BLE transport
        this.bleDevice  = null;
        this.bleServer  = null;
        this.bleService = null;
        this.bleRxChar  = null;
        this.bleTxChar  = null;

        // Wi‑Fi WebSocket transport
        this.socket = null;

        // Frame routing
        this._currentBusId = null;

        // Latest-frame pump state
        this._pendingFrame = null;
        this._sending      = false;

        // Lookup tables per bus
        this.legLookup      = {};
        this.shoulderLookup = {};
        this.headLookup     = {};

        for (const name in ServoRig) {
            const j = ServoRig[name];

            if (j.bus === Buses.LEG) {
                this.legLookup[j.sid] = name;
            }
            else if (j.bus === Buses.SHOULDER) {
                this.shoulderLookup[j.sid] = name;
            }
            else if (j.bus === Buses.HEAD) {     // FIXED
                this.headLookup[j.sid] = name;
            }
        }

        console.log("LEG lookup:", this.legLookup);
        console.log("SHOULDER lookup:", this.shoulderLookup);
        console.log("HEAD lookup:", this.headLookup);
    }

    /* =========================================================
       SERIAL CONNECT (WebSerial)
       ========================================================= */
    async connectSerial() {
        this.port = await navigator.serial.requestPort();
        await this.port.open({ baudRate: 115200 });
        this.writer = this.port.writable.getWriter();

        console.log("Connected to ESP32 bridge (WebSerial OK)");
    }

    /* =========================================================
       BLE CONNECT (WebBluetooth, NUS)
       ========================================================= */
    async connectBle() {
        this.bleDevice = await navigator.bluetooth.requestDevice({
            filters: [{ namePrefix: "RoBoHoN" }],
            optionalServices: [NUS_SERVICE_UUID]
        });

        this.bleDevice.addEventListener("gattserverdisconnected", () => {
            console.warn("BLE disconnected");
            this.bleServer  = null;
            this.bleService = null;
            this.bleRxChar  = null;
            this.bleTxChar  = null;
        });

        this.bleServer  = await this.bleDevice.gatt.connect();
        this.bleService = await this.bleServer.getPrimaryService(NUS_SERVICE_UUID);

        this.bleRxChar = await this.bleService.getCharacteristic(NUS_RX_CHAR_UUID);

        try {
            this.bleTxChar = await this.bleService.getCharacteristic(NUS_TX_CHAR_UUID);
            await this.bleTxChar.startNotifications();
            this.bleTxChar.addEventListener("characteristicvaluechanged", (ev) => {
                const v = ev.target.value;
                const text = new TextDecoder().decode(v);
                console.log("BLE RX line:", text.trim());
            });
        } catch (e) {
            console.warn("No TX characteristic or notifications not available:", e);
        }

        console.log("Connected to ESP32 bridge over BLE (NUS)");
    }

    /* =========================================================
       Wi‑Fi WebSocket CONNECT
       ========================================================= */
    async connectWifi(ip) {
        return new Promise((resolve, reject) => {
            const url = `ws://${ip}/ws`;
            console.log("Connecting WebSocket:", url);

            this.socket = new WebSocket(url);
            this.socket.binaryType = "arraybuffer";

            this.socket.onopen = () => {
                console.log("Connected to ESP32 bridge over Wi‑Fi WebSocket");
                resolve();
            };

            this.socket.onerror = (err) => {
                console.error("WebSocket error:", err);
                reject(err);
            };

            this.socket.onclose = () => {
                console.warn("WebSocket closed");
                this.socket = null;
            };

            this.socket.onmessage = (event) => {
                if (typeof event.data === "string") {
                    console.log("WS JSON:", event.data);
                } else {
                    console.log("WS binary:", new Uint8Array(event.data));
                }
            };
        });
    }

    /* =========================================================
       NORMALIZED [-1..+1] → RAW INT16
       ========================================================= */
    normToRaw(joint, norm) {
        const n     = Math.max(-1, Math.min(1, norm ?? 0));
        const delta = n >= 0
            ? joint.dPos * n
            : Math.abs(joint.dNeg) * n;
        return Math.round(joint.home + delta);
    }

    /* =========================================================
       BUILD A 30-BYTE FRAME FOR A SPECIFIC BUS
       ========================================================= */
    buildBusFrame(lookup, angleMap) {
        const angles = {};

        for (const sid in lookup) {
            const jointName = lookup[sid];
            const norm      = angleMap[jointName] ?? 0;
            angles[jointName] = norm;
        }

        return exportFrameForBridge(this._currentBusId, angles);
    }

    /* =========================================================
       LOW-LEVEL WRITE (USB or BLE or Wi‑Fi)
       ========================================================= */
    async writePacket(packet) {
        if (this.socket && this.socket.readyState === WebSocket.OPEN) {
            try {
                this.socket.send(packet);
                return;
            } catch (e) {
                console.warn("WS write failed:", e);
            }
        }

        if (this.bleRxChar && this.bleDevice?.gatt?.connected) {
            try {
                await this.bleRxChar.writeValueWithoutResponse(packet);
                return;
            } catch (e) {
                console.warn("BLE write failed:", e);
            }
        }

        if (this.writer) {
            try {
                await this.writer.write(packet);
                return;
            } catch (e) {
                console.warn("USB write failed:", e);
            }
        }

        console.warn("writePacket: no active transport (WS, BLE, or USB)");
    }

    /* =========================================================
       BUS-SPECIFIC SENDERS
       ========================================================= */
    async sendLegFrame(map) {
        this._currentBusId = Buses.LEG;
        const packet = this.buildBusFrame(this.legLookup, map);
        await this.writePacket(packet);
    }

    async sendShoulderFrame(map) {
        this._currentBusId = Buses.SHOULDER;
        const packet = this.buildBusFrame(this.shoulderLookup, map);
        await this.writePacket(packet);
    }

    async sendHeadFrame(map) {
        this._currentBusId = Buses.HEAD;   // FIXED
        const packet = this.buildBusFrame(this.headLookup, map);
        await this.writePacket(packet);
    }

    /* =========================================================
       FULL-FRAME SENDER — latest-frame pump
       ========================================================= */
    async sendFullFrame(frame) {
        this._pendingFrame = frame;
        if (this._sending) return;
        this._sending = true;

        while (this._pendingFrame) {
            const f = this._pendingFrame;
            this._pendingFrame = null;

            const { legMap, shoulderMap, headMap } = this._splitFrame(f);

            await this.sendShoulderFrame(shoulderMap);
            await this.sendHeadFrame(headMap);
            await this.sendLegFrame(legMap);
        }

        this._sending = false;
    }

    _splitFrame(frame) {
        const legMap = {}, shoulderMap = {}, headMap = {};
        for (const jointName in frame) {
            const j = ServoRig[jointName];
            if (!j) continue;

            if (j.bus === Buses.LEG)             legMap[jointName]      = frame[jointName];
            else if (j.bus === Buses.SHOULDER)   shoulderMap[jointName] = frame[jointName];
            else if (j.bus === Buses.HEAD)       headMap[jointName]     = frame[jointName];   // FIXED
        }
        return { legMap, shoulderMap, headMap };
    }
}
