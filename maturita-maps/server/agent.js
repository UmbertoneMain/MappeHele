import mammoth from 'mammoth';
import { SYSTEM } from './prompt.js';

const IMG = ['image/jpeg', 'image/png', 'image/webp'];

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

const fatal = msg => Object.assign(new Error(msg), { fatal: true });

async function callOnce(parts) {
  const generationConfig = { responseMimeType: 'application/json', maxOutputTokens: 16000 };
  if (process.env.THINKING_LEVEL) generationConfig.thinkingConfig = { thinkingLevel: process.env.THINKING_LEVEL };
  const model = process.env.MODEL || 'gemini-2.5-flash';
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: 'user', parts }],
      generationConfig
    })
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 429) throw fatal('Limite gratuito raggiunto: attendi un minuto (o fino a domani) e riprova.');
  if (!res.ok) throw fatal(data?.error?.message || `Errore API ${res.status}`);
  const raw = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
  const st = raw.indexOf('{'), en = raw.lastIndexOf('}');
  if (st < 0 || en < 0) throw new Error('Risposta IA non valida.');
  const json = JSON.parse(raw.slice(st, en + 1));
  if (!Array.isArray(json.maps) || !json.maps.length) throw new Error('Nessuna mappa generata.');
  return json.maps;
}

export async function generateMaps({ files, text, mode, subject }) {
  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY mancante in .env');
  const parts = await filesToBlocks(files, text);
  if (!parts.length) throw new Error('Nessun materiale fornito.');
  const size = (files || []).reduce((n, f) => n + f.size, 0);
  if (size > 18 * 1024 * 1024) throw new Error('File troppo pesanti (max ~18 MB in totale). Dividi in più invii.');
  const modeTxt = { single: 'Genera UNA sola mappa.', separate: 'Genera mappe SEPARATE per ogni argomento distinto.', auto: 'Decidi tu: unisci temi collegati, separa quelli scollegati.' }[mode] || '';
  parts.push({ text: `${subject ? `Materia/argomento: ${subject}. ` : ''}${modeTxt} Genera il JSON.` });

  for (let i = 0; i < 3; i++) {
    try {
      return await callOnce(parts);
    } catch (e) {
      if (e.fatal) throw e;
      console.error(`Tentativo ${i + 1} fallito:`, e.message);
    }
  }
  throw new Error("L'IA ha prodotto una risposta non valida per 3 volte. Riprova, oppure carica meno materiale per volta.");
}
