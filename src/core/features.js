// Turns the 478 face points from SmartSpectra into four numbers that describe
// where a face is pointing. All four are ratios, so they do not depend on how
// far away you sit or on the camera's resolution.
//
// Point numbering follows the MediaPipe face mesh, which SmartSpectra uses.
const P = {
  nose: 1, chin: 152, cheekA: 234, cheekB: 454,
  eyeA: { outer: 33, inner: 133, top: [160, 159, 158], bottom: [144, 145, 153], iris: 468 },
  eyeB: { outer: 263, inner: 362, top: [387, 386, 385], bottom: [373, 374, 380], iris: 473 },
};

export const FEATURES = ['pitch', 'yaw', 'open', 'gaze'];

export function featuresFrom(points) {
  if (!points || points.length < 468) return null;
  const a = points[P.eyeA.outer], b = points[P.eyeB.outer];
  const roll = Math.atan2(b.y - a.y, b.x - a.x);
  const cos = Math.cos(-roll), sin = Math.sin(-roll);
  // Undo head tilt, so tilting your head is not mistaken for looking away.
  const at = (i) => {
    const p = points[i];
    return { x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos };
  };
  const nose = at(P.nose), chin = at(P.chin), ca = at(P.cheekA), cb = at(P.cheekB);
  const eyeLine = (at(P.eyeA.outer).y + at(P.eyeB.outer).y) / 2;
  const faceWidth = cb.x - ca.x, faceDrop = chin.y - eyeLine;
  if (Math.abs(faceWidth) < 1 || Math.abs(faceDrop) < 1) return null;

  const eye = (e) => {
    const o = at(e.outer), i = at(e.inner);
    const width = Math.hypot(i.x - o.x, i.y - o.y) || 1;
    let gap = 0;
    for (let k = 0; k < 3; k++) gap += at(e.bottom[k]).y - at(e.top[k]).y;
    const iris = points.length > e.iris ? (at(e.iris).y - (o.y + i.y) / 2) / width : 0;
    return { open: Math.max(0, gap / 3 / width), iris };
  };
  const ea = eye(P.eyeA), eb = eye(P.eyeB);
  const f = {
    pitch: (nose.y - eyeLine) / faceDrop,
    yaw: (2 * nose.x - ca.x - cb.x) / faceWidth,
    open: (ea.open + eb.open) / 2,
    gaze: (ea.iris + eb.iris) / 2,
  };
  return FEATURES.every((k) => Number.isFinite(f[k])) ? f : null;
}
