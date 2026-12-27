// Slides for the practice talk, drawn here so nothing has to be licensed.
const wave = (y, len, amp, color, width = 7) => {
  let d = `M40 ${y}`;
  for (let x = 0; x < 560; x += len / 2) d += ` q ${len / 4} ${(x / (len / 2)) % 2 ? amp * 2 : -amp * 2} ${len / 2} 0`;
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}"/>`;
};
const dots = (n, seed, w, h, r, c) => {
  let s = seed, out = '';
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) out += `<circle cx="${(rand() * w).toFixed(0)}" cy="${(rand() * h).toFixed(0)}" r="${r}" fill="${c}"/>`;
  return out;
};
const art = {
  title: () => `<rect width="213" height="300" fill="#3F8FE0"/><rect x="213" width="214" height="300" fill="#E8622C"/><rect x="427" width="213" height="300" fill="#B98A5A"/>
    <circle cx="106" cy="90" r="38" fill="#FFF6D0"/><circle cx="320" cy="232" r="46" fill="#FFD25A"/><circle cx="533" cy="222" r="62" fill="#7FA6CC"/><circle cx="533" cy="222" r="24" fill="#F2F7FC"/>
    <rect y="258" width="640" height="42" fill="#12151A"/>
    <g fill="#fff" font-size="20" font-weight="700" text-anchor="middle"><text x="106" y="286">Noon</text><text x="320" y="286">Sunset</text><text x="533" y="286">Mars, sunset</text></g>`,
  waves: () => `<rect width="640" height="300" fill="#10151F"/>${wave(95, 56, 22, '#5AA9FF')}${wave(215, 87, 22, '#FF6A55')}
    <g fill="#fff" font-size="24" font-weight="700"><text x="40" y="48">Blue: about 450 nm</text><text x="40" y="172">Red: about 700 nm</text></g>`,
  scatter: () => `<rect width="640" height="300" fill="#10151F"/>${dots(60, 11, 640, 200, 3, '#8794A8')}
    <g font-size="22" font-weight="700" fill="#fff"><rect x="40" y="222" width="468" height="26" fill="#5AA9FF"/><rect x="40" y="258" width="80" height="26" fill="#FF6A55"/><text x="520" y="243">Blue ×6</text><text x="132" y="279">Red ×1</text></g>`,
  sunset: () => `<rect width="640" height="300" fill="#10151F"/><path d="M-60 330 A420 420 0 0 1 700 330" fill="#24507F"/><path d="M20 340 A360 360 0 0 1 620 340" fill="#3E7A4A"/>
    <circle cx="320" cy="36" r="22" fill="#FFF1B8"/><path d="M320 62 V192" stroke="#FFF1B8" stroke-width="5"/><circle cx="34" cy="150" r="22" fill="#FF7A3C"/><path d="M58 154 L318 196" stroke="#FF7A3C" stroke-width="5"/>
    <circle cx="320" cy="197" r="7" fill="#fff"/><g fill="#fff" font-size="20" font-weight="700"><text x="334" y="120">Noon: short path</text><text x="70" y="128">Sunset: long path</text></g>`,
  mars: () => `<defs><radialGradient id="mg" cx="50%" cy="66%" r="55%"><stop offset="0" stop-color="#D9ECFA"/><stop offset=".28" stop-color="#86AFD3"/><stop offset="1" stop-color="#8A6A4E"/></radialGradient></defs>
    <rect width="640" height="300" fill="url(#mg)"/><circle cx="320" cy="196" r="13" fill="#fff"/><path d="M0 232 L90 214 L190 236 L300 220 L430 238 L540 216 L640 230 V300 H0Z" fill="#4A2A1B"/>`,
};
export const slideMarkup = (s) => `<h2>${s.title}</h2><svg viewBox="0 0 640 300" role="img" aria-label="${s.title}">${art[s.kind]()}</svg><p>${s.note}</p>`;
