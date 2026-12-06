import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { Batch } from '../constants/timetable';
import { classesFor, nextClass, startMin, endMin, fmt, dur, titleOf, subjectColor, subjectIcon } from '../utils/schedule';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function TodayCard() {
  const [batch, setBatch] = useState<Batch>('A');
  const [now, setNow] = useState(new Date());

  useFocusEffect(
    useCallback(() => {
      AsyncStorage.getItem('batch_v1').then((b) => { if (b === 'A' || b === 'B') setBatch(b); }).catch(() => {});
      setNow(new Date());
      const id = setInterval(() => setNow(new Date()), 30000);
      return () => clearInterval(id);
    }, [])
  );

  const nowMin = now.getHours() * 60 + now.getMinutes();
  const today = classesFor(now.getDay(), batch);
  const nxt = nextClass(batch, now);

  let when = '';
  if (nxt) {
    if (nxt.offset === 0) when = nxt.ongoing ? 'Ends in ' + dur(endMin(nxt.item) - nowMin) : 'Starts in ' + dur(startMin(nxt.item) - nowMin);
    else if (nxt.offset === 1) when = 'Tomorrow, ' + fmt(startMin(nxt.item));
    else when = DAYS[nxt.day] + ', ' + fmt(startMin(nxt.item));
  }

  return (
    <View>
      <Text style={s.h}>{nxt && nxt.ongoing ? 'Class now' : 'Next class'}</Text>
      {nxt && (
        <View style={[s.next, { borderColor: subjectColor(nxt.item.subject) }]}>
          <View style={[s.icon, { backgroundColor: subjectColor(nxt.item.subject) + '26' }]}>
            <Ionicons name={subjectIcon(nxt.item.subject) as any} size={26} color={subjectColor(nxt.item.subject)} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.nTitle}>{titleOf(nxt.item)}</Text>
            <Text style={s.nSub}>{fmt(startMin(nxt.item))} - {fmt(endMin(nxt.item))}  |  Room {nxt.item.room}</Text>
            <Text style={s.nSub}>{nxt.item.teacher}</Text>
          </View>
          <Text style={[s.when, { color: subjectColor(nxt.item.subject) }]}>{when}</Text>
        </View>
      )}

      <Text style={[s.h, { marginTop: 20 }]}>Today, {DAYS[now.getDay()]}</Text>
      {today.length === 0 ? (
        <View style={s.empty}>
          <Ionicons name="happy-outline" size={26} color={colors.textDim} />
          <Text style={s.emptyText}>No classes today</Text>
        </View>
      ) : (
        <View style={s.list}>
          {today.map((c, i) => {
            const over = endMin(c) <= nowMin;
            const live = startMin(c) <= nowMin && endMin(c) > nowMin;
            return (
              <View key={c.start + '-' + (c.batch || 'all')} style={[s.row, i > 0 && { borderTopWidth: 1, borderTopColor: colors.border }, over && { opacity: 0.4 }]}>
                <View style={[s.dot, { backgroundColor: live ? '#00E676' : subjectColor(c.subject) }]} />
                <Text style={s.rTime}>{fmt(startMin(c))}</Text>
                <Text style={s.rTitle}>{titleOf(c)}</Text>
                {live && <Text style={s.live}>LIVE</Text>}
                {over && <Ionicons name="checkmark" size={16} color={colors.textDim} />}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  h: { color: colors.text, fontSize: 18, fontWeight: '700', marginBottom: 10 },
  next: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 18, borderWidth: 1.5, padding: 14 },
  icon: { width: 50, height: 50, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  nTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
  nSub: { color: colors.textDim, fontSize: 12, marginTop: 2 },
  when: { fontSize: 12, fontWeight: '800', marginLeft: 8, maxWidth: 90, textAlign: 'right' },
  list: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 10 },
  rTime: { color: colors.textDim, fontSize: 12, width: 72 },
  rTitle: { color: colors.text, fontSize: 15, fontWeight: '600', flex: 1 },
  live: { color: '#00E676', fontSize: 11, fontWeight: '800' },
  empty: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 22, alignItems: 'center' },
  emptyText: { color: colors.textDim, marginTop: 8, fontSize: 14 },
});
