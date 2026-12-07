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
        <View style={s.logo}><Ionicons name="sparkles" size={22} color="#fff" /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.name}>CP9</Text>
          <Text style={s.sub}>Your AI assistant. Knows your classes & studies.</Text>
        </View>
        <Ionicons name="arrow-forward-circle" size={28} color="#B39DFF" />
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
  card: { backgroundColor: '#1A1530', borderRadius: 20, borderWidth: 1.5, borderColor: '#5B3FD466', padding: 14, marginBottom: 14 },
  top: { flexDirection: 'row', alignItems: 'center' },
  logo: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#6C4CF0', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  name: { color: colors.text, fontSize: 19, fontWeight: '900', letterSpacing: 0.8 },
  sub: { color: '#B8B0D9', fontSize: 12.5, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 12 },
  chip: { backgroundColor: '#2A2250', borderRadius: 12, paddingHorizontal: 11, paddingVertical: 7 },
  chipText: { color: '#D8CFFF', fontSize: 12, fontWeight: '700' },
});
