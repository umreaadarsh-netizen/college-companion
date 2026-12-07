import AsyncStorage from '@react-native-async-storage/async-storage';
import { events, Ev, status as eventStatus } from '../constants/calendar';
import { formulas } from '../constants/formulas';
import { subjects } from '../constants/subjects';
import { parseYmd, startOfDay, ymd } from './dates';
import { loadAtt } from './attendance';
import { loadAssignments } from '../features/assignments/store';
import { loadNotes } from '../features/notes/store';

export type PlanTask = {
  id: string;
  date: string;
  dayLabel: string;
  subject: string;
  topic: string;
  mins: number;
  done: boolean;
};

export type ExamPlan = {
  examTitle: string;
  examStart: string;
  createdAt: string;
  tasks: PlanTask[];
};

const KEY = 'exam_plan_v1';
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHORT_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function getNextExam(now: Date = new Date()): Ev | null {
  const upcoming = events.filter((e) => e.type === 'exam' && eventStatus(e, now).state !== 'done');
  return upcoming[0] || events.filter((e) => e.type === 'exam').slice(-1)[0] || null;
}

export async function loadExamPlan(): Promise<ExamPlan | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as ExamPlan) : null;
  } catch {
    return null;
  }
}

export const saveExamPlan = (plan: ExamPlan) =>
  AsyncStorage.setItem(KEY, JSON.stringify(plan)).catch(() => {});

const DEFAULT_TOPICS: Record<string, string[]> = {
  Maths: ['Partial derivatives & Euler theorem', 'Taylor & Maclaurin series', 'Matrices, eigenvalues & Cayley-Hamilton', 'Multiple integrals & vector calculus'],
  Physics: ['Interference & Newton rings', 'Diffraction & polarization', 'Laser & optical fibre', 'Quantum basics & relativity'],
  BME: ['Laws of thermodynamics & gas processes', 'Heat engines, Carnot & COP', 'Steam & refrigeration basics', 'IC engines & power transmission'],
  Mechanical: ['Resultant forces & equilibrium', 'Friction & inclined plane numericals', 'Kinematics & projectile motion', 'Centroid & moment of inertia'],
  Civil: ['Building materials & surveying basics', 'Force systems & trusses', 'Shear force & bending moment', 'Stress, strain & elastic constants'],
  PFPS: ['Pointers, arrays & strings in C', 'Recursion & functions', 'Structures, unions & file handling', 'Sorting, searching & dry-run practice'],
};

export async function generateOfflineStudyPlan(now: Date = new Date()): Promise<ExamPlan> {
  const exam = getNextExam(now) || {
    title: 'II Sessional Exam',
    start: ymd(new Date(now.getTime() + 86400000 * 7)),
    end: ymd(new Date(now.getTime() + 86400000 * 10)),
    type: 'exam' as const,
  };

  const [att, notesData, assignments] = await Promise.all([
    loadAtt(),
    loadNotes(),
    loadAssignments(),
  ]);

  // Rank subjects so lower-attendance / fewer-notes / pending-assignment subjects appear first
  const ranked = [...subjects].sort((a, b) => {
    const ar = att[a.name];
    const br = att[b.name];
    const ap = ar && ar.t > 0 ? ar.a / ar.t : 0.75;
    const bp = br && br.t > 0 ? br.a / br.t : 0.75;
    const an = notesData.notes.filter((n) => n.subject === a.name).length;
    const bn = notesData.notes.filter((n) => n.subject === b.name).length;
    const aa = assignments.filter((x) => !x.done && x.subject === a.name).length;
    const ba = assignments.filter((x) => !x.done && x.subject === b.name).length;
    return (ap + an * 0.05 - aa * 0.1) - (bp + bn * 0.05 - ba * 0.1);
  });

  const startDay = startOfDay(now);
  const examDay = parseYmd(exam.start);
  const diffDays = Math.max(3, Math.min(10, Math.round((examDay.getTime() - startDay.getTime()) / 86400000) || 7));

  const tasks: PlanTask[] = [];
  const topicIdx: Record<string, number> = {};

  for (let i = 0; i < diffDays; i++) {
    const d = new Date(startDay.getFullYear(), startDay.getMonth(), startDay.getDate() + i);
    const iso = ymd(d);
    const label = `${SHORT_DAYS[d.getDay()]}, ${d.getDate()} ${SHORT_MON[d.getMonth()]}`;

    for (let slot = 0; slot < 2; slot++) {
      const sub = ranked[(i * 2 + slot) % ranked.length].name;
      const pool = (formulas[sub] && formulas[sub].length > 0)
        ? [...new Set(formulas[sub].map((f) => `${f.g}: ${f.t}`))]
        : (DEFAULT_TOPICS[sub] || ['Core concepts & PYQ practice']);
      const cur = topicIdx[sub] || 0;
      topicIdx[sub] = cur + 1;
      const topic = pool[cur % pool.length];
      tasks.push({
        id: `${iso}_${slot}_${sub}`,
        date: iso,
        dayLabel: label,
        subject: sub,
        topic,
        mins: 45,
        done: false,
      });
    }
  }

  const plan: ExamPlan = {
    examTitle: exam.title,
    examStart: exam.start,
    createdAt: new Date().toISOString(),
    tasks,
  };
  await saveExamPlan(plan);
  return plan;
}

export function parseAiStudyPlan(raw: string, examTitle: string, examStart: string): ExamPlan {
  const m = raw.match(/\[[\s\S]*\]/);
  if (!m) throw new Error('Could not find a JSON study plan in AI reply.');
  const arr = JSON.parse(m[0]);
  if (!Array.isArray(arr) || arr.length === 0) throw new Error('AI returned an empty plan.');

  const tasks: PlanTask[] = [];
  arr.forEach((row, idx) => {
    const subject = typeof row.subject === 'string' ? row.subject.trim() : '';
    const topic = typeof row.topic === 'string' ? row.topic.trim() : '';
    const date = typeof row.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.date.trim())
      ? row.date.trim()
      : ymd(new Date(Date.now() + 86400000 * Math.floor(idx / 2)));
    const d = parseYmd(date);
    const dayLabel = `${SHORT_DAYS[d.getDay()]}, ${d.getDate()} ${SHORT_MON[d.getMonth()]}`;
    const mins = Math.max(20, Math.min(120, Number(row.mins) || 45));
    if (subject && topic) {
      tasks.push({ id: `${date}_${idx}_${subject}`, date, dayLabel, subject, topic, mins, done: false });
    }
  });
  if (tasks.length === 0) throw new Error('Parsed study plan tasks were invalid.');
  return { examTitle, examStart, createdAt: new Date().toISOString(), tasks };
}
