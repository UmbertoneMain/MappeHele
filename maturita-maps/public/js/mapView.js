import { COLORS } from './mapModel.js';

const ROW = 40, GAP = 64, PAD = 30, NS = 'http://www.w3.org/2000/svg';
const ctx = document.createElement('canvas').getContext('2d');
const FONT = '"Trebuchet MS","Segoe UI",sans-serif';
const measure = (t, size, bold) => { ctx.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`; return Math.ceil(ctx.measureText(t).width) + 28; };
const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent?.appendChild(e); return e; };

export function render(container, map, selectedId, { onSelect, onRename }) {
  const items = [];
  let leaf = 0; const widths = [];
  (function walk(node, depth, color) {
    const size = depth === 0 ? 18 : depth === 1 ? 16 : 14, bold = depth <= 1;
    const w = measure(node.text, size, bold);
    widths[depth] = Math.max(widths[depth] || 0, w);
    const item = { node, depth, color, size, bold, w, kids: [] };
    item.kids = node.children.map((c, i) => walk(c, depth + 1, depth === 0 ? COLORS[i % COLORS.length].hex : color));
    item.y = item.kids.length ? (item.kids[0].y + item.kids[item.kids.length - 1].y) / 2 : PAD + (leaf++) * ROW + ROW / 2;
    items.push(item);
    return item;
  })(map.root, 0, '#1d2433');
  const xs = []; widths.reduce((acc, w, d) => (xs[d] = acc, acc + w + GAP), PAD);
  const W = xs[xs.length - 1] + widths[widths.length - 1] + PAD, H = Math.max(leaf, 1) * ROW + PAD * 2;

  container.innerHTML = '';
  const svg = el('svg', { xmlns: NS, width: W, height: H, viewBox: `0 0 ${W} ${H}`, 'font-family': FONT }, container);
  const links = el('g', {}, svg), nodes = el('g', {}, svg);
  items.forEach(it => it.kids.forEach(k => {
    const x1 = xs[it.depth] + it.w, x2 = xs[k.depth], mx = (x1 + x2) / 2;
    el('path', { d: `M${x1} ${it.y} C${mx} ${it.y} ${mx} ${k.y} ${x2} ${k.y}`, fill: 'none', stroke: k.color, 'stroke-width': it.depth === 0 ? 3 : 2 }, links);
  }));
  items.forEach(it => {
    const sel = it.node.id === selectedId, solid = it.depth <= 1;
    const g = el('g', { class: 'node', transform: `translate(${xs[it.depth]},${it.y - 16})` }, nodes);
    el('rect', { width: it.w, height: 32, rx: it.depth === 0 ? 16 : 8, fill: it.color, 'fill-opacity': solid ? 1 : 0.14, stroke: sel ? '#000' : it.color, 'stroke-width': sel ? 3 : 1.5, 'data-sel': sel ? '1' : '0' }, g);
    const t = el('text', { x: it.w / 2, y: 21, 'text-anchor': 'middle', 'font-size': it.size, 'font-weight': it.bold ? 'bold' : 'normal', fill: solid ? '#fff' : '#1d2433' }, g);
    t.textContent = it.node.text;
    g.addEventListener('click', e => { e.stopPropagation(); onSelect(it.node.id); });
    g.addEventListener('dblclick', e => { e.stopPropagation(); onRename(it.node.id); });
  });
  svg.addEventListener('click', () => onSelect(null));
  return svg;
}
