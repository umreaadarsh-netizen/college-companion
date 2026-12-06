import AsyncStorage from '@react-native-async-storage/async-storage';
import { subjects } from '../../constants/subjects';

export type Unit = { id: string; subject: string; name: string };
export type Note = {
  id: string;
  subject: string;
  unitId: string;
  title: string;
  body: string;
  created: number;
  updated: number;
};

const UK = 'notes_units_v1';
const NK = 'notes_items_v1';

export const uid = () => Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);

function defaultUnits(subject: string): Unit[] {
  return [1, 2, 3, 4, 5].map((n) => ({ id: uid() + n, subject, name: 'Unit ' + n }));
}

export async function loadNotes(): Promise<{ units: Unit[]; notes: Note[] }> {
  let units: Unit[] = [];
  let notes: Note[] = [];
  try {
    const u = await AsyncStorage.getItem(UK);
    if (u) units = JSON.parse(u);
    const n = await AsyncStorage.getItem(NK);
    if (n) notes = JSON.parse(n);
  } catch {}
  // make sure every subject has its starter units the first time
  let changed = false;
  for (const s of subjects) {
    if (!units.some((x) => x.subject === s.name)) {
      units = units.concat(defaultUnits(s.name));
      changed = true;
    }
  }
  if (changed) AsyncStorage.setItem(UK, JSON.stringify(units)).catch(() => {});
  return { units, notes };
}

export const saveUnits = (u: Unit[]) => AsyncStorage.setItem(UK, JSON.stringify(u)).catch(() => {});
export const saveNotes = (n: Note[]) => AsyncStorage.setItem(NK, JSON.stringify(n)).catch(() => {});

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function dateText(t: number) {
  const d = new Date(t);
  return d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear();
}
