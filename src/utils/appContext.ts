import AsyncStorage from '@react-native-async-storage/async-storage';
import { subjects } from '../constants/subjects';
import { Batch, ClassItem } from '../constants/timetable';
import { events, label as eventLabel, range as eventRange, status as eventStatus } from '../constants/calendar';
import { formulas } from '../constants/formulas';
import { gradePoint, PERCENT_FACTOR } from '../constants/grades';
import { loadProfile } from './profile';
import { classesFor, dur, endMin, fmt, getSchedule, nextClass, startMin, titleOf } from './schedule';
import { dateKey, info as attInfo, loadAtt, loadHist, loadHolidays, TARGET } from './attendance';
import { projection, remainingByClass, SEM_END } from './semester';
import { daysFromToday } from './dates';
import { loadSettings as loadReminderSettings } from './reminders';
import { dueLabel, loadAssignments } from '../features/assignments/store';
import { loadBudget, loadEntries, money } from '../features/expenses/store';
import { loadNotes } from '../features/notes/store';
import { loadAll as loadDocuments } from '../features/documents/store';
import { starters } from '../features/study/snippets';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

type SgpaState = { rows?: { name: string; credits: string; grade: string | null }[]; sem?: number };
type CgpaState = Record<string, { s: string; c: string }>;
type PomoStats = Record<string, { s: number; m: number }>;

async function safeJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function formatClassSlot(c: ClassItem): string {
  const b = c.batch ? ` [Batch ${c.batch}]` : '';
  const code = c.code ? ` (${c.code})` : '';
  return `${fmt(startMin(c))}-${fmt(endMin(c))}: ${titleOf(c)}${code} - ${c.teacher}, Room ${c.room}${b}`;
}

function pomodoroSummary(stats: PomoStats, now: Date): string {
  const todayStats = stats[dateKey(now)] || { s: 0, m: 0 };
  let totalSessions = 0;
  let totalMinutes = 0;
  for (const k of Object.keys(stats)) {
    totalSessions += stats[k]?.s || 0;
    totalMinutes += stats[k]?.m || 0;
  }
  let streak = 0;
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!stats[dateKey(cursor)]?.s) cursor.setDate(cursor.getDate() - 1);
  while (stats[dateKey(cursor)]?.s > 0) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return `Today: ${todayStats.s} sessions (${todayStats.m} min) | Total: ${totalSessions} sessions (${totalMinutes} min) | Streak: ${streak} day(s)`;
}

