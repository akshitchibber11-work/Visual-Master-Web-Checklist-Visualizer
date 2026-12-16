export const state = {
  nodes: [
    { id: 1, title: 'Add text on your own', x: 340, y: 170, color: '#2563eb', done: false },
    { id: 2, title: 'Add text on your own', x: 630, y: 260, color: '#7c3aed', done: false }
  ],
  connections: [
    { from: 1, to: 2 }
  ],
  nextId: 3,
  view: {
    scale: 1,
    panX: 0,
    panY: 0,
    handMode: false
  },
  bgColor: '#f4f3ef',
  activeBlinkNodeId: null,
  focusedNodeId: null
};

export function getContrastIsDark(hex) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.substr(0, 2), 16);
  const g = parseInt(clean.substr(2, 2), 16);
  const b = parseInt(clean.substr(4, 2), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.5;
}