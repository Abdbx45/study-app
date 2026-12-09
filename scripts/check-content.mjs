// Vérifie les fichiers de content/<matiere>/*.json avant un build.
// Usage : npm run check-content
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../content/', import.meta.url));
const ids = new Set();
let errors = 0;
let count = 0;
const err = (f, id, msg) => {
  errors++;
  console.error(`✗ ${f} [${id ?? '?'}] ${msg}`);
};

for (const subject of readdirSync(root)) {
  const dir = join(root, subject);
  if (!statSync(dir).isDirectory()) continue;
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'chapters.json')) {
    const path = join(dir, file);
    let data;
    try {
      data = JSON.parse(readFileSync(path, 'utf8'));
    } catch (e) {
      err(file, null, `JSON invalide : ${e.message}`);
      continue;
    }
    const items = Array.isArray(data) ? data : data.items ?? [];
    for (const it of items) {
      count++;
      const f = `${subject}/${file}`;
      if (!it.id) err(f, null, 'id manquant');
      else if (ids.has(it.id)) err(f, it.id, 'id en double');
      ids.add(it.id);
      switch (it.type) {
        case 'flashcard':
          if (!it.front || !it.back) err(f, it.id, 'front/back manquant');
          break;
        case 'qcm':
        case 'qrm':
          if (!Array.isArray(it.choices) || it.choices.length < 2) err(f, it.id, 'choices invalide');
          if (!Array.isArray(it.correct) || it.correct.some((c) => c < 0 || c >= it.choices.length)) err(f, it.id, 'correct hors limites');
          if (it.type === 'qcm' && it.correct?.length !== 1) err(f, it.id, 'un QCM doit avoir 1 bonne réponse');
          if (it.type === 'qrm' && it.correct?.length < 2) err(f, it.id, 'un QRM doit avoir au moins 2 bonnes réponses');
          break;
        case 'vrai_faux':
          if (typeof it.answer !== 'boolean') err(f, it.id, 'answer doit être true/false');
          break;
        case 'texte_a_trous': {
          const n = (it.text?.match(/\{\{\d+\}\}/g) ?? []).length;
          if (!n || n !== it.blanks?.length) err(f, it.id, `${n} trous dans le texte mais ${it.blanks?.length ?? 0} dans blanks`);
          break;
        }
        case 'ouverte':
          if (!it.model_answer) err(f, it.id, 'model_answer manquant');
          break;
        default:
          err(f, it.id, `type inconnu : ${it.type}`);
      }
    }
  }
}
console.log(`${count} items vérifiés, ${errors} erreur(s).`);
process.exit(errors ? 1 : 0);
