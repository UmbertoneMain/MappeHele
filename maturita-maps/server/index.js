import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { generateMaps } from './agent.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024, files: 40 } });

// Protezione con password (Basic Auth): attiva se APP_PASSWORD è impostata
const sha = v => crypto.createHash('sha256').update(String(v)).digest();
app.use((req, res, next) => {
  const pw = process.env.APP_PASSWORD;
  if (!pw) return next();
  const given = Buffer.from((req.headers.authorization || '').split(' ')[1] || '', 'base64').toString().split(':').slice(1).join(':');
  if (crypto.timingSafeEqual(sha(given), sha(pw))) return next();
  res.set('WWW-Authenticate', 'Basic realm="Maturita Maps"').status(401).send('Password richiesta');
});

app.use(express.static(path.join(__dirname, '..', 'public')));

app.post('/api/generate', upload.array('files', 40), async (req, res) => {
  try {
    const maps = await generateMaps({ files: req.files, text: req.body.text || '', mode: req.body.mode, subject: req.body.subject });
    res.json({ maps });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

const port = process.env.PORT || 3000;
app.listen(port, '0.0.0.0', () => console.log(`http://localhost:${port}`));
