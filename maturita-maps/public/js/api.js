export async function generate({ files, text, subject, mode }) {
  const fd = new FormData();
  files.forEach(f => fd.append('files', f));
  fd.append('text', text);
  fd.append('subject', subject);
  fd.append('mode', mode);
  const res = await fetch('/api/generate', { method: 'POST', body: fd });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Errore ${res.status}`);
  return data.maps;
}
