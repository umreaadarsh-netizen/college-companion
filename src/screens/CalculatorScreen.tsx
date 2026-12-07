import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Modal, FlatList, ScrollView, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import { evaluate } from 'mathjs';
import { colors } from '../theme/colors';
import {
  UNIT_CATEGORIES, MatrixOp, MatrixResult, computeMatrixOp, convertUnit, formatConverted,
} from '../utils/engineeringCalc';

const MUL = '\u00D7';
const DIV = '\u00F7';
const MINUS = '\u2212';
const PI = '\u03C0';
const SQRT = '\u221A';
const DEL = '\u232B';

type Kind = 'n' | 'o' | 'f' | 'c' | 'x';
type Key = { l: string; v: string; t: Kind };
type Mode = 'sci' | 'matrix' | 'units';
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

function makeIdentity(size: 2 | 3): string[][] {
  return Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (_, c) => (r === c ? '1' : '0'))
  );
}

export default function CalculatorScreen() {
  const nav = useNavigation<any>();
  const [mode, setMode] = useState<Mode>('sci');

  // Scientific state
  const [expr, setExpr] = useState('');
  const [deg, setDeg] = useState(true);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(false);
  const [history, setHistory] = useState<Item[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [copiedSci, setCopiedSci] = useState(false);

  // Matrix state
  const [matSize, setMatSize] = useState<2 | 3>(3);
  const [matGrid, setMatGrid] = useState<string[][]>(() => [
    ['1', '2', '0'],
    ['0', '1', '1'],
    ['2', '0', '1'],
  ]);
  const [matRes, setMatRes] = useState<MatrixResult | null>(null);

  // Unit converter state
  const [catId, setCatId] = useState('force');
  const [fromUnit, setFromUnit] = useState('kN');
  const [toUnit, setToUnit] = useState('N');
  const [unitVal, setUnitVal] = useState('1');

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

  async function copySci() {
    const val = preview || expr;
    if (!val) return;
    try {
      await Clipboard.setStringAsync(val);
      setCopiedSci(true);
      setTimeout(() => setCopiedSci(false), 1200);
    } catch {}
  }

  function switchSize(size: 2 | 3) {
    setMatSize(size);
    setMatGrid(makeIdentity(size));
    setMatRes(null);
  }

  function updateCell(r: number, c: number, val: string) {
    setMatGrid((cur) => cur.map((row, ri) => (ri === r ? row.map((cell, ci) => (ci === c ? val : cell)) : row)));
  }

  function runMat(op: MatrixOp) {
    setMatRes(computeMatrixOp(matGrid, op));
  }

  const activeCat = UNIT_CATEGORIES.find((c) => c.id === catId) || UNIT_CATEGORIES[0];
  function pickCategory(id: string) {
    const nextCat = UNIT_CATEGORIES.find((c) => c.id === id) || UNIT_CATEGORIES[0];
    setCatId(id);
    setFromUnit(nextCat.units[0].id);
    setToUnit(nextCat.units[Math.min(1, nextCat.units.length - 1)].id);
  }

  const parsedInput = parseFloat(unitVal);
  const convertedVal = convertUnit(catId, parsedInput, fromUnit, toUnit);

  function renderKey(key: Key, big: boolean) {
    const isEq = key.v === '=';
    const bg = isEq ? colors.accent : key.t === 'o' ? '#1D2B4A' : key.t === 'x' ? '#2A1F2E' : key.t === 'n' ? colors.surface : colors.card;
    const fg = isEq ? '#fff' : key.t === 'o' ? colors.accent : key.v === 'AC' ? colors.danger : key.t === 'n' ? colors.text : '#9DB8FF';
    return (
      <TouchableOpacity
        key={key.l}
        activeOpacity={0.6}
        onPress={() => press(key)}
        style={[styles.key, { backgroundColor: bg, height: big ? 58 : 42 }]}
      >
        <Text style={{ color: fg, fontSize: big ? 23 : 15, fontWeight: '600' }}>{key.l}</Text>
      </TouchableOpacity>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
      <View style={styles.top}>
        <TouchableOpacity onPress={() => nav.navigate('Home')} style={styles.iconBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>Calculator</Text>
        {mode === 'sci' && (
          <>
            <TouchableOpacity onPress={() => setDeg(!deg)} style={styles.pill}>
              <Text style={styles.pillText}>{deg ? 'DEG' : 'RAD'}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setShowHistory(true)} style={styles.iconBtn}>
              <Ionicons name="time-outline" size={22} color={colors.text} />
            </TouchableOpacity>
          </>
        )}
      </View>

      <View style={styles.modeBar}>
        {([
          { id: 'sci', label: 'Scientific' },
          { id: 'matrix', label: 'Matrix' },
          { id: 'units', label: 'Units' },
        ] as const).map((m) => (
          <TouchableOpacity
            key={m.id}
            onPress={() => setMode(m.id)}
            style={[styles.modeTab, mode === m.id && { backgroundColor: colors.accent }]}
          >
            <Text style={[styles.modeText, mode === m.id && { color: '#fff' }]}>{m.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {mode === 'sci' && (
        <View style={{ flex: 1 }}>
          <TouchableOpacity activeOpacity={0.85} onPress={copySci} style={styles.display}>
            <View style={styles.copyHint}>
              <Ionicons name={copiedSci ? 'checkmark' : 'copy-outline'} size={13} color={copiedSci ? colors.success : colors.textDim} />
              <Text style={[styles.copyHintTxt, copiedSci && { color: colors.success }]}>{copiedSci ? 'Copied' : 'Tap to copy'}</Text>
            </View>
            <Text style={[styles.expr, { fontSize: expr.length > 18 ? 26 : 38 }]} numberOfLines={3} adjustsFontSizeToFit>
              {expr || '0'}
            </Text>
            <Text style={[styles.preview, error && { color: colors.danger }]}>{error ? 'Invalid expression' : preview ? '= ' + preview : ' '}</Text>
          </TouchableOpacity>

          <View style={styles.pad}>
            {sci.map((row, i) => (<View key={'s' + i} style={styles.row}>{row.map((x) => renderKey(x, false))}</View>))}
            <View style={{ height: 6 }} />
            {main.map((row, i) => (<View key={'m' + i} style={styles.row}>{row.map((x) => renderKey(x, true))}</View>))}
          </View>
        </View>
      )}

      {mode === 'matrix' && (
        <ScrollView contentContainerStyle={styles.subWrap} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.rowBetween}>
            <View style={{ flexDirection: 'row' }}>
              {([2, 3] as const).map((sz) => (
                <TouchableOpacity key={sz} onPress={() => switchSize(sz)} style={[styles.smChip, matSize === sz && styles.smChipActive]}>
                  <Text style={[styles.smChipTxt, matSize === sz && { color: '#fff' }]}>{sz}×{sz}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={{ flexDirection: 'row' }}>
              <TouchableOpacity onPress={() => { setMatGrid(makeIdentity(matSize)); setMatRes(null); }} style={styles.smChip}>
                <Text style={styles.smChipTxt}>Identity</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => { setMatGrid(Array.from({ length: matSize }, () => Array(matSize).fill('0'))); setMatRes(null); }} style={[styles.smChip, { marginRight: 0 }]}>
                <Text style={styles.smChipTxt}>Zero</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.matCard}>
            <Text style={styles.groupLabel}>MATRIX A ({matSize}×{matSize})</Text>
            {matGrid.map((row, r) => (
              <View key={r} style={styles.matRow}>
                {row.map((cell, c) => (
                  <TextInput
                    key={r + '-' + c}
                    style={styles.matCell}
                    value={cell}
                    onChangeText={(t) => updateCell(r, c, t)}
                    keyboardType="numbers-and-punctuation"
                    selectTextOnFocus
                    placeholder="0"
                    placeholderTextColor={colors.textDim}
                  />
                ))}
              </View>
            ))}
          </View>

          <View style={styles.opRow}>
            {([
              { op: 'det', label: 'det(A)' },
              { op: 'inv', label: 'A⁻¹' },
              { op: 'transpose', label: 'Aᵀ' },
              { op: 'trace', label: 'tr(A)' },
            ] as const).map((btn) => (
              <TouchableOpacity key={btn.op} style={styles.opBtn} onPress={() => runMat(btn.op)}>
                <Text style={styles.opBtnTxt}>{btn.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {matRes && (
            <View style={[styles.resCard, matRes.kind === 'error' && { borderColor: '#FF525266', backgroundColor: '#2A1518' }]}>
              {matRes.kind === 'error' ? (
                <Text style={{ color: '#FFB4B4', fontSize: 14, lineHeight: 20 }}>{matRes.message}</Text>
              ) : matRes.kind === 'scalar' ? (
                <>
                  <Text style={styles.groupLabel}>{matRes.label}</Text>
                  <Text style={styles.resBig}>{matRes.value}</Text>
                </>
              ) : (
                <>
                  <Text style={styles.groupLabel}>{matRes.label}</Text>
                  {matRes.rows.map((r, ri) => (
                    <View key={ri} style={styles.matResRow}>
                      {r.map((val, ci) => (
                        <View key={ci} style={styles.matResCell}>
                          <Text style={styles.matResTxt}>{val}</Text>
                        </View>
                      ))}
                    </View>
                  ))}
                </>
              )}
            </View>
          )}
        </ScrollView>
      )}

      {mode === 'units' && (
        <ScrollView contentContainerStyle={styles.subWrap} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={styles.groupLabel}>QUANTITY</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
            {UNIT_CATEGORIES.map((c) => (
              <TouchableOpacity key={c.id} onPress={() => pickCategory(c.id)} style={[styles.smChip, catId === c.id && styles.smChipActive]}>
                <Text style={[styles.smChipTxt, catId === c.id && { color: '#fff' }]}>{c.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <View style={styles.matCard}>
            <Text style={styles.groupLabel}>VALUE ({fromUnit})</Text>
            <TextInput
              style={styles.unitInput}
              value={unitVal}
              onChangeText={setUnitVal}
              keyboardType="numbers-and-punctuation"
              placeholder="Enter value"
              placeholderTextColor={colors.textDim}
            />

            <Text style={[styles.groupLabel, { marginTop: 14 }]}>FROM</Text>
            <View style={styles.unitGrid}>
              {activeCat.units.map((u) => (
                <TouchableOpacity key={u.id} onPress={() => setFromUnit(u.id)} style={[styles.smChip, fromUnit === u.id && styles.smChipActive]}>
                  <Text style={[styles.smChipTxt, fromUnit === u.id && { color: '#fff' }]}>{u.id}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={{ alignItems: 'center', marginVertical: 4 }}>
              <TouchableOpacity style={styles.swapBtn} onPress={() => { setFromUnit(toUnit); setToUnit(fromUnit); }}>
                <Ionicons name="swap-vertical" size={18} color={colors.accent} />
                <Text style={styles.swapTxt}>Swap units</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.groupLabel}>TO</Text>
            <View style={styles.unitGrid}>
              {activeCat.units.map((u) => (
                <TouchableOpacity key={u.id} onPress={() => setToUnit(u.id)} style={[styles.smChip, toUnit === u.id && { backgroundColor: colors.purple, borderColor: colors.purple }]}>
                  <Text style={[styles.smChipTxt, toUnit === u.id && { color: '#fff' }]}>{u.id}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View style={styles.resCard}>
            <Text style={styles.groupLabel}>RESULT</Text>
            <Text style={styles.resBig}>{formatConverted(convertedVal)} {toUnit}</Text>
            <Text style={styles.convAllLabel}>ALL EQUIVALENTS</Text>
            {activeCat.units.map((u) => (
              <View key={u.id} style={styles.convRow}>
                <Text style={styles.convUnit}>{u.id}</Text>
                <Text style={styles.convVal}>{formatConverted(convertUnit(catId, parsedInput, fromUnit, u.id))}</Text>
              </View>
            ))}
          </View>
        </ScrollView>
      )}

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
  title: { flex: 1, color: colors.text, fontSize: 18, fontWeight: '800', marginLeft: 6 },
  pill: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.accent, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 5, marginRight: 8 },
  pillText: { color: colors.accent, fontWeight: '800', fontSize: 13 },
  modeBar: { flexDirection: 'row', marginHorizontal: 16, marginTop: 8, marginBottom: 6, backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 4 },
  modeTab: { flex: 1, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  modeText: { color: colors.textDim, fontSize: 13, fontWeight: '800' },
  display: { flex: 1, justifyContent: 'flex-end', alignItems: 'flex-end', marginHorizontal: 14, marginVertical: 6, padding: 16, backgroundColor: colors.card, borderRadius: 20, borderWidth: 1, borderColor: colors.border },
  copyHint: { position: 'absolute', top: 12, left: 14, flexDirection: 'row', alignItems: 'center' },
  copyHintTxt: { color: colors.textDim, fontSize: 11, fontWeight: '600', marginLeft: 4 },
  expr: { color: colors.text, fontWeight: '300', textAlign: 'right' },
  preview: { color: colors.textDim, fontSize: 22, marginTop: 6, textAlign: 'right' },
  pad: { paddingHorizontal: 10, paddingBottom: 10 },
  row: { flexDirection: 'row', marginBottom: 6 },
  key: { flex: 1, marginHorizontal: 3, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  subWrap: { padding: 16, paddingBottom: 40 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  smChip: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 7, marginRight: 8, marginBottom: 6 },
  smChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  smChipTxt: { color: colors.text, fontSize: 12, fontWeight: '700' },
  groupLabel: { color: colors.textDim, fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginBottom: 8 },
  matCard: { backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 14, marginBottom: 14 },
  matRow: { flexDirection: 'row', marginBottom: 8 },
  matCell: { flex: 1, height: 48, backgroundColor: colors.surface, color: colors.text, borderRadius: 12, textAlign: 'center', fontSize: 16, fontWeight: '700', marginHorizontal: 4 },
  opRow: { flexDirection: 'row', marginBottom: 14 },
  opBtn: { flex: 1, height: 46, backgroundColor: colors.purple, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginHorizontal: 4 },
  opBtnTxt: { color: '#fff', fontSize: 14, fontWeight: '800' },
  resCard: { backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 16 },
  resBig: { color: colors.success, fontSize: 28, fontWeight: '800' },
  matResRow: { flexDirection: 'row', marginTop: 6 },
  matResCell: { flex: 1, backgroundColor: colors.surface, borderRadius: 10, paddingVertical: 10, alignItems: 'center', marginHorizontal: 4 },
  matResTxt: { color: colors.text, fontSize: 15, fontWeight: '700' },
  unitInput: { backgroundColor: colors.surface, color: colors.text, borderRadius: 12, height: 48, paddingHorizontal: 14, fontSize: 20, fontWeight: '700' },
  unitGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  swapBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8 },
  swapTxt: { color: colors.accent, fontSize: 12, fontWeight: '800', marginLeft: 6 },
  convAllLabel: { color: colors.textDim, fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginTop: 14, marginBottom: 6 },
  convRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.border },
  convUnit: { color: colors.textDim, fontSize: 13, fontWeight: '700' },
  convVal: { color: colors.text, fontSize: 14, fontWeight: '700' },
  modalWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  modal: { backgroundColor: colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '70%', padding: 20 },
  modalHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  modalTitle: { flex: 1, color: colors.text, fontSize: 20, fontWeight: '700' },
  clear: { color: colors.danger, fontWeight: '600' },
  emptyH: { color: colors.textDim, textAlign: 'center', marginVertical: 30 },
  hItem: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border },
  hExpr: { color: colors.textDim, fontSize: 15, textAlign: 'right' },
  hRes: { color: colors.text, fontSize: 22, fontWeight: '600', textAlign: 'right', marginTop: 2 },
});
