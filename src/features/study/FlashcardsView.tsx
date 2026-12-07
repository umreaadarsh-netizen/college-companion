import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, Modal, TextInput, Alert, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Speech from 'expo-speech';
import { colors } from '../../theme/colors';
import { subjects } from '../../constants/subjects';
import { ask, DEFAULT_GEMINI_MODEL, getKey, isProxyMode, speechCleanText } from '../../utils/gemini';
import { Note, loadNotes } from '../notes/store';
import {
  Flashcard, buildFormulaCards, loadFlashcards, parseAiFlashcards, saveFlashcards, uid,
} from './flashcardsStore';

const SET_KEY = 'cp9_settings_v1';

export default function FlashcardsView() {
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [subject, setSubject] = useState('All');
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [onlyReview, setOnlyReview] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [newSubj, setNewSubj] = useState<string>(subjects[0].name);
  const [newFront, setNewFront] = useState('');
  const [newBack, setNewBack] = useState('');

  const [noteModal, setNoteModal] = useState(false);
  const [notes, setNotes] = useState<Note[]>([]);
  const [aiBusy, setAiBusy] = useState(false);

  useEffect(() => {
    loadFlashcards().then((loaded) => {
      if (loaded.length > 0) {
        setCards(loaded);
      } else {
        const starters = buildFormulaCards();
        setCards(starters);
        saveFlashcards(starters);
      }
    });
    return () => {
      Speech.stop().catch(() => {});
    };
  }, []);

  const upd = (next: Flashcard[]) => {
    setCards(next);
    saveFlashcards(next);
  };

  const deck = cards.filter((c) => {
    if (subject !== 'All' && c.subject !== subject) return false;
    if (onlyReview && c.mastered) return false;
    return true;
  });

  const safeIdx = deck.length > 0 ? Math.min(idx, deck.length - 1) : 0;
  const current = deck[safeIdx] || null;
  const subColor = current ? (subjects.find((x) => x.name === current.subject)?.color || colors.accent) : colors.accent;

  function go(delta: number) {
    if (deck.length === 0) return;
    Speech.stop().catch(() => {});
    setFlipped(false);
    setIdx((safeIdx + delta + deck.length) % deck.length);
  }

  function mark(mastered: boolean) {
    if (!current) return;
    const next = cards.map((c) => (c.id === current.id ? { ...c, mastered } : c));
    upd(next);
    setFlipped(false);
    if (deck.length > 1) setIdx((safeIdx + 1) % deck.length);
  }

  function speakCurrent() {
    if (!current) return;
    Speech.stop().catch(() => {});
    const text = flipped ? current.back : current.front;
    Speech.speak(speechCleanText(text), { rate: 1.0 });
  }

  function importFormulaCards() {
    const formulaCards = buildFormulaCards();
    const existingIds = new Set(cards.map((c) => c.id));
    const missing = formulaCards.filter((c) => !existingIds.has(c.id));
    if (missing.length === 0) {
      Alert.alert('Up to date', 'All starter formula flashcards are already in your deck.');
      return;
    }
    upd([...missing, ...cards]);
    Alert.alert('Imported', `Added ${missing.length} formula flashcards.`);
  }

  function addCustomCard() {
    if (!newFront.trim() || !newBack.trim()) {
      Alert.alert('Fill both sides', 'Enter a question/prompt on the front and the answer on the back.');
      return;
    }
    const item: Flashcard = {
      id: uid(),
      subject: newSubj,
      front: newFront.trim(),
      back: newBack.trim(),
      mastered: false,
    };
    upd([item, ...cards]);
    setSubject(newSubj);
    setIdx(0);
    setFlipped(false);
    setNewFront('');
    setNewBack('');
    setAddOpen(false);
  }

  function deleteCurrent() {
    if (!current) return;
    Alert.alert('Delete flashcard?', 'Remove this card from your deck?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          upd(cards.filter((c) => c.id !== current.id));
          setFlipped(false);
          setIdx(0);
        },
      },
    ]);
  }

  async function openNotePicker() {
    const { notes: savedNotes } = await loadNotes();
    if (savedNotes.length === 0) {
      Alert.alert('No notes yet', 'Write a note in the Notes tab first, then convert it into flashcards.');
      return;
    }
    setNotes(savedNotes);
    setNoteModal(true);
  }

  async function generateFromNote(n: Note) {
    const key = await getKey();
    if (!isProxyMode() && !key) {
      Alert.alert('Connect CP9 AI first', 'Open CP9 settings and add your Gemini key (or backend proxy) to generate flashcards from notes.');
      return;
    }
    setAiBusy(true);
    try {
      let model = DEFAULT_GEMINI_MODEL;
      try {
        const st = await AsyncStorage.getItem(SET_KEY);
        if (st) {
          const parsed = JSON.parse(st);
          if (typeof parsed.model === 'string' && parsed.model) model = parsed.model;
        }
      } catch {}

      const prompt = [
        `Convert the following student note (${n.subject} - ${n.title}) into 6 concise exam flashcards.`,
        'Output ONLY a strict JSON array: [{"front":"Question or concept","back":"Clear concise answer or formula"}].',
        '',
        n.body || n.title,
      ].join('\n');

      const res = await ask(key, model, 'You create concise engineering exam flashcards and return strict JSON arrays only.', [
        { role: 'user', text: prompt },
      ]);
      const created = parseAiFlashcards(res.text, n.subject);
      upd([...created, ...cards]);
      setSubject(n.subject);
      setIdx(0);
      setFlipped(false);
      setNoteModal(false);
      Alert.alert('Flashcards ready', `Generated ${created.length} cards from "${n.title}".`);
    } catch (e: any) {
      Alert.alert('Generation failed', e && e.message ? e.message : 'Could not generate flashcards.');
    } finally {
      setAiBusy(false);
    }
  }

  const masteredCount = cards.filter((c) => (subject === 'All' || c.subject === subject) && c.mastered).length;
  const totalInSubj = cards.filter((c) => subject === 'All' || c.subject === subject).length;

  return (
    <View style={{ flex: 1 }}>
      <View style={{ height: 46 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, alignItems: 'center' }}>
          {['All', ...subjects.map((x) => x.name)].map((name) => {
            const col = subjects.find((x) => x.name === name)?.color || colors.accent;
            const active = subject === name;
            return (
              <TouchableOpacity
                key={name}
                onPress={() => { setSubject(name); setIdx(0); setFlipped(false); }}
                style={[s.chip, active && { backgroundColor: col, borderColor: col }]}
              >
                <Text style={{ color: active ? '#fff' : colors.text, fontWeight: '700', fontSize: 12 }}>{name}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <View style={s.tools}>
        <TouchableOpacity style={s.toolBtn} onPress={openNotePicker}>
          <Ionicons name="sparkles-outline" size={15} color="#B39DFF" />
          <Text style={[s.toolTxt, { color: '#D8CFFF' }]}>From Note (AI)</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.toolBtn} onPress={importFormulaCards}>
          <Ionicons name="flask-outline" size={15} color={colors.accent} />
          <Text style={s.toolTxt}>Formulas</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[s.toolBtn, onlyReview && { borderColor: '#FF9100' }]} onPress={() => { setOnlyReview(!onlyReview); setIdx(0); setFlipped(false); }}>
          <Text style={[s.toolTxt, { color: onlyReview ? '#FF9100' : colors.textDim }]}>
            {onlyReview ? 'To Review Only' : `Mastered ${masteredCount}/${totalInSubj}`}
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 20, paddingTop: 6, paddingBottom: 100 }} showsVerticalScrollIndicator={false}>
        {current ? (
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <View style={s.metaRow}>
              <Text style={[s.subjTag, { color: subColor }]}>{current.subject.toUpperCase()}</Text>
              <Text style={s.counter}>{safeIdx + 1} / {deck.length}</Text>
            </View>

            <TouchableOpacity activeOpacity={0.9} onPress={() => setFlipped(!flipped)} style={[s.card, { borderColor: subColor + '66' }]}>
              <View style={s.cardHead}>
                <View style={[s.sidePill, { backgroundColor: flipped ? '#0F2E1D' : '#1D2B4A' }]}>
                  <Text style={[s.sideTxt, { color: flipped ? '#00E676' : '#9DB8FF' }]}>{flipped ? 'ANSWER' : 'QUESTION'}</Text>
                </View>
                <View style={{ flexDirection: 'row' }}>
                  <TouchableOpacity onPress={speakCurrent} style={s.cardIcon}>
                    <Ionicons name="volume-high-outline" size={18} color="#B39DFF" />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={deleteCurrent} style={s.cardIcon}>
                    <Ionicons name="trash-outline" size={17} color={colors.textDim} />
                  </TouchableOpacity>
                </View>
              </View>

              <ScrollView style={{ maxHeight: 240 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
                <Text style={s.cardText}>{flipped ? current.back : current.front}</Text>
              </ScrollView>

              <Text style={s.tapHint}>Tap card to flip</Text>
            </TouchableOpacity>

            <View style={s.navRow}>
              <TouchableOpacity style={s.navBtn} onPress={() => go(-1)}>
                <Ionicons name="chevron-back" size={22} color={colors.text} />
              </TouchableOpacity>
              <TouchableOpacity style={[s.rateBtn, { backgroundColor: '#3A1515' }]} onPress={() => mark(false)}>
                <Ionicons name="refresh" size={16} color="#FF5252" />
                <Text style={[s.rateTxt, { color: '#FF5252' }]}>Revise again</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.rateBtn, { backgroundColor: '#0F2E1D' }]} onPress={() => mark(true)}>
                <Ionicons name="checkmark" size={18} color="#00E676" />
                <Text style={[s.rateTxt, { color: '#00E676' }]}>Got it</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.navBtn} onPress={() => go(1)}>
                <Ionicons name="chevron-forward" size={22} color={colors.text} />
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={s.empty}>
            <Ionicons name="albums-outline" size={38} color={colors.textDim} />
            <Text style={s.emptyTitle}>No cards to show</Text>
            <Text style={s.emptySub}>Tap + to create a card, or tap Formulas / From Note (AI).</Text>
          </View>
        )}
      </ScrollView>

      <TouchableOpacity activeOpacity={0.85} style={s.fab} onPress={() => setAddOpen(true)}>
        <Ionicons name="add" size={30} color="#fff" />
      </TouchableOpacity>

      <Modal visible={addOpen} transparent animationType="slide" onRequestClose={() => setAddOpen(false)}>
        <View style={s.sheetWrap}>
          <View style={s.sheet}>
            <Text style={s.sheetTitle}>New flashcard</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 10 }}>
              {subjects.map((x) => (
                <TouchableOpacity key={x.name} onPress={() => setNewSubj(x.name)} style={[s.chip, newSubj === x.name && { backgroundColor: x.color, borderColor: x.color }]}>
                  <Text style={{ color: newSubj === x.name ? '#fff' : colors.text, fontWeight: '700', fontSize: 12 }}>{x.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <Text style={s.label}>Front (Question / Concept)</Text>
            <TextInput style={s.input} value={newFront} onChangeText={setNewFront} placeholder="e.g. State Lami's Theorem" placeholderTextColor={colors.textDim} multiline />
            <Text style={s.label}>Back (Answer / Formula)</Text>
            <TextInput style={[s.input, { height: 90 }]} value={newBack} onChangeText={setNewBack} placeholder="P/sin(α) = Q/sin(β) = R/sin(γ)" placeholderTextColor={colors.textDim} multiline />
            <View style={{ flexDirection: 'row', marginTop: 16 }}>
              <TouchableOpacity style={[s.mBtn, { backgroundColor: colors.border }]} onPress={() => setAddOpen(false)}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.mBtn, { backgroundColor: colors.accent, marginLeft: 10 }]} onPress={addCustomCard}>
                <Text style={{ color: '#fff', fontWeight: '700' }}>Add</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={noteModal} transparent animationType="slide" onRequestClose={() => { if (!aiBusy) setNoteModal(false); }}>
        <View style={s.sheetWrap}>
          <View style={s.sheet}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
              <Text style={[s.sheetTitle, { flex: 1 }]}>Pick a note to convert</Text>
              {!aiBusy && (
                <TouchableOpacity onPress={() => setNoteModal(false)}>
                  <Ionicons name="close" size={24} color={colors.text} />
                </TouchableOpacity>
              )}
            </View>
            {aiBusy ? (
              <View style={{ paddingVertical: 40, alignItems: 'center' }}>
                <ActivityIndicator color="#B39DFF" size="large" />
                <Text style={{ color: colors.textDim, marginTop: 12 }}>Generating flashcards with CP9...</Text>
              </View>
            ) : (
              <ScrollView style={{ maxHeight: 340 }}>
                {notes.map((n) => (
                  <TouchableOpacity key={n.id} style={s.noteRow} onPress={() => generateFromNote(n)}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.noteSubj}>{n.subject}</Text>
                      <Text style={s.noteTitle}>{n.title}</Text>
                    </View>
                    <Ionicons name="sparkles" size={18} color="#B39DFF" />
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  chip: { height: 34, paddingHorizontal: 13, marginRight: 8, borderRadius: 17, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  tools: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 18, marginTop: 6 },
  toolBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 11, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 10, paddingVertical: 6, marginRight: 8, marginBottom: 6 },
  toolTxt: { color: colors.accent, fontSize: 12, fontWeight: '700', marginLeft: 5 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  subjTag: { fontSize: 12, fontWeight: '800', letterSpacing: 1.2 },
  counter: { color: colors.textDim, fontSize: 13, fontWeight: '700' },
  card: { minHeight: 280, backgroundColor: colors.card, borderRadius: 24, borderWidth: 1.5, padding: 18, justifyContent: 'space-between' },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sidePill: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  sideTxt: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  cardIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  cardText: { color: colors.text, fontSize: 18, fontWeight: '600', lineHeight: 26, textAlign: 'center', paddingVertical: 14 },
  tapHint: { color: colors.textDim, fontSize: 11, textAlign: 'center' },
  navRow: { flexDirection: 'row', alignItems: 'center', marginTop: 16, gap: 8 },
  navBtn: { width: 44, height: 46, borderRadius: 13, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  rateBtn: { flex: 1, flexDirection: 'row', height: 46, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  rateTxt: { fontSize: 13, fontWeight: '800', marginLeft: 6 },
  empty: { alignItems: 'center', marginTop: 80 },
  emptyTitle: { color: colors.text, fontSize: 16, fontWeight: '700', marginTop: 10 },
  emptySub: { color: colors.textDim, fontSize: 13, marginTop: 4, textAlign: 'center' },
  fab: { position: 'absolute', right: 20, bottom: 24, width: 58, height: 58, borderRadius: 29, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', elevation: 6 },
  sheetWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20 },
  sheetTitle: { color: colors.text, fontSize: 19, fontWeight: '800' },
  label: { color: colors.textDim, fontSize: 12, fontWeight: '700', marginTop: 10, marginBottom: 6 },
  input: { backgroundColor: colors.surface, color: colors.text, borderRadius: 12, padding: 12, minHeight: 54, fontSize: 15, textAlignVertical: 'top' },
  mBtn: { flex: 1, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  noteRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: 14, padding: 14, marginBottom: 8 },
  noteSubj: { color: colors.accent, fontSize: 11, fontWeight: '800' },
  noteTitle: { color: colors.text, fontSize: 15, fontWeight: '700', marginTop: 2 },
});
