import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { evaluate } from 'mathjs';
import { colors } from '../theme/colors';

const MUL = '\u00D7';
const DIV = '\u00F7';
const MINUS = '\u2212';
const PI = '\u03C0';
const SQRT = '\u221A';
const DEL = '\u232B';

type Kind = 'n' | 'o' | 'f' | 'c' | 'x';
type Key = { l: string; v: string; t: Kind };
const k = (l: string, v: string = l, t: Kind = 'n'): Key => ({ l, v, t });

const sci: Key[][] = [
  [k('sin', 'sin(', 'f'), k('cos', 'cos(', 'f'), k('tan', 'tan(', 'f'), k('ln', 'ln(', 'f'), k('log', 'log(', 'f')],
  [k('sin\u207B\u00B9', 'asin(', 'f'), k('cos\u207B\u00B9', 'acos(', 'f'), k('tan\u207B\u00B9', 'atan(', 'f'), k('e', 'e', 'c'), k(PI, PI, 'c')],
  [k(SQRT, SQRT + '(', 'f'), k('x\u00B2', '^2', 'o'), k('x\u02B8', '^', 'o'), k('n!', '!', 'o'), k('%', '%', 'o')],
];

const main: Key[][] = [
  [k('AC', 'AC', 'x'), k('(', '(', 'f'), k(')', ')', 'o'), k(DEL, 'DEL', 'x')],
  [k('7'), k('8'), k('9'), k(DIV, DIV, 'o')],
  [k('4'), k('5'), k('6'), k(MUL, MUL, 'o')],
  [k('1'), k('2'), k('3'), k(MINUS, MINUS, 'o')],
  [k('0'), k('.'), k('=', '=', 'x'), k('+', '+', 'o')],
];

