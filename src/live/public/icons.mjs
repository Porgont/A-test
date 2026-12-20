// Small, consistent line icons. All paths are local and use the current theme.
const shapes={
  paste:'<rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="2" width="6" height="5" rx="1" fill="var(--input,white)"/><path d="M9 12h6M9 16h4"/>',
  logbook:'<path d="M3 11a9 9 0 1 1 2.4 7M3 5v6h6M12 7v5l3 2"/>',
  keymap:'<rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8"/>',
  xform:'<path d="M7 5h10M7 19h10M5 7v10M19 7v10M9 15l6-6"/><path d="M3 3h4v4H3zM17 3h4v4h-4zM17 17h4v4h-4zM3 17h4v4H3z"/>',
  rulers:'<path d="M3 3h18v6H9v12H3zM7 3v3M11 3v2M15 3v3M3 11h3M3 15h2M3 18h3"/>',
  guides:'<path d="M7 2v20M17 2v20M2 8h20M2 16h20" stroke-dasharray="3 2"/>',
  film:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4m-4 6h4M17 9h4m-4 6h4M10.5 9.5l3.5 2.5-3.5 2.5Z"/>',
  gif:'<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M9 9H7a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2h2v-3H8m4-3v6m3 0V9h4m-4 3h3"/>',
  frame:'<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 10V7h3M17 10V7h-3M7 14v3h3m7-3v3h-3"/>',
  podium:'<path d="M3 20h18M3 20v-9h6v9M9 20V5h6v15m0-7h6v7"/>',
  disc:'<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="3"/><path d="M5.8 11A6.6 6.6 0 0 1 11 5.8m7.2 7.2a6.6 6.6 0 0 1-5.2 5.2"/>',
  tomato:'<path d="M12 7C4 3-1 14 7 20a10 10 0 0 0 10 0c8-6 3-17-5-13Zm0 0q-3-2-3-5m3 5q2-4 6-4M12 11v3l2 1"/>',
  star:'<path d="M12 2.6l3 6.1 6.8 1-4.9 4.7 1.2 6.7-6.1-3.2-6.1 3.2 1.2-6.7-4.9-4.7 6.8-1z"/>',
  group:'<rect x="7" y="7" width="10" height="10" rx="1"/><path d="M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5"/>',
  unlock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.9-1m-4 9v2"/>',
  eyeOff:'<path d="m3 3 18 18M10 5.3Q17 4 22 12q-1 2-3.5 4.3M6.1 6.5A21 21 0 0 0 2 12q6 9 14.7 5.9M10 10a3 3 0 0 0 4 4"/>',
  alignLeft:'<path d="M4 3v18"/><rect x="7" y="5" width="14" height="5" rx="1"/><rect x="7" y="14" width="9" height="5" rx="1"/>',
  alignCenter:'<path d="M12 2v3m0 5v4m0 5v3"/><rect x="3" y="5" width="18" height="5" rx="1"/><rect x="7" y="14" width="10" height="5" rx="1"/>',
  alignRight:'<path d="M20 3v18"/><rect x="3" y="5" width="14" height="5" rx="1"/><rect x="8" y="14" width="9" height="5" rx="1"/>',
  alignTop:'<path d="M3 4h18"/><rect x="5" y="7" width="5" height="14" rx="1"/><rect x="14" y="7" width="5" height="9" rx="1"/>',
  alignMiddle:'<path d="M2 12h3m5 0h4m5 0h3"/><rect x="5" y="3" width="5" height="18" rx="1"/><rect x="14" y="7" width="5" height="10" rx="1"/>',
  alignBottom:'<path d="M3 20h18"/><rect x="5" y="3" width="5" height="14" rx="1"/><rect x="14" y="8" width="5" height="9" rx="1"/>',
  voice:'<path d="M3 10v4m4-8v12m5-16v20m5-16v12m4-8v4"/>' ,
  gift:'<rect x="2.5" y="8.5" width="19" height="4" rx="1"/><path d="M4.5 12.5v8h15v-8M12 8.5v12M12 8.5C3 9 4 2 7.5 3S12 8.5 12 8.5c9 .5 8-6.5 4.5-5.5S12 8.5 12 8.5Z"/>',
  fly:'<path d="M9 4h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-6l-5 4v-4H6M2 8h12M4 12h5m8-4h.5m-5 4h3.5"/>',
  crown:'<path d="m2 6 5 4 5-7 5 7 5-4-3 11H5ZM6 21h12"/>',
  heart:'<path d="M12 21 3.8 12.5C-1.6 6.5 6.4-1.5 12 5.7c5.6-7.2 13.6.8 8.2 6.8Z"/>' ,
  monitor:'<rect x="2.5" y="3.5" width="19" height="13.5" rx="2"/><path d="M8 21h8m-4-4v4"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  layers:'<path d="m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5"/>',
  layout:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18m-7 0v12"/>',
  chat:'<path d="M5.5 4h13A2.5 2.5 0 0 1 21 6.5v9a2.5 2.5 0 0 1-2.5 2.5H12l-5.5 3v-3h-1A2.5 2.5 0 0 1 3 15.5v-9A2.5 2.5 0 0 1 5.5 4Z"/><path d="M7.5 9h9m-9 4h5"/>',
  bubbles:'<path d="M5 3.5h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5.5 3v-3A2 2 0 0 1 3 13.5v-8a2 2 0 0 1 2-2Z"/><path d="M22 8v9a2 2 0 0 1-2 2h-.5v2.5l-5-2.5H11M7 9.5h.1m3.9 0h.1m3.9 0h.1"/>',
  note:'<path d="M9 17V5l12-2v12M9 9l12-2"/><ellipse cx="6" cy="17.5" rx="3" ry="2.5"/><ellipse cx="18" cy="15.5" rx="3" ry="2.5"/>',
  lyrics:'<path d="M4 6h9M4 11h12M4 16h7m8-8v8.5"/><circle cx="17" cy="17" r="2.2"/><path d="M19 8l3-1"/>',
  picture:'<rect x="3" y="3.5" width="18" height="17" rx="2"/><circle cx="8.5" cy="9" r="1.6"/><path d="M21 13.5 16.5 10 6 20.5"/>',
  images:'<rect x="6" y="3" width="15" height="15" rx="1.8"/><circle cx="11" cy="7.8" r="1.2"/><path d="M21 13.5 17 10 9 18M3 7v12a2 2 0 0 0 2 2h12"/>',
  v:'<path d="m6 9 6 6 6-6"/>',right:'<path d="m9 6 6 6-6 6"/>',left:'<path d="m15 6-6 6 6 6"/>',
  help:'<circle cx="12" cy="12" r="9.3"/><path d="M9.3 9a2.75 2.75 0 1 1 4.4 2.1C12.1 12.2 12 12.5 12 13.8M12 17h.01"/>',
  info:'<circle cx="12" cy="12" r="9.2"/><path d="M12 11v5m0-9h.1"/>',
  expand:'<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  shrink:'<path d="M4 9h5V4m6 0v5h5M9 20v-5H4m16 0h-5v5"/>',
  copy:'<rect x="8" y="8" width="12.5" height="13" rx="2"/><path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1"/>',
  link:'<path d="m10 14 4-4M9 7l2.8-2.8a5.65 5.65 0 0 1 8 8L17 15m-2 2-2.8 2.8a5.65 5.65 0 0 1-8-8L7 9"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19m0-14-1.5 1.5m-11 11L5 19"/>',
  moon:'<path d="M21 13A9.1 9.1 0 0 1 11 3 9 9 0 1 0 21 13Z"/>',
  pop:'<path d="M14 3h7v7m0-7L11 13m-1-9H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-5"/>',
  close:'<path d="m6 6 12 12m0-12L6 18"/>',check:'<path d="m4 12 5 5L20 6"/>',
  adjust:'<path d="M3 7h3m4 0h11M3 17h11m4 0h3"/><circle cx="8" cy="7" r="2.2"/><circle cx="16" cy="17" r="2.2"/>',
  palette:'<path d="M12 21a9 9 0 1 1 9-9c0 3-2 4-4 4h-2.2c-1.8 0-1.6 1.7-1 2.5.8 1.2-.2 2.5-1.8 2.5Z"/><path stroke-width="2.6" d="M7 12h.1M9 8h.1M14 7.5h.1M17 11h.1"/>',
  undo:'<path d="M3 5v6h6M3.6 10a8.5 8.5 0 1 1 1.7 7.4"/>',
  timer:'<circle cx="12" cy="14" r="8"/><path d="M12 10v4l3 2M9 2h6M12 2v4M18 8l2-2"/>',
  rectangle:'<rect x="2" y="5" width="20" height="14" rx="1"/><path d="m6 14 3-4m1 4 3-4m1 4 3-4" opacity=".6"/>',
  grip:'<path stroke-width="3.25" d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01"/>',
  up:'<path d="m6 14 6-6 6 6"/>',
  homeArrow:'<path d="M20 12H4m7-7-7 7 7 7"/>',
  back:'<path d="m8 5-5 5 5 5M3 10h10c5 0 7 2 7 6v2"/>',
  forward:'<path d="m16 5 5 5-5 5m5-5H11c-5 0-7 2-7 6v2"/>',
  game:'<path d="M8 6h8c2 0 3.5 1.5 4 4l1.4 6c.65 3.2-2.05 4.4-4.05 2.2L15 15.5H9l-2.35 2.7C4.65 20.4 1.95 19.2 2.6 16L4 10c.5-2.5 2-4 4-4Z"/><path d="M6 11h4m-2-2v4m7-1h.1M17 10h.1"/>',
  coffee:'<path d="M4 3h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-5 3v-3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm17 5v9a2 2 0 0 1-2 2v2l-4-2h-4M6 9h.1M10 9h.1M14 9h.1"/>',
  cup:'<path d="M3 9h14v6a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5ZM17 10h2a3 3 0 0 1 0 6h-2M6 3v2m4-2v2m4-2v2"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.6 2"/>',
  spark:'<path d="m11 2 2.6 7.4L21 12l-7.4 2.6L11 22l-2.6-7.4L1 12l7.4-2.6Z"/><path d="M19 2v4m-2-2h4"/>',
  stars:'<path fill="currentColor" stroke="none" d="M10 2c1 7 2 8 9 10-7 2-8 3-9 10-2-7-3-8-10-10C7 10 8 9 10 2Zm9 0 1.3 3.5L24 7l-3.7 1.5L19 12l-1.3-3.5L14 7l3.7-1.5Z"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  plus:'<path d="M12 4v16M4 12h16"/>',minus:'<path d="M4 12h16"/>',
  trash:'<path d="M3 6h18m-15 0 1 15h10l1-15m-9 0V3h6v3m-5 4v7m4-7v7"/>',
  scan:'<path d="M8 3H4v4m12-4h4v4M4 17v4h4m12-4v4h-4M3 12h18"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 5 5"/>',
  play:'<path fill="currentColor" d="m7 4 13 8-13 8Z"/>',pause:'<path stroke-width="3" d="M8 5v14m8-14v14"/>',
  next:'<path d="M6 5v14l10-7ZM19 5v14"/>',prev:'<path d="M18 5v14L8 12ZM5 5v14"/>',
  switch:'<path d="M4 7h15l-4-4m5 14H5l4 4"/>',
  pen:'<path d="m15 5 4 4M4 20l4.5-.7L21 6.8 17.2 3 4.7 15.5Z"/>',
  text:'<path d="M4 8V4h16v4m-8-4v16m-4 0h8"/>',
  person:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 7 0 0 1 16 0"/>',
  more:'<path stroke-width="3.5" d="M5 12h.01m7 0h.01M19 12h.01"/>',
  cloud:'<path d="M6 18a4 4 0 0 1-.6-8A6.8 6.8 0 0 1 18.6 9 4.5 4.5 0 0 1 19 18M9 16l2.5 2.5L16 13"/>',
  signal:'<path d="M3 9a14 14 0 0 1 18 0M6 12a9 9 0 0 1 12 0M9 15a5.3 5.3 0 0 1 6 0M12 18h.1"/>',
  mixer:'<path d="M4 9v6m4-9v12m4-16v20m4-15v10m4-7v4"/>',
  key:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9h.1M10.3 9h.1M13.6 9h.1M17 9h.1M7 12h.1M10.3 12h.1M13.6 12h.1M17 12h.1M9 15h6"/>',
  bell:'<path d="M4 17h16l-2-3V9a6 6 0 1 0-12 0v5zm6 3a2.5 2.5 0 0 0 4 0"/>',
  btv:'<rect x="3" y="6" width="18" height="14" rx="3"/><path d="m7 2 4 4m6-4-4 4m-4 5v3m6-3v3"/>',
  eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="1.5"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 5v2"/>'
};
export function icon(name,size=18) {
  return `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${shapes[name]||''}</svg>`;
}
export const pinStar=`<svg viewBox="0 0 84 68" aria-hidden="true" class="pin-star">
<g fill="none" stroke-linejoin="round" stroke-linecap="round" transform="rotate(-13 42 34)"><path stroke="currentColor" stroke-width="7" d="M26 26h49M26 41h49"/><path stroke="white" stroke-width="2" d="M26 26h49M26 41h49"/>
<path fill="white" stroke="currentColor" stroke-width="4" d="M28 5 36 25 56 33 36 41 28 61 20 41 2 33 20 25Z"/>
<path fill="currentColor" stroke="none" d="M28 21 31 30 41 33 31 36 28 45 25 36 15 33 25 30Z"/></g></svg>`;
export const ribbon=`<svg viewBox="0 0 100 66" aria-hidden="true" class="bow">
<g stroke="currentColor" stroke-width="3.5" stroke-linejoin="round">
<path fill="#7dd9d3" d="M43 30 14 18 7 50l27-3 6 15 10-25 10 25 6-15 27 3-7-32-27 12Z"/>
<path fill="#a3efeb" d="M48 27Q0-13 5 18L9 39Q14 49 48 34ZM52 27Q100-13 95 18L91 39Q86 49 52 34Z"/>
<path d="m34 26 11 5m21-5-11 5"/><rect x="42" y="23" width="16" height="16" rx="6" fill="white"/></g></svg>`;
export function userFace(id){
  const palettes=[['#c6e4ff','#3172c7'],['#ffd9df','#d86689'],['#c0eee2','#208f86'],['#e4d9ff','#835bbd'],['#ffe2ac','#b77743'],['#c6dafd','#496caf']];
  const n=Math.abs(id)%palettes.length,[bg,c]=palettes[n];
  const ear=['M5 16 6 5 13 10M27 16 26 5 19 10','M10 12Q3 0 11 3L15 12M22 12Q29 0 21 3L17 12','M8 10Q-1 20 8 20M24 10Q33 20 24 20','M7 12Q2 1 13 8M25 12Q30 1 19 8','M7 16 8 5 15 11M25 16 24 5 17 11','M10 12Q2 1 10 4L16 12M22 12Q28 1 21 4L17 12'][n];
  return `<svg viewBox="0 0 32 32" class="user-face" aria-hidden="true"><circle cx="16" cy="16" r="16" fill="${bg}"/><g fill="#fff" stroke="${c}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${ear}"/><ellipse cx="16" cy="18" rx="10" ry="8.7"/><path stroke-width="2.6" d="M12 17v.5m8-.5v.5"/><path d="M14 21q2 2 4 0"/></g></svg>`;
}
