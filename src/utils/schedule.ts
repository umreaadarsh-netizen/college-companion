import { subjects } from '../constants/subjects';
import { schedule, ClassItem, Batch, periodStarts, PERIOD_LEN } from '../constants/timetable';

const extra: Record<string, { color: string; icon: string }> = {
  TG: { color: '#26C6DA', icon: 'people-outline' },
  Library: { color: '#90A4AE', icon: 'library-outline' },
  Workshop: { color: '#FF7043', icon: 'hammer-outline' },
  'Micro Project': { color: '#EC407A', icon: 'bulb-outline' },
};

export const subjectColor = (name: string) =>
  subjects.find((s) => s.name === name)?.color || extra[name]?.color || '#2979FF';
export const subjectIcon = (name: string) =>
  subjects.find((s) => s.name === name)?.icon || extra[name]?.icon || 'book-outline';

export const startMin = (c: ClassItem) => periodStarts[c.start - 1];
export const endMin = (c: ClassItem) => periodStarts[c.start + c.span - 2] + PERIOD_LEN;

export function titleOf(c: ClassItem) {
  if (c.title) return c.title;
  if (c.kind === 'Lecture') return c.subject;
  return c.subject + ' ' + c.kind;
}

export function fmt(m: number) {
  const h = Math.floor(m / 60);
  const mm = m % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return h12 + ':' + (mm < 10 ? '0' : '') + mm + ' ' + (h >= 12 ? 'PM' : 'AM');
}

export function dur(m: number) {
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return h > 0 ? h + 'h ' + mm + 'm' : mm + ' min';
}

export function classesFor(day: number, batch: Batch) {
  return schedule
    .filter((c) => c.day === day && (!c.batch || c.batch === batch))
    .sort((a, b) => a.start - b.start);
}

export function nextClass(batch: Batch, now: Date = new Date()) {
  const nowMin = now.getHours() * 60 + now.getMinutes();
  for (let off = 0; off < 8; off++) {
    const day = (now.getDay() + off) % 7;
    const list = classesFor(day, batch).filter((c) => off > 0 || endMin(c) > nowMin);
    if (list.length) {
      const item = list[0];
      return { item, offset: off, day, ongoing: off === 0 && startMin(item) <= nowMin };
    }
  }
  return null;
}
