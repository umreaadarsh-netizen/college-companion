export type Batch = 'A' | 'B';
export type ClassItem = {
  day: number;
  start: number;
  span: number;
  kind: 'Lecture' | 'Lab' | 'Tutorial';
  subject: string;
  title?: string;
  code: string;
  teacher: string;
  room: string;
  batch?: Batch;
};

export const periodStarts = [615, 660, 705, 795, 840, 885, 930];
export const PERIOD_LEN = 45;

const T = {
  AK: 'Prof. Ajay Kumar',
  SG: 'Dr. Subhash Gautam',
  AS: 'Prof. Amit Sahu',
  DT: 'Prof. Divya Tiwari',
  MS: 'Dr. Madhulika Shukla',
  AT: 'Prof. Abhishek Tiwari',
  JJ: 'Prof. Jayesh Jain',
  JUHI: 'Prof. Juhi Jain',
};

const L = (day: number, start: number, subject: string, code: string, teacher: string, o: Partial<ClassItem> = {}): ClassItem =>
  ({ day, start, span: 1, kind: 'Lecture', subject, code, teacher, room: '209', ...o });

// W.E.F. 7/12/2026 - Sem I, CSDS-I, Room 209
export const schedule: ClassItem[] = [
  // Monday
  L(1, 1, 'Civil', 'BT-204', T.AK),
  L(1, 2, 'PFPS', 'BT-205', T.AS),
  L(1, 3, 'TG', '', T.JJ, { batch: 'B', title: 'Tutor Guardian (TG)' }),
  L(1, 3, 'Library', '', T.DT, { batch: 'A', title: 'Library' }),
  L(1, 4, 'Physics', 'BT-201', T.DT),
  L(1, 5, 'Mechanical', 'BT-204', T.SG),
  L(1, 6, 'Maths', 'BT-102', T.MS),
  L(1, 7, 'BME', 'BT-203', T.AT),
  // Tuesday
  L(2, 1, 'Physics', 'BT-201', T.DT),
  L(2, 2, 'PFPS', 'BT-205', T.AS),
  L(2, 3, 'Maths', 'BT-102', T.MS),
  L(2, 4, 'PFPS', 'BT-205', T.AS),
  L(2, 5, 'BME', 'BT-203', T.AT),
  L(2, 6, 'Maths', 'BT-102', T.MS),
  L(2, 7, 'Mechanical', 'BT-204', T.SG),
  // Wednesday
  L(3, 1, 'Maths', 'BT-102', T.MS),
  L(3, 2, 'BME', 'BT-203', T.AT),
  L(3, 3, 'TG', '', T.DT, { batch: 'A', title: 'Tutor Guardian (TG)' }),
  L(3, 3, 'Library', '', T.JJ, { batch: 'B', title: 'Library' }),
  L(3, 4, 'Physics', 'BT-201', T.DT),
  L(3, 5, 'Civil', 'BT-204', T.AK),
  L(3, 6, 'PFPS', 'BT-205', T.AS),
  L(3, 7, 'BME', 'BT-203', T.AT),
  // Thursday
  L(4, 1, 'Civil', 'BT-204', T.AK),
  L(4, 2, 'BME', 'BT-203', T.AT),
  L(4, 3, 'Maths', 'BT-102', T.MS),
  L(4, 4, 'BME', 'BT-203', T.AT),
  L(4, 5, 'PFPS', 'BT-205', T.AS),
  L(4, 6, 'Physics', 'BT-201', T.DT),
  L(4, 7, 'Physics', 'BT-201', T.DT),
  // Friday
  L(5, 1, 'BME', 'BT-203', T.AT),
  L(5, 2, 'PFPS', 'BT-205', T.AS),
  L(5, 3, 'Maths', 'BT-102', T.MS),
  L(5, 4, 'Physics', 'BT-201', T.DT),
  L(5, 5, 'Mechanical', 'BT-204', T.SG),
  L(5, 6, 'Maths', 'BT-102', T.MS),
  L(5, 7, 'Civil', 'BT-204', T.AK),
  // Saturday
  L(6, 1, 'Workshop', 'BT-206', T.JUHI, { span: 3, room: 'CPL1' }),
  L(6, 4, 'Civil', 'BT-204', T.AK),
  L(6, 5, 'Physics', 'BT-201', T.DT),
  L(6, 6, 'Micro Project', 'BT-107', T.JJ, { span: 2, room: 'CL-8', title: 'Micro Project-1' }),
];
