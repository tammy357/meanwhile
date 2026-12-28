// Where face readings come from: the SmartSpectra SDK, or a simulated face.
// Both report the same shape: { points, talking, smile }.
import { SmartSpectraSDK, faceMetrics } from '@smartspectra/node-sdk/renderer';
import { decodeMetrics, presage } from '@smartspectra/node-sdk/messages';
import { facePoints, POSES } from '../core/simface.js';

const Expression = presage.smartspectra.ExpressionType;

export const CODE_HINTS = {
  1: 'No face in view', 2: 'More than one face in view', 3: 'Move to the middle of the picture', 4: 'Move a little closer or further away',
  5: 'Too dark. Put a light in front of you', 6: 'Too bright. Turn down the light on your face', 7: 'Move back so your chest shows',
  10: 'The camera is adjusting', 11: 'The camera is too slow. More light usually helps', 12: 'Too much movement', 13: 'Move back a little',
  14: 'Move a little closer', 15: 'Your face is too high in the picture', 16: 'Your face is low in the picture', 17: 'Face the screen',
};
const ERRORS = {
  2: 'SmartSpectra did not accept the API key.', 4: 'Your SmartSpectra credits have run out.',
  5: 'SmartSpectra could not be reached. Check your internet connection.', 6: 'SmartSpectra is having trouble right now.',
  7: 'The camera could not be opened. Another app may be using it.', 13: 'This API key is not allowed to read face points.',
  14: 'The camera ran too slowly, so SmartSpectra stopped. More light usually helps.',
};
export const errorText = (code, message) => ERRORS[code] || `The camera stopped working${message ? ` (${message})` : ''}.`;

export class CameraSense {
  constructor({ apiKey, onFrame, onCode, onError }) {
    this.simulated = false;
    const sdk = this.sdk = new SmartSpectraSDK({
      apiKey,
      // Face signals only. Pulse, HRV and breathing are deliberately not requested.
      requestedMetrics: [...faceMetrics],
      enableTelemetry: false,
      enableAccumulatedOutput: false,
    });
    const now = { talking: false, smile: 0 };
    sdk.on('metrics', (buf) => {
      const face = decodeMetrics(buf).face;
      if (!face) return;
      const talk = face.talking?.at(-1), look = face.expression?.at(-1), marks = face.landmarks?.at(-1);
      if (talk) now.talking = !!talk.detected;
      if (look) now.smile = look.scores?.find((s) => s.type === Expression.HAPPY)?.confidence ?? 0;
      if (marks?.value?.length || talk || look) onFrame({ points: marks?.value?.length ? marks.value : null, ...now });
    });
    sdk.on('validationStatus', (code) => onCode(code));
    sdk.on('error', (code, message, retryable) => onError(errorText(code, message), { code, retryable }));
  }
  start() { return this.sdk.start(); }
  async stop() {
    try { await this.sdk.stop(); } catch { /* already stopped */ }
    this.sdk.destroy();
  }
}

export class SimulatedSense {
  constructor({ onFrame, onCode }) {
    this.simulated = true; this.pose = 'captions'; this.talking = false; this.smile = 0;
    this.onFrame = onFrame; this.onCode = onCode; this.shown = { ...POSES.captions };
  }
  async start() {
    this.onCode(0);
    this.timer = setInterval(() => {
      const target = POSES[this.pose];
      if (!target) return; // face gone: no points at all, like a real empty chair
      for (const k of ['pitch', 'yaw', 'open']) this.shown[k] += (target[k] - this.shown[k]) * 0.4;
      const blink = Math.random() < 0.012 ? { ...this.shown, open: 0.1 } : this.shown;
      this.onFrame({ points: facePoints(blink, { noise: 1.2 }), talking: this.talking, smile: this.smile });
    }, 50);
  }
  set(pose) { this.pose = pose; this.onCode(pose === 'gone' ? 1 : 0); }
  async stop() { clearInterval(this.timer); }
}
