// A stand-in face for testing without a camera or an API key. It rotates a
// generic 3D face model and produces points in the same layout as the SDK.
// Never shown as if it were a real reading.
import model from './face-model.json' with { type: 'json' };

const LIDS = [[159, 145], [158, 153], [160, 144], [157, 154], [161, 163], [386, 374], [385, 380], [387, 373], [384, 381], [388, 390]];
export const POSES = {
  captions: { pitch: 0, yaw: 0, open: 1 },
  notes: { pitch: 26, yaw: 6, open: 0.55 },
  side: { pitch: 0, yaw: 32, open: 1 },
  closed: { pitch: 1, yaw: 0, open: 0.12 },
  eyesDown: { pitch: 5, yaw: 0, open: 0.5 },
  gone: null,
};

export function facePoints(pose, { width = 1280, height = 720, noise = 0, rand = Math.random } = {}) {
  if (!pose) return null;
  const n = () => (rand() + rand() + rand() - 1.5) * noise;
  const v = model.map((p) => [...p]);
  for (const [top, bottom] of LIDS) for (let i = 0; i < 3; i++) v[top][i] = v[bottom][i] + (v[top][i] - v[bottom][i]) * pose.open;
  for (const [a, b] of [[33, 133], [263, 362]]) {
    const c = v[a].map((x, i) => (x + v[b][i]) / 2);
    c[1] -= 0.15 * (1 - pose.open) * 2; c[2] += 0.4;
    v.push(c, c, c, c, c);
  }
  const px = (pose.pitch * Math.PI) / 180, py = (pose.yaw * Math.PI) / 180;
  const f = 1.1 * width, dist = 55;
  return v.map(([x, y, z]) => {
    const y1 = y * Math.cos(px) - z * Math.sin(px), z1 = y * Math.sin(px) + z * Math.cos(px);
    const x2 = x * Math.cos(py) + z1 * Math.sin(py), z2 = -x * Math.sin(py) + z1 * Math.cos(py);
    const s = f / (dist - z2);
    return { x: width / 2 + x2 * s + n(), y: height / 2 - y1 * s + n() };
  });
}
