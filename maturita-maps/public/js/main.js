import { generate } from './api.js';
import * as M from './mapModel.js';
import { render } from './mapView.js';
import { exportImage, exportMarkdown } from './exporter.js';

const $ = s => document.querySelector(s);
const state = { files: [], maps: [], cur: 0, sel: null, svg: null };
const map = () => state.maps[state.cur];

const dropEl = $('#drop'), fileInput = $('#files');
function addFiles(list) { state.files.push(...list); drawFiles(); }
function drawFiles() {
  $('#fileList').innerHTML = '';
  state.files.forEach((f, i) => {
    const li = document.createElement('li');
    li.innerHTML = '<span></span><button title="Rimuovi" aria-label="Rimuovi">×</button>';
    li.firstChild.textContent = f.name;
    li.lastChild.onclick = () => { state.files.splice(i, 1); drawFiles(); };
    $('#fileList').appendChild(li);
  });
}
fileInput.onchange = () => { addFiles([...fileInput.files]); fileInput.value = ''; };
['dragover', 'dragenter'].forEach(e => dropEl.addEventListener(e, ev => { ev.preventDefault(); dropEl.classList.add('over'); }));
['dragleave', 'drop'].forEach(e => dropEl.addEventListener(e, ev => { ev.preventDefault(); dropEl.classList.remove('over'); }));
dropEl.addEventListener('drop', ev => addFiles([...ev.dataTransfer.files]));

const status = (msg, err) => { $('#status').textContent = msg; $('#status').className = err ? 'err' : ''; };

$('#generate').onclick = async () => {
  const text = $('#text').value;
  if (!state.files.length && !text.trim()) return status('Aggiungi file o testo.', true);
  $('#generate').disabled = true;
  const t0 = Date.now();
  status('Elaborazione in corso… 0 s');
  const timer = setInterval(() => status(`Elaborazione in corso… ${Math.round((Date.now() - t0) / 1000)} s`), 1000);
  try {
    const maps = await generate({ files: state.files, text, subject: $('#subject').value, mode: $('#mode').value });
    clearInterval(timer);
    state.maps = maps.map(M.fromAI); state.cur = 0; state.sel = null;
    status((maps.length === 1 ? 'Generata 1 mappa' : `Generate ${maps.length} mappe`) + ` in ${Math.round((Date.now() - t0) / 1000)} s.`);
    draw();
  } catch (e) { clearInterval(timer); status(e.message, true); }
  $('#generate').disabled = false;
};

function draw() {
  const tabs = $('#tabs'); tabs.innerHTML = '';
  state.maps.forEach((m, i) => {
    const b = document.createElement('button'); b.textContent = m.title; b.className = i === state.cur ? 'on' : '';
    b.onclick = () => { state.cur = i; state.sel = null; draw(); }; tabs.appendChild(b);
  });
  if (!map()) return;
  state.svg = render($('#canvas'), map(), state.sel, { onSelect: id => { state.sel = id; draw(); }, onRename: renameNode });
}

function renameNode(id = state.sel) {
  if (!id) return;
  const t = prompt('Testo del nodo:', M.find(map().root, id).node.text);
  if (t !== null) { M.rename(map(), id, t); draw(); }
}

const actions = {
  rename: () => renameNode(),
  child: () => { if (state.sel) { state.sel = M.addChild(map(), state.sel); draw(); renameNode(); } },
  sibling: () => { if (state.sel) { state.sel = M.addSibling(map(), state.sel); draw(); renameNode(); } },
  delete: () => { if (state.sel && state.sel !== map().root.id && confirm('Eliminare nodo e sotto-rami?')) { M.remove(map(), state.sel); state.sel = null; draw(); } },
  png: () => map() && exportImage(state.svg, map(), 'png'),
  jpg: () => map() && exportImage(state.svg, map(), 'jpg'),
  md: () => map() && exportMarkdown(map())
};
document.querySelectorAll('#toolbar [data-act]').forEach(b => b.onclick = () => actions[b.dataset.act]());

document.addEventListener('keydown', e => {
  if (!map() || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
  const k = { F2: 'rename', Tab: 'child', Enter: 'sibling', Delete: 'delete' }[e.key];
  if (k && state.sel) { e.preventDefault(); actions[k](); }
});
