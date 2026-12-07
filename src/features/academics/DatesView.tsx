import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../theme/colors';
import { events, status, range, label, typeColor } from '../../constants/calendar';

export default function DatesView() {
  const nav = useNavigation<any>();
  const now = new Date();
  const rows = events.map((e) => ({ e, st: status(e, now) }));
  const ongoing = rows.filter((r) => r.st.state === 'ongoing');
  const upcoming = rows.filter((r) => r.st.state === 'upcoming');
  const done = rows.filter((r) => r.st.state === 'done').reverse();

  const group = (title: string, list: typeof rows, dim = false) =>
    list.length === 0 ? null : (
      <View style={{ marginBottom: 12 }}>
        <Text style={styles.group}>{title}</Text>
        {list.map(({ e }) => (
          <View key={e.title + e.start} style={[styles.card, dim && { opacity: 0.5 }]}>
            <View style={[styles.bar, { backgroundColor: typeColor[e.type] }]} />
            <View style={{ flex: 1, paddingLeft: 6 }}>
              <Text style={styles.title}>{e.title}</Text>
              <Text style={styles.date}>{range(e)}</Text>
            </View>
            <View style={[styles.chip, { backgroundColor: typeColor[e.type] + '26' }]}>
              <Text style={{ color: typeColor[e.type], fontSize: 12, fontWeight: '800' }}>{label(e, now)}</Text>
            </View>
          </View>
        ))}
      </View>
    );

  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 6, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
      <TouchableOpacity activeOpacity={0.85} style={styles.planBanner} onPress={() => nav.navigate('More', { open: 'examplan' })}>
        <View style={styles.planIcon}><Ionicons name="calendar-number" size={20} color="#FF5252" /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.planTitle}>Exam Study Plan Builder</Text>
          <Text style={styles.planSub}>Day-by-day prep schedule for upcoming exams</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
      </TouchableOpacity>
      {group('ONGOING', ongoing)}
      {group('UPCOMING', upcoming)}
      {group('COMPLETED', done, true)}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  group: { color: colors.textDim, fontSize: 12, fontWeight: '800', letterSpacing: 1.3, marginBottom: 8 },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14, marginBottom: 10, overflow: 'hidden' },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  title: { color: colors.text, fontSize: 15, fontWeight: '700' },
  date: { color: colors.textDim, fontSize: 12, marginTop: 3 },
  chip: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5, marginLeft: 8 },
  planBanner: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14, marginBottom: 14 },
  planIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#FF525226', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  planTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  planSub: { color: colors.textDim, fontSize: 12, marginTop: 2 },
});
