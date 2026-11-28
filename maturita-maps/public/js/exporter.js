import { toMarkdown } from './mapModel.js';

const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
const slug = s => s.replace(/[^\w\u00C0-\u024F]+/g, '_').slice(0, 40) || 'mappa';

export function exportMarkdown(map) { save(new Blob([toMarkdown(map)], { type: 'text/markdown' }), `${slug(map.title)}.md`); }

export function exportImage(svg, map, type = 'png') {
  const clone = svg.cloneNode(true);
  clone.querySelectorAll('rect[data-sel="1"]').forEach(r => { r.setAttribute('stroke', r.getAttribute('fill')); r.setAttribute('stroke-width', 1.5); });
  const w = +svg.getAttribute('width'), h = +svg.getAttribute('height');
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('width', w); bg.setAttribute('height', h); bg.setAttribute('fill', '#ffffff');
  clone.insertBefore(bg, clone.firstChild);
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clone));
  const img = new Image();
  img.onload = () => {
    const s = 2, c = document.createElement('canvas'); c.width = w * s; c.height = h * s;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.scale(s, s); g.drawImage(img, 0, 0);
    c.toBlob(b => save(b, `${slug(map.title)}.${type}`), type === 'jpg' ? 'image/jpeg' : 'image/png', 0.95);
  };
  img.src = url;
}