export async function buildAppContext(now: Date = new Date()): Promise<string> {
  const [
    profile,
    rawBatch,
    att,
    hist,
    holidays,
    assignments,
    entries,
    budget,
    notesData,
    docsData,
    remSettings,
    sgpaData,
    cgpaData,
    pomoData,
    customSnips,
  ] = await Promise.all([
    loadProfile(),
    AsyncStorage.getItem('batch_v1').catch(() => null),
    loadAtt(),
    loadHist(),
    loadHolidays(),
    loadAssignments(),
    loadEntries(),
    loadBudget(),
    loadNotes(),
    loadDocuments(),
    loadReminderSettings(),
    safeJson<SgpaState>('sgpa_v1', {}),
    safeJson<CgpaState>('cgpa_v1', {}),
    safeJson<PomoStats>('pomo_v1', {}),
    safeJson<{ title: string }[]>('snippets_custom_v1', []),
  ]);

  const batch: Batch = rawBatch === 'B' ? 'B' : 'A';
  const today = now.getDay();
  const nowMin = now.getHours() * 60 + now.getMinutes();

  // 1. Live class status
  const nxt = nextClass(batch, now);
  let liveStatus = 'No classes scheduled right now.';
  if (nxt && nxt.offset === 0 && nxt.ongoing) {
    const c = nxt.item;
    const remMin = Math.max(0, endMin(c) - nowMin);
    liveStatus = `ONGOING NOW: ${formatClassSlot(c)} (${dur(remMin)} remaining).`;
    const afterNow = classesFor(today, batch).find((x) => startMin(x) > startMin(c));
    if (afterNow) liveStatus += `\nAfter current class: ${formatClassSlot(afterNow)}.`;
  } else if (today >= 1 && today <= 6 && nowMin >= 750 && nowMin < 795) {
    liveStatus = 'ONGOING NOW: Recess / Lunch break (12:30 PM - 1:15 PM).';
    if (nxt) liveStatus += `\nNext class: ${formatClassSlot(nxt.item)} (starts in ${dur(startMin(nxt.item) - nowMin)}).`;
  } else if (nxt) {
    const when =
      nxt.offset === 0
        ? `Today in ${dur(startMin(nxt.item) - nowMin)}`
        : nxt.offset === 1
          ? `Tomorrow (${DAYS[nxt.day]})`
          : DAYS[nxt.day];
    liveStatus = `No class ongoing right now. Next class (${when}): ${formatClassSlot(nxt.item)}.`;
  }

  // 2. Today's classes & full weekly timetable
  const todayList = classesFor(today, batch);
  const todayLines = todayList.length
    ? todayList.map((c) => `  - ${formatClassSlot(c)}`).join('\n')
    : '  - No classes today (Sunday).';

  const weekLines = [1, 2, 3, 4, 5, 6].map((d) => {
    const daySlots = getSchedule()
      .filter((c) => c.day === d)
      .sort((a, b) => a.start - b.start)
      .map((c) => formatClassSlot(c));
    return `  ${SHORT_DAYS[d]}: ${daySlots.join(' | ')}`;
  });

  // 3. Attendance & semester projections
  const remMap = remainingByClass(batch, now, holidays);
  let sumA = 0;
  let sumT = 0;
  const attLines = subjects.map((sub) => {
    const r = att[sub.name] || { a: 0, t: 0, log: [] };
    sumA += r.a;
    sumT += r.t;
    const st = attInfo(r);
    const rem = remMap[sub.name] || 0;
    const pr = projection(r.a, r.t, rem, TARGET);
    const pctStr = st.pct === null ? 'No classes marked' : `${st.pct.toFixed(1)}%`;
    const advice =
      st.state === 'none'
        ? 'Not marked yet'
        : st.state === 'safe'
          ? `Safe (can skip ${st.skip} now)`
          : st.state === 'edge'
            ? 'On edge (do not skip next)'
            : `Low (need ${st.need} straight classes for ${TARGET}%)`;
    const projStr =
      rem > 0
        ? `; ~${rem} left till ${SEM_END}${r.t > 0 ? (pr.possible ? `, can skip ${pr.skip} more overall` : `, max possible ${pr.best.toFixed(0)}%`) : ''}`
        : '';
    return `  - ${sub.name}: ${r.a}/${r.t} (${pctStr}) - ${advice}${projStr}`;
  });
  const overallPct = sumT > 0 ? `${((sumA / sumT) * 100).toFixed(1)}%` : 'No classes marked yet';

  const histDates = Object.keys(hist)
    .sort((a, b) => {
      const [ay, am, ad] = a.split('-').map(Number);
      const [by, bm, bd] = b.split('-').map(Number);
      return new Date(by, bm - 1, bd).getTime() - new Date(ay, am - 1, ad).getTime();
    })
    .slice(0, 5);
  const recentHist = histDates.length
    ? histDates.map((dk) => `  - ${dk}: ${hist[dk].map((e) => `${e.s}:${e.t}`).join(', ')}`).join('\n')
    : '  - No dated attendance history yet.';

  // 4. Academic calendar
  const calLines = events.map((ev) => {
    const st = eventStatus(ev, now);
    return `  - ${ev.title} (${ev.type}): ${eventRange(ev)} [${st.state === 'done' ? 'Done' : eventLabel(ev, now)}]`;
  });

  // 5. Assignments
  const pendingAssign = assignments.filter((a) => !a.done).sort((a, b) => a.due.localeCompare(b.due));
  const doneAssignCount = assignments.length - pendingAssign.length;
  const assignLines = pendingAssign.length
    ? pendingAssign.slice(0, 15).map((a) => {
        const d = daysFromToday(a.due, now);
        const noteStr = a.note ? ` | Note: ${a.note}` : '';
        return `  - [${a.subject}] ${a.title} (${a.kind}) - Due ${a.due} (${dueLabel(d)})${noteStr}`;
      })
    : ['  - No pending assignments.'];

  // 6. SGPA & CGPA
  let sgpaText = 'No grades entered in SGPA calculator yet.';
  if (sgpaData.rows && sgpaData.rows.length) {
    let cp = 0;
    let tc = 0;
    const gradedItems: string[] = [];
    for (const row of sgpaData.rows) {
      const gp = gradePoint(row.grade);
      const cr = parseFloat(row.credits) || 0;
      if (gp !== null && cr > 0) {
        cp += gp * cr;
        tc += cr;
        gradedItems.push(`${row.name}:${row.grade}(${cr}cr)`);
      }
    }
    if (tc > 0) {
      const sgpa = cp / tc;
      sgpaText = `Sem ${sgpaData.sem || 1} SGPA: ${sgpa.toFixed(2)} (~${(sgpa * PERCENT_FACTOR).toFixed(1)}%) [${gradedItems.join(', ')}]`;
    }
  }
  const semKeys = Object.keys(cgpaData).sort((a, b) => Number(a) - Number(b));
  let cgpaText = 'No saved semesters in CGPA tracker.';
  if (semKeys.length) {
    let tcp = 0;
    let tcr = 0;
    const parts: string[] = [];
    for (const sk of semKeys) {
      const sVal = parseFloat(cgpaData[sk]?.s || '0');
      const cVal = parseFloat(cgpaData[sk]?.c || '0');
      if (sVal > 0 && cVal > 0) {
        tcp += sVal * cVal;
        tcr += cVal;
        parts.push(`Sem ${sk}: ${sVal.toFixed(2)} (${cVal}cr)`);
      }
    }
    if (tcr > 0) {
      const cgpa = tcp / tcr;
      cgpaText = `Overall CGPA: ${cgpa.toFixed(2)} (~${(cgpa * PERCENT_FACTOR).toFixed(1)}%) | ${parts.join(', ')}`;
    }
  }

  // 7. Expenses & budget
  const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const monthEntries = entries.filter((e) => e.date.startsWith(monthPrefix));
  const spentMonth = monthEntries.filter((e) => e.type === 'out').reduce((s, e) => s + e.amount, 0);
  const inMonth = monthEntries.filter((e) => e.type === 'in').reduce((s, e) => s + e.amount, 0);
  const recentExp = entries.slice(0, 5).map((e) => `${e.date} ${e.type === 'out' ? '-' : '+'}${money(e.amount)} (${e.cat}${e.note ? ': ' + e.note : ''})`);

  // 8. Notes & Documents
  const recentNotes = [...notesData.notes]
    .sort((a, b) => b.updated - a.updated)
    .slice(0, 15)
    .map((n) => {
      const unitName = notesData.units.find((u) => u.id === n.unitId)?.name || '';
      const snippet = (n.body || '').replace(/\s+/g, ' ').trim().slice(0, 240);
      const att = n.attachment ? ` [PDF/File: ${n.attachment.name}]` : '';
      return `  - [${n.subject}${unitName ? ' / ' + unitName : ''}] ${n.title}${att}${snippet ? ': ' + snippet : ''}`;
    });

  const docItems = docsData.docs.slice(0, 12).map((d) => {
    const fName = docsData.folders.find((f) => f.id === d.folderId)?.name || 'Others';
    return `  - [${fName}] ${d.title} (${d.kind})`;
  });

  // 9. Snippets & Formulas
  const allSnippetTitles = [...customSnips.map((s) => `${s.title} (custom)`), ...starters.map((s) => s.title)];
  const holidayLine = holidays.length ? `Marked Holidays/No-Class Dates: ${holidays.slice(-10).join(', ')}` : 'Marked Holidays/No-Class Dates: None';

  return [
    '=== LIVE COLLEGE COMPANION APP DATA ===',
    `Current Local Date & Time: ${DAYS[today]}, ${now.toDateString()} at ${fmt(nowMin)}`,
    `Student Profile: ${profile.name} | Roll No: ${profile.rollNo} | Branch: ${profile.branch} | College: ${profile.college} | Selected Batch: Batch ${batch}`,
    '',
    '--- CLASS STATUS RIGHT NOW ---',
    liveStatus,
    '',
    `--- TODAY'S CLASSES (${DAYS[today]}, Batch ${batch}) ---`,
    todayLines,
    '',
    '--- FULL WEEKLY TIMETABLE (W.E.F. 7/12/2026, Default Room 209) ---',
    ...weekLines,
    '',
    `--- ATTENDANCE (Overall: ${sumA}/${sumT}, ${overallPct}, Target: ${TARGET}%) ---`,
    ...attLines,
    'Recent Marked Attendance:',
    recentHist,
    '',
    '--- ACADEMIC CALENDAR ---',
    ...calLines,
    '',
    `--- ASSIGNMENTS (${pendingAssign.length} pending, ${doneAssignCount} completed) ---`,
    ...assignLines,
    '',
    '--- GRADES & GPA ---',
    sgpaText,
    cgpaText,
    '',
    '--- EXPENSES & BUDGET ---',
    `Monthly Budget: ${budget > 0 ? money(budget) : 'Not set'} | Spent This Month: ${money(spentMonth)} | Income This Month: ${money(inMonth)}${budget > 0 ? ` | Remaining Budget: ${money(budget - spentMonth)}` : ''}`,
    `Total Recorded Transactions: ${entries.length}${recentExp.length ? ' | Recent: ' + recentExp.join('; ') : ''}`,
    '',
    `--- NOTES (${notesData.notes.length} saved across ${notesData.units.length} units) ---`,
    ...(recentNotes.length ? recentNotes : ['  - No notes saved yet.']),
    '',
    `--- DOCUMENTS VAULT (${docsData.docs.length} documents in ${docsData.folders.length} folders) ---`,
    ...(docItems.length ? docItems : ['  - No documents saved yet.']),
    '',
    '--- STUDY TOOLS & REMINDERS ---',
    `Attendance Target: ${TARGET}% | ${holidayLine}`,
    `Pomodoro Study Timer: ${pomodoroSummary(pomoData, now)}`,
    `Reminders: Classes=${remSettings.cls ? `On (${remSettings.lead} min before)` : 'Off'}, Events=${remSettings.events ? 'On' : 'Off'}, Low Attendance=${remSettings.att ? 'On' : 'Off'}`,
    `Formula Sheets Available: ${Object.keys(formulas).join(', ')}`,
    `C Code Snippets Available (${allSnippetTitles.length}): ${allSnippetTitles.join(', ')}`,
  ].join('\n');
}
