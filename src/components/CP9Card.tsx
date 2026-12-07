import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';

const CHIPS = [
  { l: 'Class now?', p: 'Which class is going on right now, and what is next?' },
  { l: 'Explain a topic', p: 'Explain this topic simply: ' },
  { l: 'Solve a problem', p: 'Help me solve this step by step: ' },
  { l: 'Check C code', p: 'Why is my C code not working?\n\n' },
];

export default function CP9Card() {
  const nav = useNavigation<any>();
  return (
    <View style={s.card}>
      <TouchableOpacity activeOpacity={0.85} style={s.top} onPress={() => nav.navigate('CP9')}>
        <View style={s.logo}><Ionicons name="sparkles" size={24} color="#fff" /></View>
        <View style={{ flex: 1 }}>
          <View style={s.nameRow}>
            <Text style={s.name}>CP9</Text>
            <View style={s.badge}>
              <View style={s.badgeDot} />
              <Text style={s.badgeText}>LIVE</Text>
            </View>
          </View>
          <Text style={s.sub}>Knows your classes, attendance & studies.</Text>
        </View>
        <View style={s.goBtn}>
          <Ionicons name="arrow-forward" size={18} color="#fff" />
        </View>
      </TouchableOpacity>
      <View style={s.chips}>
        {CHIPS.map((c) => (
          <TouchableOpacity
            key={c.l}
            style={s.chip}
            activeOpacity={0.8}
            onPress={() => nav.navigate('CP9', { prompt: c.p, stamp: Date.now() })}
          >
            <Text style={s.chipText}>{c.l}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: '#18132E',
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: '#5B3FD466',
    padding: 16,
    marginBottom: 16,
  },
  top: { flexDirection: 'row', alignItems: 'center' },
  logo: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: colors.purple,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center' },
  name: { color: colors.text, fontSize: 20, fontWeight: '900', letterSpacing: 0.8 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#251D4A',
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
    marginLeft: 8,
    borderWidth: 1,
    borderColor: '#6C4CF066',
  },
  badgeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.success, marginRight: 4 },
  badgeText: { color: '#D8CFFF', fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  sub: { color: '#B8B0D9', fontSize: 12.5, marginTop: 3 },
  goBtn: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: colors.purple,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 14 },
  chip: {
    backgroundColor: '#251E46',
    borderWidth: 1,
    borderColor: '#5B3FD444',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 7,
    marginRight: 8,
    marginBottom: 6,
  },
  chipText: { color: '#E2DCFF', fontSize: 12, fontWeight: '700' },
});
