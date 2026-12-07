import AsyncStorage from '@react-native-async-storage/async-storage';
import { formulas } from '../../constants/formulas';

export type Flashcard = {
  id: string;
  subject: string;
  front: string;
  back: string;
  mastered: boolean;
};

const KEY = 'flashcards_v1';
export const uid = () => Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);

export async function loadFlashcards(): Promise<Flashcard[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export const saveFlashcards = (cards: Flashcard[]) =>
  AsyncStorage.setItem(KEY, JSON.stringify(cards)).catch(() => {});

export function buildFormulaCards(subjectFilter?: string): Flashcard[] {
  const out: Flashcard[] = [];
  for (const subj of Object.keys(formulas)) {
    if (subjectFilter && subj !== subjectFilter) continue;
    for (const item of formulas[subj]) {
      out.push({
        id: `fm_${subj}_${item.g}_${item.t}`.replace(/\s+/g, '_'),
        subject: subj,
        front: `${subj} (${item.g}):\n${item.t}`,
        back: item.f,
        mastered: false,
      });
    }
  }
  return out;
}

export function parseAiFlashcards(raw: string, subject: string): Flashcard[] {
  const m = raw.match(/\[[\s\S]*\]/);
  if (!m) throw new Error('Could not find flashcards JSON in AI reply.');
  const arr = JSON.parse(m[0]);
  if (!Array.isArray(arr) || arr.length === 0) throw new Error('No flashcards were generated.');

  const out: Flashcard[] = [];
  for (const row of arr) {
    const front = typeof row.front === 'string' ? row.front.trim() : '';
    const back = typeof row.back === 'string' ? row.back.trim() : '';
    if (!front || !back) continue;
    out.push({ id: uid(), subject, front, back, mastered: false });
  }
  if (out.length === 0) throw new Error('Generated flashcards were empty.');
  return out;
}
