import { subjects } from '../constants/subjects';
import { dateKey, loadAtt, loadHist, saveAtt, saveHist } from './attendance';
import { ymd } from './dates';
import { rescheduleAll } from './reminders';
import { KINDS, loadAssignments, saveAssignments, uid as assignUid } from '../features/assignments/store';
import { IN_CATS, OUT_CATS, loadEntries, money, saveEntries, uid as expUid } from '../features/expenses/store';
import { loadNotes, saveNotes, uid as noteUid } from '../features/notes/store';

export type Cp9Action =
  | { type: 'mark_attendance'; subject: string; status: 'P' | 'A' }
  | { type: 'add_assignment'; title: string; subject: string; kind: string; due: string; note?: string }
  | { type: 'add_expense'; entryType: 'out' | 'in'; amount: number; cat: string; note?: string; date?: string }
  | { type: 'add_note'; subject: string; unitName?: string; title: string; body: string };

const ACTION_TAG_RE = /<cp9_action>([\s\S]*?)<\/cp9_action>/i;

function matchSubject(raw: string): string | null {
  const q = raw.trim().toLowerCase();
  const found = subjects.find((s) => s.name.toLowerCase() === q);
  if (found) return found.name;
  if (q.includes('math')) return 'Maths';
  if (q.includes('phys')) return 'Physics';
  if (q.includes('mech')) return 'Mechanical';
  if (q.includes('civil')) return 'Civil';
  if (q.includes('bme')) return 'BME';
  if (q.includes('pfps') || q.includes('program') || q === 'c') return 'PFPS';
  return null;
}

function validateAction(obj: any): Cp9Action | undefined {
  if (!obj || typeof obj !== 'object') return undefined;

  if (obj.type === 'mark_attendance') {
    const sub = typeof obj.subject === 'string' ? matchSubject(obj.subject) : null;
    const status = obj.status === 'P' || obj.status === 'A' ? obj.status : null;
    if (!sub || !status) return undefined;
    return { type: 'mark_attendance', subject: sub, status };
  }

  if (obj.type === 'add_assignment') {
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    const sub = typeof obj.subject === 'string' ? (matchSubject(obj.subject) || 'Other') : 'Other';
    const kind = typeof obj.kind === 'string' && KINDS.includes(obj.kind) ? obj.kind : 'Assignment';
    const due = typeof obj.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.due.trim())
      ? obj.due.trim()
      : ymd(new Date(Date.now() + 86400000 * 3));
    const note = typeof obj.note === 'string' ? obj.note.trim() : '';
    if (!title) return undefined;
    return { type: 'add_assignment', title, subject: sub, kind, due, note };
  }

  if (obj.type === 'add_expense') {
    const entryType = obj.entryType === 'in' ? 'in' : 'out';
    const amount = Number(obj.amount);
    if (!isFinite(amount) || amount <= 0) return undefined;
    const cats = (entryType === 'in' ? IN_CATS : OUT_CATS).map((c) => c.n);
    const cat = typeof obj.cat === 'string' && cats.includes(obj.cat) ? obj.cat : 'Other';
    const note = typeof obj.note === 'string' ? obj.note.trim() : '';
    const date = typeof obj.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.date.trim())
      ? obj.date.trim()
      : ymd(new Date());
    return { type: 'add_expense', entryType, amount, cat, note, date };
  }

  if (obj.type === 'add_note') {
    const sub = typeof obj.subject === 'string' ? matchSubject(obj.subject) : null;
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    const body = typeof obj.body === 'string' ? obj.body.trim() : '';
    const unitName = typeof obj.unitName === 'string' ? obj.unitName.trim() : undefined;
    if (!sub || (!title && !body)) return undefined;
    return { type: 'add_note', subject: sub, unitName, title: title || 'Quick note', body };
  }

  return undefined;
}

