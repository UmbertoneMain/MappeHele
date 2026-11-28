export const COLORS = [
  { hex: '#2F6FDE', name: 'Blu', dot: '🔵' }, { hex: '#2E9E5B', name: 'Verde', dot: '🟢' },
  { hex: '#E8832A', name: 'Arancione', dot: '🟠' }, { hex: '#8A52C8', name: 'Viola', dot: '🟣' },
  { hex: '#D64545', name: 'Rosso', dot: '🔴' }, { hex: '#C9A227', name: 'Giallo', dot: '🟡' },
  { hex: '#8D6E4F', name: 'Marrone', dot: '🟤' }, { hex: '#6B7280', name: 'Grigio', dot: '⚪' }
];
let n = 0;
const id = () => 'n' + (++n);

const toNode = o => ({ id: id(), text: [o.emoji, o.text].filter(Boolean).join(' ').trim(), children: (o.children || []).map(toNode) });

export function fromAI(m) {
  return { title: m.title || 'Mappa', root: { id: id(), text: '🎯 ' + (m.title || 'Mappa'), children: (m.branches || []).map(toNode) } };
}

export function find(node, targetId, parent = null) {
  if (node.id === targetId) return { node, parent };
  for (const c of node.children) { const r = find(c, targetId, node); if (r) return r; }
  return null;
}
export const rename = (map, nid, text) => { const r = find(map.root, nid); if (r && text.trim()) r.node.text = text.trim(); };
export function addChild(map, nid) { const r = find(map.root, nid); if (!r) return null; const c = { id: id(), text: 'Nuovo', children: [] }; r.node.children.push(c); return c.id; }
export function addSibling(map, nid) {
  const r = find(map.root, nid); if (!r) return null;
  if (!r.parent) return addChild(map, nid);
  const c = { id: id(), text: 'Nuovo', children: [] };
  r.parent.children.splice(r.parent.children.indexOf(r.node) + 1, 0, c);
  return c.id;
}
export function remove(map, nid) { const r = find(map.root, nid); if (r && r.parent) r.parent.children.splice(r.parent.children.indexOf(r.node), 1); }

export function toMarkdown(map) {
  const out = [`# ${map.root.text}`];
  map.root.children.forEach((b, i) => {
    const c = COLORS[i % COLORS.length];
    out.push('', `## ${c.dot} [Ramo ${c.name}] ${b.text}`);
    b.children.forEach(s => {
      out.push(`### ${s.text}`);
      const walk = (nodes, d) => nodes.forEach(x => { out.push(`${'  '.repeat(d)}- ${x.text}`); walk(x.children, d + 1); });
      walk(s.children, 0);
    });
  });
  return out.join('\n') + '\n';
}
