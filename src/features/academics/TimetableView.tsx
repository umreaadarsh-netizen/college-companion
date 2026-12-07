import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, Modal, TextInput, Alert, ActivityIndicator,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { colors } from '../../theme/colors';
import { Batch, ClassItem } from '../../constants/timetable';
import { subjects } from '../../constants/subjects';
import {
  classesFor, startMin, endMin, fmt, titleOf, subjectColor, subjectIcon,
  getSchedule, loadCustomSchedule, saveCustomSchedule, resetCustomSchedule, hasCustomSchedule,
} from '../../utils/schedule';
import { rescheduleAll } from '../../utils/reminders';
import { ask, DEFAULT_GEMINI_MODEL, getKey, isProxyMode } from '../../utils/gemini';

const NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const KINDS: ClassItem['kind'][] = ['Lecture', 'Lab', 'Tutorial'];
const SET_KEY = 'cp9_settings_v1';

type EditSlot = {
  orig?: ClassItem;
  day: number;
  start: string;
  span: string;
  kind: ClassItem['kind'];
  subject: string;
  title: string;
  code: string;
  teacher: string;
  room: string;
  batch: 'all' | Batch;
};

function sanitizeScannedSchedule(raw: string): ClassItem[] {
  const m = raw.match(/\[[\s\S]*\]/);
  if (!m) throw new Error('Could not find a valid timetable array in the AI response.');
  const arr = JSON.parse(m[0]);
  if (!Array.isArray(arr) || arr.length === 0) throw new Error('No classes were extracted from the photo.');

  const valid: ClassItem[] = [];
  for (const row of arr) {
    const day = Number(row.day);
    const start = Number(row.start);
    const span = Math.max(1, Math.min(4, Number(row.span) || 1));
    const kind: ClassItem['kind'] = row.kind === 'Lab' || row.kind === 'Tutorial' ? row.kind : 'Lecture';
    const subject = typeof row.subject === 'string' ? row.subject.trim() : '';
    if (day < 1 || day > 6 || start < 1 || start > 7 || !subject) continue;
    const item: ClassItem = {
      day,
      start,
      span,
      kind,
      subject,
      code: typeof row.code === 'string' ? row.code.trim() : '',
      teacher: typeof row.teacher === 'string' ? row.teacher.trim() : 'TBA',
      room: typeof row.room === 'string' ? row.room.trim() : '209',
    };
    if (typeof row.title === 'string' && row.title.trim()) item.title = row.title.trim();
    if (row.batch === 'A' || row.batch === 'B') item.batch = row.batch;
    valid.push(item);
  }
  if (valid.length === 0) throw new Error('Extracted entries had invalid day/period values.');
  return valid;
}