export function parseActionFromReply(raw: string): { text: string; action?: Cp9Action } {
  const m = raw.match(ACTION_TAG_RE);
  if (!m) return { text: raw.trim() };

  const cleanText = raw.replace(ACTION_TAG_RE, '').trim();
  try {
    const parsed = JSON.parse(m[1].trim());
    const action = validateAction(parsed);
    return { text: cleanText, action };
  } catch {
    return { text: cleanText };
  }
}

export function describeAction(a: Cp9Action): { title: string; subtitle: string; icon: string } {
  switch (a.type) {
    case 'mark_attendance':
      return {
        title: `Mark ${a.subject} ${a.status === 'P' ? 'Present' : 'Absent'}`,
        subtitle: 'Updates subject attendance and today’s history',
        icon: a.status === 'P' ? 'checkmark-circle' : 'close-circle',
      };
    case 'add_assignment':
      return {
        title: `Add ${a.kind}: ${a.title}`,
        subtitle: `${a.subject}  •  Due ${a.due}`,
        icon: 'document-attach',
      };
    case 'add_expense':
      return {
        title: `${a.entryType === 'in' ? 'Log Income' : 'Log Expense'}: ${money(a.amount)}`,
        subtitle: `${a.cat}${a.note ? '  •  ' + a.note : ''}`,
        icon: 'wallet',
      };
    case 'add_note':
      return {
        title: `Save Note: ${a.title}`,
        subtitle: `${a.subject}${a.unitName ? ' / ' + a.unitName : ''}`,
        icon: 'document-text',
      };
  }
}

export async function executeCp9Action(a: Cp9Action): Promise<string> {
  if (a.type === 'mark_attendance') {
    const data = await loadAtt();
    const hist = await loadHist();
    const cur = data[a.subject] || { a: 0, t: 0, log: [] };
    const nextRec = {
      a: cur.a + (a.status === 'P' ? 1 : 0),
      t: cur.t + 1,
      log: [...cur.log, a.status],
    };
    await saveAtt({ ...data, [a.subject]: nextRec });
    const dk = dateKey(new Date());
    const dayArr = (hist[dk] || []).concat([{ k: 'ai_' + Date.now(), s: a.subject, t: a.status }]);
    await saveHist({ ...hist, [dk]: dayArr });
    return `${a.subject} marked ${a.status === 'P' ? 'Present' : 'Absent'} (${nextRec.a}/${nextRec.t}).`;
  }

  if (a.type === 'add_assignment') {
    const list = await loadAssignments();
    const item = {
      id: assignUid(),
      title: a.title,
      subject: a.subject,
      kind: a.kind,
      due: a.due,
      note: a.note || '',
      done: false,
    };
    await saveAssignments([item, ...list]);
    await rescheduleAll().catch(() => {});
    return `Added "${a.title}" (${a.subject}) due ${a.due}.`;
  }

  if (a.type === 'add_expense') {
    const list = await loadEntries();
    const entry = {
      id: expUid(),
      type: a.entryType,
      amount: a.amount,
      cat: a.cat,
      note: a.note || '',
      date: a.date || ymd(new Date()),
    };
    await saveEntries([entry, ...list]);
    return `${a.entryType === 'in' ? 'Income' : 'Expense'} ${money(a.amount)} (${a.cat}) saved.`;
  }

  if (a.type === 'add_note') {
    const { units, notes } = await loadNotes();
    const subjectUnits = units.filter((u) => u.subject === a.subject);
    const targetUnit =
      (a.unitName && subjectUnits.find((u) => u.name.toLowerCase() === a.unitName!.toLowerCase())) ||
      subjectUnits[0];
    if (!targetUnit) throw new Error('Could not find a unit for ' + a.subject);
    const now = Date.now();
    const note = {
      id: noteUid(),
      subject: a.subject,
      unitId: targetUnit.id,
      title: a.title,
      body: a.body,
      created: now,
      updated: now,
    };
    await saveNotes([note, ...notes]);
    return `Saved note "${a.title}" in ${a.subject} / ${targetUnit.name}.`;
  }

  throw new Error('Unsupported action.');
}
