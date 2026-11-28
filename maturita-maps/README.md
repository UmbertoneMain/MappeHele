# Maturità Maps — agente IA per mappe concettuali

## Avvio
1. Installa Node.js 18+.
2. `npm install`
3. Copia `.env.example` in `.env` e inserisci `GEMINI_API_KEY` (gratuita da https://aistudio.google.com → Get API key).
4. `npm start` → apri http://localhost:3000

## Struttura
- `server/index.js` — Express, upload file (multer), route `/api/generate`
- `server/prompt.js` — regole dell'agente (solo parole chiave, emoji, gerarchia)
- `server/agent.js` — lettura file (PDF/immagini/DOCX/testo), chiamata API Google Gemini, parsing JSON
- `public/index.html` — struttura
- `public/css/style.css` — stile
- `public/js/main.js` — UI e coordinamento
- `public/js/api.js` — chiamata al server
- `public/js/mapModel.js` — dati mappa, modifica nodi, export Markdown
- `public/js/mapView.js` — layout e rendering SVG, colori per ramo
- `public/js/exporter.js` — download PNG/JPG/MD

## Note
- PDF e foto sono letti direttamente dal modello (nessun OCR separato). HEIC non supportato: converti in JPG.
- Import XMind: File → Importa → Markdown, oppure apri il `.md`.
- Modifica: clic nodo = seleziona; doppio clic/F2 = rinomina; Tab = figlio; Invio = fratello; Canc = elimina.

## Online 24/7 (Render)
Vedi guida in chat: GitHub + Render, variabili GEMINI_API_KEY, MODEL, APP_PASSWORD; Build `npm install`, Start `npm start`.
`APP_PASSWORD` attiva la richiesta di password (nome utente qualsiasi).
