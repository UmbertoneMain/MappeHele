import mammoth from 'mammoth';
import { SYSTEM, VERIFY } from './prompt.js';

const IMG = ['image/jpeg', 'image/png', 'image/webp'];

const GROUP = `Raggruppi i rami principali di una mappa concettuale in macro-temi.
Ricevi un elenco numerato di rami. Rispondi SOLO in questo formato, senza altro testo:
TITOLO | titolo breve della mappa
emoji Nome macro-tema | numeri dei rami separati da virgole
Regole: crea da 6 a 12 macro-temi; unisci i rami che trattano lo stesso argomento anche se hanno nomi diversi; ogni numero compare UNA sola volta; nomi dei macro-temi brevi (2-4 parole), in ordine logico o cronologico.`;

export async function filesToBlocks(files = [], text = '') {
  const blocks = [];
  for (const f of files) {
    const name = f.originalname || 'file';
    const b64 = f.buffer.toString('base64');
    if (IMG.includes(f.mimetype) || f.mimetype === 'application/pdf') blocks.push({ inlineData: { mimeType: f.mimetype, data: b64 } });
    else if (/\.docx$/i.test(name)) {
      const { value } = await mammoth.extractRawText({ buffer: f.buffer });
      blocks.push({ text: `[${name}]\n${value}` });
    } else if (f.mimetype.startsWith('text/') || /\.(txt|md)$/i.test(name)) blocks.push({ text: `[${name}]\n${f.buffer.toString('utf8')}` });
    else throw new Error(`Formato non supportato: ${name}`);
  }
  if (text.trim()) blocks.push({ text: `[Testo incollato]\n${text}` });
  return blocks;
}

// Legge l'elenco rientrato e lo trasforma in mappe
function parseOutline(raw) {
  const maps = [];
  let map = null, stack = [];
  for (const line of raw.replace(/\*\*/g, '').replace(/```\w*/g, '').split('\n')) {
    const l = line.replace(/\t/g, '  ').replace(/\s+$/, '');
    if (!l.trim()) continue;
    let m;
    if ((m = l.match(/^#\s+(.+)/))) {
      map = { title: m[1].trim(), branches: [] };
      maps.push(map); stack = [];
    } else if (map && (m = l.match(/^##\s+(.+)/))) {
      const b = { text: m[1].trim(), children: [] };
      map.branches.push(b);
      stack = [{ children: b.children, depth: -1 }];
    } else if (map && stack.length && (m = l.match(/^(\s*)[-*•]\s+(.+)/))) {
      const d = Math.floor(m[1].length / 2);
      const node = { text: m[2].trim(), children: [] };
      while (stack.length > 1 && stack[stack.length - 1].depth >= d) stack.pop();
      stack[stack.length - 1].children.push(node);
      stack.push({ children: node.children, depth: d });
    }
  }
  return maps.filter(x => x.branches.length);
}

function toOutline(maps) {
  const out = [];
  const walk = (nodes, d) => nodes.forEach(n => { out.push(`${'  '.repeat(d)}- ${n.text}`); walk(n.children, d + 1); });
  maps.forEach(m => { out.push(`# ${m.title}`); m.branches.forEach(b => { out.push(`## ${b.text}`); walk(b.children, 0); }); });
  return out.join('\n');
}

const norm = t => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
function mergeInto(list, extra) {
  for (const n of extra) {
    const ex = list.find(x => norm(x.text) === norm(n.text));
    if (ex) mergeInto(ex.children, n.children); else list.push(n);
  }
}

function splitText(text, size) {
  const units = [];
  for (const line of text.split(/\n+/)) {
    if (line.length <= size) units.push(line);
    else units.push(...line.split(/(?<=[.!?])\s+/));
  }
  const chunks = [];
  let cur = '';
  for (const u of units) {
    if (cur && cur.length + u.length + 1 > size) { chunks.push(cur); cur = ''; }
    cur += (cur ? '\n' : '') + u;
  }
  if (cur) chunks.push(cur);
  return chunks;
}

async function pool(tasks, n) {
  const res = new Array(tasks.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, tasks.length) }, async () => {
    while (i < tasks.length) { const k = i++; res[k] = await tasks[k](); }
  }));
  return res;
}

const fatal = msg => Object.assign(new Error(msg), { fatal: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const BUSY = [500, 502, 503, 504];
const TIMEOUT = (parseInt(process.env.REQUEST_TIMEOUT) || 120) * 1000;

async function callModel(model, parts, system) {
  const generationConfig = { maxOutputTokens: 20000 };
  if (process.env.THINKING_LEVEL) generationConfig.thinkingConfig = { thinkingLevel: process.env.THINKING_LEVEL };
  let res, data;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts }],
        generationConfig
      }),
      signal: AbortSignal.timeout(TIMEOUT)
    });
    data = await res.json().catch(() => ({}));
  } catch (e) {
    return { busy: true, why: e.name === 'TimeoutError' ? 'nessuna risposta in tempo' : 'errore di rete' };
  }
  if (res.status === 429) {
    const info = JSON.stringify(data.error || {});
    return /PerDay/i.test(info) ? { daily: true } : { limited: true };
  }
  if (BUSY.includes(res.status)) return { busy: true, why: `errore ${res.status}` };
  if (!res.ok) throw fatal(data?.error?.message || `Errore API ${res.status}`);
  return { text: (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('') };
}

