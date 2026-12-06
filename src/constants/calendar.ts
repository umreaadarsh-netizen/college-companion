export type EvType = 'exam' | 'assign' | 'admin' | 'break' | 'result' | 'teach';
export type Ev = { title: string; start: string; end: string; type: EvType };

export const typeColor: Record<EvType, string> = {
  exam: '#FF5252',
  assign: '#FF9100',
  admin: '#2979FF',
  break: '#AB47BC',
  result: '#FFC400',
  teach: '#00E676',
};

export const events: Ev[] = [
  { title: 'Commencement of Semester', start: '2026-08-18', end: '2026-08-18', type: 'admin' },
  { title: 'Student Induction Program', start: '2026-08-18', end: '2026-08-27', type: 'admin' },
  { title: 'Assignment Test I', start: '2026-09-21', end: '2026-09-25', type: 'assign' },
  { title: 'Enrollment Form Submission', start: '2026-09-21', end: '2026-10-18', type: 'admin' },
  { title: 'I Sessional Exam', start: '2026-10-27', end: '2026-10-31', type: 'exam' },
  { title: 'Assignment Test II', start: '2026-11-23', end: '2026-11-28', type: 'assign' },
  { title: 'Exam Form Submission', start: '2026-12-28', end: '2027-01-02', type: 'admin' },
  { title: 'II Sessional Exam', start: '2026-12-29', end: '2027-01-05', type: 'exam' },
  { title: 'Last Date of Teaching', start: '2027-01-05', end: '2027-01-05', type: 'teach' },
  { title: 'Preparation Leave', start: '2027-01-06', end: '2027-01-17', type: 'break' },
  { title: 'Submission of Sessional Marks', start: '2027-01-16', end: '2027-01-16', type: 'admin' },
  { title: 'End Semester Exam (Theory and Practical)', start: '2027-01-18', end: '2027-02-10', type: 'exam' },
  { title: 'TR Submission', start: '2027-02-22', end: '2027-02-22', type: 'admin' },
  { title: 'Declaration of Result', start: '2027-03-02', end: '2027-03-02', type: 'result' },
];

const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const DAY = 86400000;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function status(e: Ev, now: Date = new Date()) {
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const s = parse(e.start).getTime();
  const en = parse(e.end).getTime();
  if (t < s) return { state: 'upcoming' as const, days: Math.round((s - t) / DAY) };
  if (t <= en) return { state: 'ongoing' as const, days: Math.round((en - t) / DAY) };
  return { state: 'done' as const, days: Math.round((t - en) / DAY) };
}

function one(s: string) {
  const d = parse(s);
  return d.getDate() + ' ' + MON[d.getMonth()] + (d.getFullYear() !== 2026 ? ' ' + d.getFullYear() : '');
}

export function range(e: Ev) {
  return e.start === e.end ? one(e.start) : one(e.start) + ' - ' + one(e.end);
}

export function label(e: Ev, now: Date = new Date()) {
  const st = status(e, now);
  if (st.state === 'upcoming') return st.days === 0 ? 'Today' : st.days === 1 ? 'Tomorrow' : 'In ' + st.days + ' days';
  if (st.state === 'ongoing') return st.days === 0 ? 'Last day today' : 'Ongoing, ' + st.days + ' days left';
  return 'Done';
}