export default function TimetableView() {
  const todayNum = new Date().getDay();
  const [batch, setBatch] = useState<Batch>('A');
  const [day, setDay] = useState(todayNum === 0 ? 1 : todayNum);
  const [rev, setRev] = useState(0);
  const [scanning, setScanning] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [form, setForm] = useState<EditSlot | null>(null);

  useFocusEffect(
    useCallback(() => {
      AsyncStorage.getItem('batch_v1').then((b) => { if (b === 'A' || b === 'B') setBatch(b); }).catch(() => {});
      loadCustomSchedule().then(() => setRev((r) => r + 1)).catch(() => {});
    }, [])
  );

  function pick(b: Batch) {
    setBatch(b);
    AsyncStorage.setItem('batch_v1', b).then(() => rescheduleAll()).catch(() => {});
  }

  function openNew() {
    setForm({
      day,
      start: '1',
      span: '1',
      kind: 'Lecture',
      subject: subjects[0].name,
      title: '',
      code: '',
      teacher: '',
      room: '209',
      batch: 'all',
    });
  }

  function openEdit(c: ClassItem) {
    setForm({
      orig: c,
      day: c.day,
      start: String(c.start),
      span: String(c.span),
      kind: c.kind,
      subject: c.subject,
      title: c.title || '',
      code: c.code,
      teacher: c.teacher,
      room: c.room,
      batch: c.batch || 'all',
    });
  }

  async function saveSlot() {
    if (!form) return;
    const start = Math.max(1, Math.min(7, parseInt(form.start, 10) || 1));
    const span = Math.max(1, Math.min(8 - start, parseInt(form.span, 10) || 1));
    const subject = form.subject.trim();
    if (!subject) { Alert.alert('Add a subject name first'); return; }

    const nextItem: ClassItem = {
      day: form.day,
      start,
      span,
      kind: form.kind,
      subject,
      code: form.code.trim(),
      teacher: form.teacher.trim() || 'TBA',
      room: form.room.trim() || '209',
    };
    if (form.title.trim()) nextItem.title = form.title.trim();
    if (form.batch !== 'all') nextItem.batch = form.batch;

    const current = getSchedule().slice();
    const updated = form.orig
      ? current.map((x) => (x === form.orig ? nextItem : x))
      : current.concat([nextItem]);

    await saveCustomSchedule(updated);
    await rescheduleAll().catch(() => {});
    setForm(null);
    setRev((r) => r + 1);
  }

  async function deleteSlot(target: ClassItem) {
    Alert.alert('Delete class?', `Remove ${titleOf(target)} on ${NAMES[target.day]}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const updated = getSchedule().filter((x) => x !== target);
          await saveCustomSchedule(updated);
          await rescheduleAll().catch(() => {});
          setForm(null);
          setRev((r) => r + 1);
        },
      },
    ]);
  }

  async function handleReset() {
    Alert.alert('Reset timetable?', 'Restore the default CSDS-I timetable (W.E.F. 7/12/2026)?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reset',
        style: 'destructive',
        onPress: async () => {
          await resetCustomSchedule();
          await rescheduleAll().catch(() => {});
          setEditMode(false);
          setRev((r) => r + 1);
        },
      },
    ]);
  }

  async function scanPhoto(src: 'camera' | 'gallery') {
    const key = await getKey();
    if (!isProxyMode() && !key) {
      Alert.alert('Connect CP9 AI first', 'Open the CP9 AI assistant and add your Gemini key (or backend proxy) to scan a timetable photo.');
      return;
    }

    try {
      let asset: ImagePicker.ImagePickerAsset | undefined;
      if (src === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) { Alert.alert('Camera permission needed'); return; }
        const r = await ImagePicker.launchCameraAsync({ quality: 0.75, base64: true });
        if (!r.canceled && r.assets?.length) asset = r.assets[0];
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) { Alert.alert('Gallery permission needed'); return; }
        const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.75, base64: true });
        if (!r.canceled && r.assets?.length) asset = r.assets[0];
      }
      if (!asset?.base64) return;

      setScanning(true);
      let model = DEFAULT_GEMINI_MODEL;
      try {
        const st = await AsyncStorage.getItem(SET_KEY);
        if (st) {
          const parsed = JSON.parse(st);
          if (typeof parsed.model === 'string' && parsed.model) model = parsed.model;
        }
      } catch {}

      const prompt = [
        'Extract this college timetable image into a JSON array of objects ONLY (no markdown, no explanation).',
        'Period numbers: 1=10:15-11:00, 2=11:00-11:45, 3=11:45-12:30, 4=1:15-2:00, 5=2:00-2:45, 6=2:45-3:30, 7=3:30-4:15.',
        'Day numbers: 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat.',
        'Use subject names from [Physics, Maths, BME, Mechanical, Civil, PFPS, TG, Library, Workshop, Micro Project] when matching.',
        'Schema per item: {"day":1,"start":1,"span":1,"kind":"Lecture|Lab|Tutorial","subject":"Civil","title":"","code":"BT-204","teacher":"Prof. Name","room":"209","batch":"A|B (omit if for all)"}.',
      ].join('\n');

      const res = await ask(key, model, 'You are a precise OCR timetable parser that outputs strict JSON arrays.', [
        { role: 'user', text: prompt, image: { mime: asset.mimeType || 'image/jpeg', data: asset.base64 } },
      ]);

      const parsed = sanitizeScannedSchedule(res.text);
      Alert.alert(
        'Timetable scanned',
        `Found ${parsed.length} class slots. Apply this as your active timetable?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Apply',
            onPress: async () => {
              await saveCustomSchedule(parsed);
              await rescheduleAll().catch(() => {});
              setRev((r) => r + 1);
            },
          },
        ]
      );
    } catch (e: any) {
      Alert.alert('Scan failed', e && e.message ? e.message : 'Could not read timetable from that photo.');
    } finally {
      setScanning(false);
    }
  }

  function promptScan() {
    if (scanning) return;
    Alert.alert('Scan Timetable Photo', 'Use AI to import a new college timetable sheet.', [
      { text: 'Camera', onPress: () => scanPhoto('camera') },
      { text: 'Gallery', onPress: () => scanPhoto('gallery') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  const list = classesFor(day, batch);
  const custom = hasCustomSchedule();

  return (
    <View style={{ flex: 1 }} key={rev}>
      <View style={styles.meta}>
        <Text style={styles.metaText}>{custom ? 'Custom Schedule' : 'Sem I, CSDS-I, Room 209'}</Text>
        <View style={styles.toggle}>
          {(['A', 'B'] as Batch[]).map((b) => (
            <TouchableOpacity key={b} onPress={() => pick(b)} style={[styles.tBtn, batch === b && { backgroundColor: colors.accent }]}>
              <Text style={{ color: batch === b ? '#fff' : colors.textDim, fontWeight: '800', fontSize: 13 }}>Batch {b}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <View style={styles.tools}>
        <TouchableOpacity style={styles.toolBtn} onPress={promptScan} disabled={scanning}>
          {scanning ? <ActivityIndicator size="small" color={colors.accent} /> : <Ionicons name="scan-outline" size={16} color={colors.accent} />}
          <Text style={styles.toolText}>{scanning ? 'Scanning...' : 'Scan photo'}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.toolBtn, editMode && { borderColor: colors.accent }]} onPress={() => setEditMode(!editMode)}>
          <Ionicons name={editMode ? 'checkmark' : 'create-outline'} size={16} color={editMode ? '#00E676' : colors.text} />
          <Text style={[styles.toolText, { color: editMode ? '#00E676' : colors.text }]}>{editMode ? 'Done' : 'Edit'}</Text>
        </TouchableOpacity>
        {editMode && (
          <TouchableOpacity style={styles.toolBtn} onPress={openNew}>
            <Ionicons name="add" size={16} color={colors.accent} />
            <Text style={styles.toolText}>Add class</Text>
          </TouchableOpacity>
        )}
        {custom && (
          <TouchableOpacity style={styles.toolBtn} onPress={handleReset}>
            <Ionicons name="refresh" size={16} color="#FF9100" />
            <Text style={[styles.toolText, { color: '#FF9100' }]}>Reset</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.days}>
        {[1, 2, 3, 4, 5, 6].map((d) => (
          <TouchableOpacity key={d} onPress={() => setDay(d)} style={[styles.day, day === d && { backgroundColor: colors.accent, borderColor: colors.accent }]}>
            <Text style={{ color: day === d ? '#fff' : colors.text, fontWeight: '700' }}>{NAMES[d]}</Text>
            {todayNum === d && <View style={[styles.dot, { backgroundColor: day === d ? '#fff' : colors.accent }]} />}
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        {list.map((c, i) => {
          const col = subjectColor(c.subject);
          const prev = list[i - 1];
          const recess = prev && endMin(prev) <= 750 && startMin(c) >= 795;
          return (
            <View key={c.day + '-' + c.start + '-' + (c.batch || 'all') + '-' + i}>
              {recess && (
                <View style={styles.recess}>
                  <View style={styles.line} />
                  <Text style={styles.recessText}>Recess 12:30 - 1:15 PM</Text>
                  <View style={styles.line} />
                </View>
              )}
              <TouchableOpacity activeOpacity={editMode ? 0.75 : 1} onPress={() => editMode && openEdit(c)} style={styles.card}>
                <View style={[styles.bar, { backgroundColor: col }]} />
                <View style={[styles.icon, { backgroundColor: col + '26' }]}>
                  <Ionicons name={subjectIcon(c.subject) as any} size={22} color={col} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.time}>{fmt(startMin(c))} - {fmt(endMin(c))}</Text>
                  <Text style={styles.title}>{titleOf(c)}</Text>
                  <Text style={styles.sub}>{c.teacher}</Text>
                  <Text style={styles.sub}>{c.code ? c.code + '  |  ' : ''}Room {c.room}</Text>
                </View>
                {editMode ? (
                  <Ionicons name="pencil" size={18} color={colors.accent} />
                ) : (
                  c.kind !== 'Lecture' && (
                    <View style={[styles.badge, { backgroundColor: col + '26' }]}>
                      <Text style={{ color: col, fontSize: 11, fontWeight: '800' }}>{c.kind.toUpperCase()}</Text>
                    </View>
                  )
                )}
              </TouchableOpacity>
            </View>
          );
        })}
        {list.length === 0 && <Text style={styles.none}>No classes</Text>}
      </ScrollView>

      <Modal visible={form !== null} transparent animationType="slide" onRequestClose={() => setForm(null)}>
        <View style={styles.sheetWrap}>
          <View style={styles.sheet}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Text style={styles.sheetTitle}>{form?.orig ? 'Edit class' : 'Add class'} ({NAMES[form?.day ?? day]})</Text>

              <Text style={styles.fLabel}>Subject</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {[...subjects.map((s) => s.name), 'TG', 'Library', 'Workshop', 'Micro Project'].map((sub) => (
                  <TouchableOpacity key={sub} onPress={() => form && setForm({ ...form, subject: sub })} style={[styles.chip, form?.subject === sub && { backgroundColor: colors.accent, borderColor: colors.accent }]}>
                    <Text style={{ color: form?.subject === sub ? '#fff' : colors.text, fontWeight: '700', fontSize: 12 }}>{sub}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <View style={{ flexDirection: 'row', marginTop: 10 }}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.fLabel}>Period (1-7)</Text>
                  <TextInput style={styles.input} value={form?.start || ''} onChangeText={(t) => form && setForm({ ...form, start: t })} keyboardType="number-pad" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fLabel}>Periods span</Text>
                  <TextInput style={styles.input} value={form?.span || ''} onChangeText={(t) => form && setForm({ ...form, span: t })} keyboardType="number-pad" />
                </View>
              </View>

              <Text style={styles.fLabel}>Kind & Batch</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                {KINDS.map((k) => (
                  <TouchableOpacity key={k} onPress={() => form && setForm({ ...form, kind: k })} style={[styles.chip, form?.kind === k && { backgroundColor: colors.accent, borderColor: colors.accent }]}>
                    <Text style={{ color: form?.kind === k ? '#fff' : colors.text, fontWeight: '700', fontSize: 12 }}>{k}</Text>
                  </TouchableOpacity>
                ))}
                {(['all', 'A', 'B'] as const).map((b) => (
                  <TouchableOpacity key={b} onPress={() => form && setForm({ ...form, batch: b })} style={[styles.chip, form?.batch === b && { backgroundColor: '#6C4CF0', borderColor: '#6C4CF0' }]}>
                    <Text style={{ color: form?.batch === b ? '#fff' : colors.text, fontWeight: '700', fontSize: 12 }}>{b === 'all' ? 'All' : 'Batch ' + b}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fLabel}>Custom Title (optional)</Text>
              <TextInput style={styles.input} value={form?.title || ''} onChangeText={(t) => form && setForm({ ...form, title: t })} placeholder="e.g. Micro Project-1" placeholderTextColor={colors.textDim} />

              <View style={{ flexDirection: 'row' }}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.fLabel}>Subject Code</Text>
                  <TextInput style={styles.input} value={form?.code || ''} onChangeText={(t) => form && setForm({ ...form, code: t })} placeholder="BT-201" placeholderTextColor={colors.textDim} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fLabel}>Room</Text>
                  <TextInput style={styles.input} value={form?.room || ''} onChangeText={(t) => form && setForm({ ...form, room: t })} placeholder="209" placeholderTextColor={colors.textDim} />
                </View>
              </View>

              <Text style={styles.fLabel}>Teacher</Text>
              <TextInput style={styles.input} value={form?.teacher || ''} onChangeText={(t) => form && setForm({ ...form, teacher: t })} placeholder="Prof. Name" placeholderTextColor={colors.textDim} />

              <View style={{ flexDirection: 'row', marginTop: 18 }}>
                {form?.orig && (
                  <TouchableOpacity style={[styles.mBtn, { backgroundColor: '#3A1515', flex: 0, width: 52, marginRight: 10 }]} onPress={() => form.orig && deleteSlot(form.orig)}>
                    <Ionicons name="trash" size={18} color="#FF5252" />
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={[styles.mBtn, { backgroundColor: colors.border }]} onPress={() => setForm(null)}>
                  <Text style={{ color: colors.text, fontWeight: '700' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.mBtn, { backgroundColor: colors.accent, marginLeft: 10 }]} onPress={saveSlot}>
                  <Text style={{ color: '#fff', fontWeight: '700' }}>Save</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  meta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, marginBottom: 8 },
  metaText: { color: colors.textDim, fontSize: 13 },
  toggle: { flexDirection: 'row', backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 3 },
  tBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 11 },
  tools: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 20, marginBottom: 10 },
  toolBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 10, paddingVertical: 6, marginRight: 8, marginBottom: 4 },
  toolText: { color: colors.accent, fontSize: 12, fontWeight: '700', marginLeft: 5 },
  days: { flexDirection: 'row', paddingHorizontal: 16, marginBottom: 8 },
  day: { flex: 1, height: 44, marginHorizontal: 4, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 3 },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14, marginBottom: 10, overflow: 'hidden' },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  icon: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginRight: 12, marginLeft: 4 },
  time: { color: colors.accent, fontSize: 12, fontWeight: '700' },
  title: { color: colors.text, fontSize: 17, fontWeight: '700', marginTop: 2 },
  sub: { color: colors.textDim, fontSize: 12, marginTop: 2 },
  badge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  recess: { flexDirection: 'row', alignItems: 'center', marginVertical: 6 },
  line: { flex: 1, height: 1, backgroundColor: colors.border },
  recessText: { color: colors.textDim, fontSize: 12, marginHorizontal: 10 },
  none: { color: colors.textDim, textAlign: 'center', marginTop: 40 },
  sheetWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '90%' },
  sheetTitle: { color: colors.text, fontSize: 20, fontWeight: '800', marginBottom: 8 },
  fLabel: { color: colors.textDim, fontSize: 12, fontWeight: '700', marginTop: 10, marginBottom: 6 },
  input: { backgroundColor: '#1E1E2A', color: colors.text, borderRadius: 12, paddingHorizontal: 14, height: 44, fontSize: 15 },
  chip: { borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: '#1E1E2A', paddingHorizontal: 10, paddingVertical: 6, marginRight: 6, marginBottom: 6 },
  mBtn: { flex: 1, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