// Gestisce sovraccarico, timeout e limiti; poi prova il modello di riserva (MODEL_FALLBACK)
async function ask(parts, system) {
  const models = [process.env.MODEL || 'gemini-2.5-flash'];
  if (process.env.MODEL_FALLBACK) models.push(process.env.MODEL_FALLBACK);
  let limited = false;
  for (const model of models) {
    for (let a = 0; a < 2; a++) {
      const r = await callModel(model, parts, system);
      if (r.text !== undefined) return r.text;
      if (r.daily) { limited = true; console.error(`Limite giornaliero su ${model}`); break; }
      if (r.limited) { limited = true; console.error(`Limite al minuto su ${model}, attendo`); await sleep(25000 * (a + 1)); continue; }
      limited = false;
      console.error(`Modello ${model}: ${r.why} (tentativo ${a + 1})`);
      await sleep(3000);
    }
  }
  throw fatal(limited
    ? 'Limite gratuito raggiunto: attendi un minuto (o fino a domani) e riprova.'
    : 'Google è sovraccarico o non risponde. Riprova tra qualche minuto.');
}

async function firstPass(parts) {
  const maps = parseOutline(await ask(parts, SYSTEM));
  if (!maps.length) throw new Error('Nessuna mappa leggibile nella risposta.');
  return maps;
}

// Il controllo è facoltativo: se fallisce, si consegna la mappa già fatta
async function verifyPass(parts, maps) {
  try {
    const raw = await ask([...parts, { text: VERIFY + toOutline(maps) }], SYSTEM);
    for (const em of parseOutline(raw)) {
      const target = maps.find(m => norm(m.title) === norm(em.title)) || maps[0];
      mergeInto(target.branches, em.branches);
    }
  } catch (e) {
    console.error('Verifica saltata:', e.message);
  }
  return maps;
}

async function processParts(parts) {
  let maps;
  for (let i = 0; i < 2; i++) {
    try { maps = await firstPass(parts); break; }
    catch (e) { if (e.fatal) throw e; console.error(`Tentativo ${i + 1} fallito:`, e.message); }
  }
  if (!maps) throw new Error("L'IA non ha prodotto una mappa leggibile. Riprova, oppure carica meno materiale per volta.");
  if ((process.env.VERIFY || '').toLowerCase() !== 'off') maps = await verifyPass(parts, maps);
  return maps;
}

// Raggruppa i rami simili sotto macro-temi, senza perdere nessun contenuto
async function consolidate(main, subj) {
  const br = main.branches;
  if (br.length < 10 || (process.env.CONSOLIDATE || '').toLowerCase() === 'off') return main;
  try {
    const list = br.map((b, i) => `${i + 1}. ${b.text}`).join('\n');
    const raw = await ask([{ text: list }], GROUP);
    const used = new Set(), groups = [];
    let title = '';
    for (const line of raw.replace(/\*\*/g, '').split('\n')) {
      const [name, nums] = line.split('|').map(s => (s || '').trim());
      if (!name || !nums) continue;
      if (/^TITOLO$/i.test(name)) { title = nums; continue; }
      const kids = (nums.match(/\d+/g) || []).map(n => parseInt(n) - 1).filter(i => br[i] && !used.has(i));
      kids.forEach(i => used.add(i));
      if (kids.length) groups.push({ text: name.replace(/^[-#\s]+/, ''), children: kids.map(i => br[i]) });
    }
    if (!groups.length) return main;
    br.forEach((b, i) => { if (!used.has(i)) groups.push(b); });
    return { title: subj || title || main.title, branches: groups };
  } catch (e) {
    console.error('Raggruppamento saltato:', e.message);
    return main;
  }
}

export async function generateMaps({ files, text, mode, subject }) {
  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY mancante in .env');
  const hasFiles = files && files.length;
  const size = (files || []).reduce((n, f) => n + f.size, 0);
  if (size > 18 * 1024 * 1024) throw new Error('File troppo pesanti (max ~18 MB in totale). Dividi in più invii.');
  const subj = (subject || '').trim();
  const modeTxt = { single: 'Genera UNA sola mappa.', separate: 'Genera mappe SEPARATE per ogni argomento distinto.', auto: 'Decidi tu: unisci temi collegati, separa quelli scollegati.' }[mode] || '';
  const CH = parseInt(process.env.CHUNK_SIZE) || 6000;

  // Testo lungo senza file: lo divido in blocchi
  if (!hasFiles && (text || '').length > CH * 1.3) {
    const chunks = splitText(text, CH);
    const merge = mode !== 'separate';
    const title = subj || 'MAPPA';
    const tasks = chunks.map((c, i) => () => processParts([
      { text: `[Frammento ${i + 1} di ${chunks.length} di un testo più lungo]\n${c}` },
      { text: `${subj ? `Materia/argomento: ${subj}. ` : ''}Questo è il frammento ${i + 1} di ${chunks.length}. Copri TUTTO il frammento, senza saltare nulla. ${merge ? `Genera UNA sola mappa con titolo: "${title}".` : modeTxt} Rispondi nel formato indicato.` }
    ]));
    const results = await pool(tasks, parseInt(process.env.PARALLEL) || 2);
    if (!merge) return results.flat();
    const main = { title: subj || results[0][0].title, branches: [] };
    results.forEach(maps => maps.forEach(m => mergeInto(main.branches, m.branches)));
    return [await consolidate(main, subj)];
  }

  const parts = await filesToBlocks(files, text);
  if (!parts.length) throw new Error('Nessun materiale fornito.');
  parts.push({ text: `${subj ? `Materia/argomento: ${subj}. ` : ''}${modeTxt} Copri TUTTO il materiale, senza saltare nulla. Rispondi nel formato indicato.` });
  return processParts(parts);
}
