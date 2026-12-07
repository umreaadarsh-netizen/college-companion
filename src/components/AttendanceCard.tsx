import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { subjects } from '../constants/subjects';
import { Batch, ClassItem } from '../constants/timetable';
import { classesFor, startMin, titleOf, subjectColor } from '../utils/schedule';
import { Data, Marks, Hist, TARGET, loadAtt, saveAtt, loadMarks, saveMarks, loadHist, saveHist, dateKey, info } from '../utils/attendance';

const classKey = (c: ClassItem) => c.day + '-' + c.start + '-' + (c.batch || 'all');

export default function AttendanceCard() {
  const [data, setData] = useState<Data>({});
  const [marks, setMarks] = useState<Marks>({});
  const [hist, setHist] = useState<Hist>({});
  const [batch, setBatch] = useState<Batch>('A');
  const [now, setNow] = useState(new Date());

  useFocusEffect(
    useCallback(() => {
      AsyncStorage.getItem('batch_v1').then((b) => { if (b === 'A' || b === 'B') setBatch(b); }).catch(() => {});
      loadAtt().then(setData);
      loadMarks().then(setMarks);
      loadHist().then(setHist);
      setNow(new Date());
      const id = setInterval(() => setNow(new Date()), 60000);
      return () => clearInterval(id);
    }, [])
  );

  const dk = dateKey(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const names: string[] = subjects.map((x) => x.name);

  // classes today that already started and count towards attendance
  const today = classesFor(now.getDay(), batch).filter((c) => names.includes(c.subject) && startMin(c) <= nowMin);

  function mark(c: ClassItem, type: 'P' | 'A') {
    const key = classKey(c);
    const cur = marks[dk] && marks[dk][key];
    const old = data[c.subject] || { a: 0, t: 0, log: [] };
    const rec = { a: old.a, t: old.t, log: old.log.slice() };

    if (cur) {
      rec.t -= 1;
      if (cur === 'P') rec.a -= 1;
      const i = rec.log.lastIndexOf(cur);
      if (i >= 0) rec.log.splice(i, 1);
    }

    const day = Object.assign({}, marks[dk] || {});
    if (cur === type) {
      delete day[key]; // tapping the same button again undoes it
    } else {
      rec.t += 1;
      if (type === 'P') rec.a += 1;
      rec.log.push(type);
      day[key] = type;
    }

    const nextData = Object.assign({}, data, { [c.subject]: rec });
    const nextMarks: Marks = {};
    // keep only the last few days of marks
    Object.keys(marks).slice(-10).forEach((k) => { nextMarks[k] = marks[k]; });
    nextMarks[dk] = day;

    const nextHist: Hist = Object.assign({}, hist);
    const dayList = (nextHist[dk] || []).filter((e) => e.k !== key);
    if (cur !== type) dayList.push({ k: key, s: c.subject, t: type });
    if (dayList.length) nextHist[dk] = dayList; else delete nextHist[dk];
    setHist(nextHist);
    saveHist(nextHist);

    setData(nextData);
    setMarks(nextMarks);
    saveAtt(nextData);
    saveMarks(nextMarks);
  }

  // ----- alerts -----
  const rows = names.map((n) => ({ n, i: info(data[n]) }));
  const low = rows.filter((r) => r.i.state === 'low');
  const edge = rows.filter((r) => r.i.state === 'edge');
  const tracked = rows.filter((r) => r.i.state !== 'none');

  let alertBox: React.ReactNode;
  if (tracked.length === 0) {
    alertBox = (
      <View style={[s.box, { flexDirection: 'row', alignItems: 'center' }]}>
        <Ionicons name="information-circle-outline" size={22} color={colors.accent} />
        <Text style={s.plain}>Enter your attendance so far in Academics, then Attendance (tap the pencil on each subject).</Text>
      </View>
    );
  } else if (low.length === 0 && edge.length === 0) {
    const lowest = tracked.slice().sort((a, b) => (a.i.pct as number) - (b.i.pct as number))[0];
    alertBox = (
      <View style={[s.box, { borderColor: '#00E67655', flexDirection: 'row', alignItems: 'center' }]}>
        <Ionicons name="shield-checkmark" size={24} color="#00E676" />
        <Text style={[s.plain, { color: colors.text }]}>
          All subjects are above {TARGET}%. Lowest is {lowest.n} at {(lowest.i.pct as number).toFixed(0)}%.
        </Text>
      </View>
    );
  } else {
    alertBox = (
      <View style={[s.box, { borderColor: low.length ? '#FF525255' : '#FFC40055' }]}>
        {low.map((r) => (
          <View key={r.n} style={s.alertRow}>
            <Ionicons name="warning" size={18} color="#FF5252" />
            <Text style={s.alertText}>
              <Text style={{ fontWeight: '800' }}>{r.n} {(r.i.pct as number).toFixed(0)}%</Text>
              {'  '}attend the next {r.i.need} class{r.i.need > 1 ? 'es' : ''}
            </Text>
          </View>
        ))}
        {edge.map((r) => (
          <View key={r.n} style={s.alertRow}>
            <Ionicons name="alert-circle" size={18} color="#FFC400" />
            <Text style={s.alertText}>
              <Text style={{ fontWeight: '800' }}>{r.n} {(r.i.pct as number).toFixed(0)}%</Text>
              {'  '}on the edge, do not skip
            </Text>
          </View>
        ))}
      </View>
    );
  }

  return (
    <View style={{ marginBottom: 22 }}>
      <Text style={s.h}>Attendance</Text>
      {alertBox}

      {today.length > 0 && (
        <View style={[s.box, { marginTop: 10, paddingVertical: 6 }]}>
          <Text style={s.sub}>Mark today&apos;s classes</Text>
          {today.map((c, i) => {
            const cur = marks[dk] && marks[dk][classKey(c)];
            return (
              <View key={classKey(c)} style={[s.row, i > 0 && { borderTopWidth: 1, borderTopColor: colors.border }]}>
                <View style={[s.dot, { backgroundColor: subjectColor(c.subject) }]} />
                <Text style={s.cName} numberOfLines={1}>{titleOf(c)}</Text>
                <TouchableOpacity onPress={() => mark(c, 'P')} style={[s.pBtn, cur === 'P' && { backgroundColor: '#00E676' }]}>
                  <Ionicons name="checkmark" size={18} color={cur === 'P' ? '#04210F' : '#00E676'} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => mark(c, 'A')} style={[s.aBtn, cur === 'A' && { backgroundColor: '#FF5252' }]}>
                  <Ionicons name="close" size={18} color={cur === 'A' ? '#fff' : '#FF5252'} />
                </TouchableOpacity>
              </View>
            );
          })}
          <Text style={s.tip}>Tap again to undo. A lab counts as one class.</Text>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  h: { color: colors.text, fontSize: 18, fontWeight: '700', marginBottom: 10 },
  box: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14 },
  plain: { color: colors.textDim, fontSize: 13, lineHeight: 18, flex: 1, marginLeft: 10 },
  alertRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5 },
  alertText: { color: colors.text, fontSize: 14, marginLeft: 10, flex: 1 },
  sub: { color: colors.textDim, fontSize: 12, fontWeight: '800', letterSpacing: 1, marginTop: 6, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 10 },
  cName: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' },
  pBtn: { width: 40, height: 36, borderRadius: 10, borderWidth: 1, borderColor: '#00E67666', alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  aBtn: { width: 40, height: 36, borderRadius: 10, borderWidth: 1, borderColor: '#FF525266', alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  tip: { color: colors.textDim, fontSize: 11, marginTop: 4, marginBottom: 6, opacity: 0.8 },
});
