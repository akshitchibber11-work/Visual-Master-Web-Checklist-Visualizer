export const STUDIO_PALETTES = [
  { key: 'monochromatic', label: 'Monochromatic', desc: 'White, gray & black', bg: '#f4f4f5', swatches: ['#ffffff', '#71717a', '#0b0b0e'], nodeColors: ['#18181b', '#3f3f46', '#52525b', '#27272a'] },
  { key: 'jarvis', label: 'Jarvis HUD', desc: 'Dark blue & neon cyan', bg: '#060d1f', swatches: ['#060d1f', '#00e5ff', '#38bdf8'], nodeColors: ['#00e5ff', '#38bdf8', '#0284c7', '#60a5fa'] },
  { key: 'sakura', label: 'Sakura Bloom', desc: 'Blossom & rose pink', bg: '#ffd6e7', swatches: ['#ffd6e7', '#ff6b9d', '#4a0e2e'], nodeColors: ['#ff6b9d', '#e11d48', '#f472b6', '#db2777'] },
  { key: 'sky', label: 'Sky Studio', desc: 'Vibrant sky blue', bg: '#61a6f1', swatches: ['#61a6f1', '#f2cd5a', '#0b0b0e'], nodeColors: ['#2563eb', '#0284c7', '#7c3aed', '#0b0b0e'] },
  { key: 'sunny', label: 'Sunny Pop', desc: 'Warm golden yellow', bg: '#f2cd5a', swatches: ['#f2cd5a', '#ee6e78', '#0b0b0e'], nodeColors: ['#0b0b0e', '#d97706', '#ee6e78', '#737fcc'] },
  { key: 'lavender', label: 'Lavender Mist', desc: 'Periwinkle & indigo', bg: '#737fcc', swatches: ['#737fcc', '#f09bff', '#ffffff'], nodeColors: ['#4f46e5', '#7c3aed', '#ec4899', '#0b0b0e'] },
  { key: 'cranberry', label: 'Cranberry Punch', desc: 'Bold coral & crimson', bg: '#ee6e78', swatches: ['#ee6e78', '#f2cd5a', '#0b0b0e'], nodeColors: ['#9f1239', '#0b0b0e', '#d97706', '#4f46e5'] },
  { key: 'tangerine', label: 'Tangerine Rush', desc: 'Energetic citrus glow', bg: '#fdb256', swatches: ['#fdb256', '#0b0b0e', '#ffffff'], nodeColors: ['#c2410c', '#0b0b0e', '#b45309', '#be123c'] },
  { key: 'amethyst', label: 'Amethyst Neon', desc: 'Electric orchid & ink', bg: '#f09bff', swatches: ['#f09bff', '#61a6f1', '#0b0b0e'], nodeColors: ['#86198f', '#6d28d9', '#0b0b0e', '#be185d'] },
  { key: 'obsidian', label: 'Obsidian Gold', desc: 'Pitch black & gold', bg: '#0b0b0e', swatches: ['#0b0b0e', '#f2cd5a', '#f09bff'], nodeColors: ['#f2cd5a', '#f09bff', '#61a6f1', '#ee6e78'] },
  { key: 'matcha', label: 'Matcha Zen', desc: 'Calm sage & forest', bg: '#d9ead3', swatches: ['#d9ead3', '#16a34a', '#14532d'], nodeColors: ['#15803d', '#0f766e', '#166534', '#3f6212'] },
  { key: 'cyberpunk', label: 'Cyber Void', desc: 'Deep purple & magenta', bg: '#160d2b', swatches: ['#160d2b', '#f43f5e', '#facc15'], nodeColors: ['#f43f5e', '#eab308', '#a855f7', '#06b6d4'] }
];

export const state = {
  groups: [],
  groupLinks: [],
  showGroupVisuals: true,
  nextGroupId: 1,
  selectedGroupId: null,
  nodes: [
    { id: 1, groupId: null, title: 'Add text on your own', x: -230, y: -42, color: '#2563eb', done: false },
    { id: 2, groupId: null, title: 'Add text on your own', x: 40, y: -42, color: '#7c3aed', done: false }
  ],
  connections: [{ from: 1, to: 2 }],
  nextId: 3,
  view: { scale: 1, panX: 0, panY: 0, handMode: false },
  savedViewBeforeZoom: null,
  bgColor: '#61a6f1',
  themeName: 'Sky Studio',
  activeTopology: 'grid',
  activeBlinkNodeId: null,
  focusedNodeId: null,
  focusMinutesLogged: 0,
  undoStack: [],
  redoStack: []
};

export function getContrastIsDark(hex) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.substr(0, 2), 16);
  const g = parseInt(clean.substr(2, 2), 16);
  const b = parseInt(clean.substr(4, 2), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.5;
}