function prepare(expr: string) {
  let s = expr
    .split(MUL).join('*')
    .split(DIV).join('/')
    .split(MINUS).join('-')
    .split(PI).join('pi')
    .split(SQRT).join('sqrt')
    .split('%').join('/100');
  s = s.replace(/log\(/g, 'log10(').replace(/ln\(/g, 'log(');
  const open = (s.match(/\(/g) || []).length;
  const close = (s.match(/\)/g) || []).length;
  if (open > close) s += ')'.repeat(open - close);
  return s;
}

function calc(expr: string, deg: boolean): string | null {
  if (!expr.trim()) return null;
  const a = (x: number) => (deg ? (x * Math.PI) / 180 : x);
  const b = (x: number) => (deg ? (x * 180) / Math.PI : x);
  const scope = {
    sin: (x: number) => Math.sin(a(x)),
    cos: (x: number) => Math.cos(a(x)),
    tan: (x: number) => Math.tan(a(x)),
    asin: (x: number) => b(Math.asin(x)),
    acos: (x: number) => b(Math.acos(x)),
    atan: (x: number) => b(Math.atan(x)),
  };
  try {
    const v = evaluate(prepare(expr), scope);
    if (typeof v !== 'number' || !isFinite(v)) return null;
    if (Math.abs(v) < 1e-12) return '0';
    return String(parseFloat(v.toPrecision(12)));
  } catch {
    return null;
  }
}

type Item = { expr: string; result: string };

export default function CalculatorScreen() {
  const nav = useNavigation<any>();
  const [expr, setExpr] = useState('');
  const [deg, setDeg] = useState(true);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(false);
  const [history, setHistory] = useState<Item[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem('calc_history').then((d) => d && setHistory(JSON.parse(d))).catch(() => {});
  }, []);

  const saveHistory = (h: Item[]) => {
    setHistory(h);
    AsyncStorage.setItem('calc_history', JSON.stringify(h)).catch(() => {});
  };

  const preview = useMemo(() => {
    if (done || !expr) return '';
    return calc(expr, deg) ?? '';
  }, [expr, deg, done]);

  function press(key: Key) {
    setError(false);
    if (key.v === 'AC') { setExpr(''); setDone(false); return; }
    if (key.v === 'DEL') {
      if (done) { setExpr(''); setDone(false); return; }
      setExpr((e) => e.replace(/(asin\(|acos\(|atan\(|sin\(|cos\(|tan\(|log\(|ln\(|.)$/, ''));
      return;
    }
    if (key.v === '=') {
      const r = calc(expr, deg);
      if (r === null) { if (expr) setError(true); return; }
      saveHistory([{ expr, result: r }, ...history].slice(0, 50));
      setExpr(r);
      setDone(true);
      return;
    }
    if (done) {
      setDone(false);
      if (key.t === 'o') { setExpr((e) => e + key.v); return; }
      setExpr(key.v);
      return;
    }
    setExpr((e) => e + key.v);
  }

  function renderKey(key: Key, big: boolean) {
    const isEq = key.v === '=';
    const bg = isEq ? colors.accent : key.t === 'o' ? '#1D2B4A' : key.t === 'x' ? '#2A1F2E' : key.t === 'n' ? '#1E1E2A' : colors.card;
    const fg = isEq ? '#fff' : key.t === 'o' ? colors.accent : key.v === 'AC' ? '#FF5252' : key.t === 'n' ? colors.text : '#9DB8FF';
    return (
      <TouchableOpacity
        key={key.l}
        activeOpacity={0.6}
        onPress={() => press(key)}
        style={[styles.key, { backgroundColor: bg, height: big ? 60 : 44 }]}
      >
        <Text style={{ color: fg, fontSize: big ? 24 : 15, fontWeight: '600' }}>{key.l}</Text>
      </TouchableOpacity>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.top}>
        <TouchableOpacity onPress={() => nav.navigate('Home')} style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>Calculator</Text>
        <TouchableOpacity onPress={() => setDeg(!deg)} style={styles.pill}>
          <Text style={styles.pillText}>{deg ? 'DEG' : 'RAD'}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setShowHistory(true)} style={styles.iconBtn}>
          <Ionicons name="time-outline" size={22} color={colors.text} />
        </TouchableOpacity>
      </View>

      <View style={styles.display}>
        <Text style={[styles.expr, { fontSize: expr.length > 18 ? 26 : 38 }]} numberOfLines={3} adjustsFontSizeToFit>
          {expr || '0'}
        </Text>
        <Text style={[styles.preview, error && { color: '#FF5252' }]}>{error ? 'Invalid expression' : preview ? '= ' + preview : ' '}</Text>
      </View>

      <View style={styles.pad}>
        {sci.map((row, i) => (<View key={'s' + i} style={styles.row}>{row.map((x) => renderKey(x, false))}</View>))}
        <View style={{ height: 6 }} />
        {main.map((row, i) => (<View key={'m' + i} style={styles.row}>{row.map((x) => renderKey(x, true))}</View>))}
      </View>

      <Modal visible={showHistory} animationType="slide" transparent onRequestClose={() => setShowHistory(false)}>
        <View style={styles.modalWrap}>
          <View style={styles.modal}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>History</Text>
              <TouchableOpacity onPress={() => saveHistory([])}><Text style={styles.clear}>Clear</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => setShowHistory(false)} style={{ marginLeft: 16 }}>
                <Ionicons name="close" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={history}
              keyExtractor={(_, i) => String(i)}
              ListEmptyComponent={<Text style={styles.emptyH}>No calculations yet</Text>}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.hItem}
                  onPress={() => { setExpr(item.result); setDone(true); setShowHistory(false); }}
                >
                  <Text style={styles.hExpr}>{item.expr}</Text>
                  <Text style={styles.hRes}>= {item.result}</Text>
                </TouchableOpacity>
              )}
            />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingTop: 6 },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: colors.text, fontSize: 18, fontWeight: '700', marginLeft: 6 },
  pill: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.accent, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 5, marginRight: 8 },
  pillText: { color: colors.accent, fontWeight: '800', fontSize: 13 },
  display: { flex: 1, justifyContent: 'flex-end', alignItems: 'flex-end', paddingHorizontal: 20, paddingBottom: 14 },
  expr: { color: colors.text, fontWeight: '300', textAlign: 'right' },
  preview: { color: colors.textDim, fontSize: 22, marginTop: 6, textAlign: 'right' },
  pad: { paddingHorizontal: 10, paddingBottom: 10 },
  row: { flexDirection: 'row', marginBottom: 6 },
  key: { flex: 1, marginHorizontal: 3, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  modalWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  modal: { backgroundColor: colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '70%', padding: 20 },
  modalHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  modalTitle: { flex: 1, color: colors.text, fontSize: 20, fontWeight: '700' },
  clear: { color: '#FF5252', fontWeight: '600' },
  emptyH: { color: colors.textDim, textAlign: 'center', marginVertical: 30 },
  hItem: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  hExpr: { color: colors.textDim, fontSize: 15, textAlign: 'right' },
  hRes: { color: colors.text, fontSize: 22, fontWeight: '600', textAlign: 'right', marginTop: 2 },
});
