import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, Modal, TextInput, Alert,
  BackHandler, KeyboardAvoidingView, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { File } from 'expo-file-system';
import { colors } from '../theme/colors';
import { subjects } from '../constants/subjects';
import {
  Unit, Note, NoteAttachment, loadNotes, saveUnits, saveNotes,
  uid, dateText, importNoteFile, removeNoteFile, isPdfFile, sizeText,
} from '../features/notes/store';

type Editing = {
  id: string | null;
  title: string;
  body: string;
  attachment?: NoteAttachment;
  detachedUri?: string;
} | null;
type Draft = { uri: string; name: string; mime: string; size: number } | null;
type Prompt = { title: string; label: string; onSubmit: (v: string) => void } | null;

export default function NotesScreen() {
  const [units, setUnits] = useState<Unit[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [ready, setReady] = useState(false);

  const [subject, setSubject] = useState<string | null>(null);
  const [unitId, setUnitId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);

  const [menuUnit, setMenuUnit] = useState<Unit | null>(null);
  const [menuNote, setMenuNote] = useState<Note | null>(null);
  const [addSheet, setAddSheet] = useState(false);
  const [draft, setDraft] = useState<Draft>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [savingDraft, setSavingDraft] = useState(false);
  const [prompt, setPrompt] = useState<Prompt>(null);
  const [promptText, setPromptText] = useState('');

  useEffect(() => {
    loadNotes().then((r) => { setUnits(r.units); setNotes(r.notes); setReady(true); });
  }, []);

  const updUnits = (u: Unit[]) => { setUnits(u); saveUnits(u); };
  const updNotes = (n: Note[]) => { setNotes(n); saveNotes(n); };

  const sub = subjects.find((s) => s.name === subject) || null;
  const unit = units.find((u) => u.id === unitId) || null;
  const accent = sub ? sub.color : colors.accent;

  const subjectUnits = units.filter((u) => u.subject === subject);
  const unitNotes = notes.filter((n) => n.unitId === unitId).sort((a, b) => b.updated - a.updated);
  const countSubject = (name: string) => notes.filter((n) => n.subject === name).length;
  const countUnit = (id: string) => notes.filter((n) => n.unitId === id).length;

  function ask(title: string, label: string, initial: string, onSubmit: (v: string) => void) {
    setPromptText(initial);
    setPrompt({ title, label, onSubmit });
  }

  // ---------- notes & PDFs ----------
  function newNote() {
    setAddSheet(false);
    setEditing({ id: null, title: '', body: '' });
  }

  async function pickPdfForUnit() {
    setAddSheet(false);
    try {
      const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, type: '*/*' });
      if (r.canceled || !r.assets?.length) return;
      const a = r.assets[0];
      const mime = a.mimeType || (isPdfFile(a.mimeType, a.name) ? 'application/pdf' : 'application/octet-stream');
      setDraftTitle(a.name.replace(/\.[^.]+$/, ''));
      setDraftBody('');
      setDraft({ uri: a.uri, name: a.name, mime, size: a.size || 0 });
    } catch {
      Alert.alert('Could not pick file', 'Please try choosing the PDF file again.');
    }
  }

  async function savePdfDraft() {
    if (!draft || !subject || !unitId || savingDraft) return;
    setSavingDraft(true);
    try {
      const savedUri = await importNoteFile(draft.uri, draft.name);
      const now = Date.now();
      const attachment: NoteAttachment = {
        uri: savedUri,
        name: draft.name,
        mime: draft.mime,
        size: draft.size,
      };
      const finalTitle = draftTitle.trim() || draft.name.replace(/\.[^.]+$/, '') || 'PDF Note';
      updNotes([
        {
          id: uid(),
          subject,
          unitId,
          title: finalTitle,
          body: draftBody.trim(),
          attachment,
          created: now,
          updated: now,
        },
        ...notes,
      ]);
      setDraft(null);
      setDraftTitle('');
      setDraftBody('');
    } catch {
      Alert.alert('Upload failed', 'Could not save this PDF note to app storage. Please try again.');
    } finally {
      setSavingDraft(false);
    }
  }

  async function openAttachment(att: NoteAttachment, title: string) {
    const mimeType = att.mime || (isPdfFile(att.mime, att.name) ? 'application/pdf' : undefined);
    try {
      await new File(att.uri).preview({ mimeType });
      return;
    } catch {}
    try {
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert('No viewer available', 'Install a PDF viewer app to open this file.');
        return;
      }
      await Sharing.shareAsync(att.uri, { mimeType, dialogTitle: title || att.name });
    } catch {
      Alert.alert('Could not open file', 'Make sure you have a PDF viewer installed on your phone.');
    }
  }

  async function shareAttachment(att: NoteAttachment, title: string) {
    const mimeType = att.mime || (isPdfFile(att.mime, att.name) ? 'application/pdf' : undefined);
    try {
      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert('Sharing unavailable', 'Sharing is not supported on this device.');
        return;
      }
      await Sharing.shareAsync(att.uri, { mimeType, dialogTitle: title || att.name });
    } catch {
      Alert.alert('Could not share file');
    }
  }

  async function attachFileToEditor() {
    if (!editing) return;
    try {
      const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, type: '*/*' });
      if (r.canceled || !r.assets?.length) return;
      const a = r.assets[0];
      const savedUri = await importNoteFile(a.uri, a.name);
      const mime = a.mimeType || (isPdfFile(a.mimeType, a.name) ? 'application/pdf' : 'application/octet-stream');
      const nextAttachment: NoteAttachment = {
        uri: savedUri,
        name: a.name,
        mime,
        size: a.size || 0,
      };
      setEditing((cur) => {
        if (!cur) return cur;
        return {
          ...cur,
          title: cur.title.trim() ? cur.title : a.name.replace(/\.[^.]+$/, ''),
          attachment: nextAttachment,
          detachedUri: cur.detachedUri || cur.attachment?.uri,
        };
      });
    } catch {
      Alert.alert('Attach failed', 'Could not attach this PDF/file. Please try again.');
    }
  }

  function removeAttachmentFromEditor() {
    if (!editing || !editing.attachment) return;
    const oldUri = editing.attachment.uri;
    setEditing({
      ...editing,
      attachment: undefined,
      detachedUri: editing.detachedUri || oldUri,
    });
  }

  function commitEditing() {
    if (!editing || !subject || !unitId) return;
    const title = editing.title.trim();
    const body = editing.body;
    const attachment = editing.attachment;
    if (!title && !body.trim() && !attachment) {
      if (editing.detachedUri) removeNoteFile(editing.detachedUri);
      return;
    }
    if (editing.detachedUri && editing.detachedUri !== attachment?.uri) {
      removeNoteFile(editing.detachedUri);
    }
    const finalTitle =
      title ||
      body.trim().split('\n')[0].slice(0, 40) ||
      (attachment ? attachment.name.replace(/\.[^.]+$/, '') : 'Untitled');
    const now = Date.now();
    if (editing.id) {
      updNotes(
        notes.map((n) =>
          n.id === editing.id ? { ...n, title: finalTitle, body, attachment, updated: now } : n
        )
      );
    } else {
      updNotes([
        { id: uid(), subject, unitId, title: finalTitle, body, attachment, created: now, updated: now },
        ...notes,
      ]);
    }
  }

  function closeEditor() {
    commitEditing();
    setEditing(null);
  }

  function deleteNoteById(target: Note | { id: string | null; attachment?: NoteAttachment }) {
    if (!target.id) {
      if (target.attachment?.uri) removeNoteFile(target.attachment.uri);
      setEditing(null);
      return;
    }
    const id = target.id;
    const attUri = target.attachment?.uri;
    Alert.alert('Delete note?', 'This note will be removed from this phone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          removeNoteFile(attUri);
          updNotes(notes.filter((n) => n.id !== id));
          setEditing(null);
          setMenuNote(null);
        },
      },
    ]);
  }

  function deleteNote() {
    if (!editing) return;
    deleteNoteById(editing);
  }

  // ---------- units ----------
  function addUnit() {
    ask('New unit', 'Unit name', 'Unit ' + (subjectUnits.length + 1), (v) => {
      if (v.trim() && subject) updUnits([...units, { id: uid(), subject, name: v.trim() }]);
    });
  }

  function renameUnit(u: Unit) {
    setMenuUnit(null);
    setTimeout(() => ask('Rename unit', 'Unit name', u.name, (v) => {
      if (v.trim()) updUnits(units.map((x) => (x.id === u.id ? { ...x, name: v.trim() } : x)));
    }), 250);
  }

  function deleteUnit(u: Unit) {
    setMenuUnit(null);
    const n = countUnit(u.id);
    Alert.alert(
      'Delete unit?',
      n > 0 ? '"' + u.name + '" and its ' + n + ' note' + (n > 1 ? 's' : '') + ' will be deleted.' : '"' + u.name + '" will be deleted.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete', style: 'destructive',
          onPress: () => {
            notes.filter((x) => x.unitId === u.id).forEach((x) => removeNoteFile(x.attachment?.uri));
            updNotes(notes.filter((x) => x.unitId !== u.id));
            updUnits(units.filter((x) => x.id !== u.id));
          },
        },
      ]
    );
  }

  // ---------- back button (phone's back key goes up one level) ----------
  useFocusEffect(
    useCallback(() => {
      const h = BackHandler.addEventListener('hardwareBackPress', () => {
        if (editing) {
          if (subject && unitId) {
            const title = editing.title.trim();
            const body = editing.body;
            const attachment = editing.attachment;
            if (title || body.trim() || attachment) {
              if (editing.detachedUri && editing.detachedUri !== attachment?.uri) {
                removeNoteFile(editing.detachedUri);
              }
              const finalTitle =
                title ||
                body.trim().split('\n')[0].slice(0, 40) ||
                (attachment ? attachment.name.replace(/\.[^.]+$/, '') : 'Untitled');
              const now = Date.now();
              if (editing.id) {
                const next = notes.map((n) =>
                  n.id === editing.id ? { ...n, title: finalTitle, body, attachment, updated: now } : n
                );
                setNotes(next);
                saveNotes(next);
              } else {
                const next = [{ id: uid(), subject, unitId, title: finalTitle, body, attachment, created: now, updated: now }, ...notes];
                setNotes(next);
                saveNotes(next);
              }
            }
          }
          setEditing(null);
          return true;
        }
        if (addSheet) { setAddSheet(false); return true; }
        if (menuNote) { setMenuNote(null); return true; }
        if (draft) { setDraft(null); return true; }
        if (unitId) { setUnitId(null); return true; }
        if (subject) { setSubject(null); return true; }
        return false;
      });
      return () => h.remove();
    }, [editing, notes, subject, unitId, addSheet, menuNote, draft])
  );

  if (!ready) return <SafeAreaView edges={['top', 'left', 'right']} style={s.safe} />;

  // ================= EDITOR =================
  if (editing) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={s.safe}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={s.edTop}>
            <TouchableOpacity onPress={closeEditor} style={s.back}>
              <Ionicons name="arrow-back" size={22} color={colors.text} />
            </TouchableOpacity>
            <Text style={s.edCrumb} numberOfLines={1}>{subject} / {unit ? unit.name : ''}</Text>
            <TouchableOpacity onPress={attachFileToEditor} style={s.iconBtn} accessibilityLabel="Attach PDF">
              <Ionicons name="attach" size={22} color={colors.text} />
            </TouchableOpacity>
            {editing.id && (
              <TouchableOpacity onPress={deleteNote} style={s.iconBtn}>
                <Ionicons name="trash-outline" size={22} color="#FF5252" />
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={closeEditor} style={[s.saveBtn, { backgroundColor: accent }]}>
              <Text style={{ color: '#fff', fontWeight: '800' }}>Save</Text>
            </TouchableOpacity>
          </View>
          <TextInput
            style={s.edTitle}
            value={editing.title}
            onChangeText={(t) => setEditing({ ...editing, title: t })}
            placeholder="Title"
            placeholderTextColor={colors.textDim}
          />
          {editing.attachment && (
            <View style={s.attBar}>
              <TouchableOpacity
                style={s.attMain}
                activeOpacity={0.8}
                onPress={() => openAttachment(editing.attachment!, editing.title)}
              >
                <View style={[s.attIcon, { backgroundColor: '#FF525226' }]}>
                  <Ionicons name={isPdfFile(editing.attachment.mime, editing.attachment.name) ? 'document-text' : 'document'} size={20} color="#FF5252" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.attName} numberOfLines={1}>{editing.attachment.name}</Text>
                  <Text style={s.attMeta}>
                    {isPdfFile(editing.attachment.mime, editing.attachment.name) ? 'PDF' : 'File'}
                    {sizeText(editing.attachment.size) ? '  |  ' + sizeText(editing.attachment.size) : ''}  •  Tap to open
                  </Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity onPress={removeAttachmentFromEditor} style={s.attClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Ionicons name="close-circle" size={20} color={colors.textDim} />
              </TouchableOpacity>
            </View>
          )}
          <TextInput
            style={s.edBody}
            value={editing.body}
            onChangeText={(t) => setEditing({ ...editing, body: t })}
            placeholder="Start writing..."
            placeholderTextColor={colors.textDim}
            multiline
            textAlignVertical="top"
            autoFocus={!editing.id && !editing.attachment}
          />
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  // ================= MAIN (grid / subject / unit) =================
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={s.safe}>
      <View style={s.top}>
        {subject && (
          <TouchableOpacity onPress={() => (unitId ? setUnitId(null) : setSubject(null))} style={s.back}>
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </TouchableOpacity>
        )}
        <View style={{ flex: 1 }}>
          <Text style={s.title} numberOfLines={1}>{unit ? unit.name : subject ? subject : 'Notes'}</Text>
          {unit && <Text style={[s.crumb, { color: accent }]}>{subject}</Text>}
        </View>
      </View>

      {/* 1. subject grid */}
      {!subject && (
        <ScrollView contentContainerStyle={s.grid} showsVerticalScrollIndicator={false}>
          {subjects.map((x) => (
            <TouchableOpacity key={x.name} activeOpacity={0.8} style={[s.sCard, { borderColor: x.color + '55' }]} onPress={() => setSubject(x.name)}>
              <View style={[s.sIcon, { backgroundColor: x.color + '26' }]}>
                <Ionicons name={x.icon as any} size={28} color={x.color} />
              </View>
              <Text style={s.sName}>{x.name}</Text>
              <Text style={s.sCount}>{countSubject(x.name)} note{countSubject(x.name) === 1 ? '' : 's'}</Text>
              <View style={[s.sBar, { backgroundColor: x.color }]} />
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {/* 2. units of a subject */}
      {subject && !unitId && (
        <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 6, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
          {subjectUnits.map((u) => (
            <TouchableOpacity key={u.id} activeOpacity={0.8} style={s.uRow} onPress={() => setUnitId(u.id)} onLongPress={() => setMenuUnit(u)}>
              <View style={[s.uIcon, { backgroundColor: accent + '26' }]}>
                <Ionicons name="folder-open-outline" size={22} color={accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.uName}>{u.name}</Text>
                <Text style={s.uSub}>{countUnit(u.id)} note{countUnit(u.id) === 1 ? '' : 's'}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textDim} />
            </TouchableOpacity>
          ))}
          <TouchableOpacity activeOpacity={0.8} style={[s.uRow, s.addRow, { borderColor: accent }]} onPress={addUnit}>
            <Ionicons name="add" size={22} color={accent} />
            <Text style={[s.uName, { color: accent, marginLeft: 8 }]}>Add unit</Text>
          </TouchableOpacity>
          <Text style={s.hint}>Tip: long-press a unit to rename or delete it.</Text>
        </ScrollView>
      )}

      {/* 3. notes of a unit */}
      {subject && unitId && (
        <View style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 6, paddingBottom: 110 }} showsVerticalScrollIndicator={false}>
            {unitNotes.length === 0 && (
              <View style={s.empty}>
                <Ionicons name="document-text-outline" size={34} color={colors.textDim} />
                <Text style={s.emptyText}>No notes yet</Text>
                <Text style={s.emptySub}>Tap + to write a note or upload a PDF</Text>
              </View>
            )}
            {unitNotes.map((n) => {
              const att = n.attachment;
              const isPdf = att ? isPdfFile(att.mime, att.name) : false;
              return (
                <TouchableOpacity
                  key={n.id}
                  activeOpacity={0.8}
                  style={[s.nCard, { borderLeftColor: accent }]}
                  onPress={() => {
                    if (att) openAttachment(att, n.title);
                    else setEditing({ id: n.id, title: n.title, body: n.body, attachment: att });
                  }}
                  onLongPress={() => setMenuNote(n)}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    {att && (
                      <View style={[s.pdfBadge, { backgroundColor: (isPdf ? '#FF5252' : accent) + '22' }]}>
                        <Ionicons name={isPdf ? 'document-text' : 'document'} size={18} color={isPdf ? '#FF5252' : accent} />
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={s.nTitle} numberOfLines={1}>{n.title}</Text>
                      {att && (
                        <Text style={s.attCardMeta} numberOfLines={1}>
                          {isPdf ? 'PDF' : 'File'}
                          {sizeText(att.size) ? ' • ' + sizeText(att.size) : ''}
                          {' • '}
                          {att.name}
                        </Text>
                      )}
                    </View>
                    <TouchableOpacity
                      onPress={() => setMenuNote(n)}
                      style={s.dots}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                      <Ionicons name="ellipsis-vertical" size={18} color={colors.textDim} />
                    </TouchableOpacity>
                  </View>
                  {n.body.trim() !== '' && <Text style={s.nBody} numberOfLines={2}>{n.body.trim()}</Text>}
                  <Text style={s.nDate}>{dateText(n.updated)}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <TouchableOpacity activeOpacity={0.85} style={[s.fab, { backgroundColor: accent }]} onPress={() => setAddSheet(true)}>
            <Ionicons name="add" size={32} color="#fff" />
          </TouchableOpacity>
        </View>
      )}

      {/* add note choice sheet */}
      <Modal visible={addSheet} transparent animationType="slide" onRequestClose={() => setAddSheet(false)}>
        <TouchableOpacity activeOpacity={1} style={s.sheetWrap} onPress={() => setAddSheet(false)}>
          <View style={s.sheet}>
            <Text style={s.sheetTitle}>Add to {unit ? unit.name : 'unit'}</Text>
            <TouchableOpacity style={s.opt} onPress={newNote}>
              <View style={[s.optIcon, { backgroundColor: '#2979FF26' }]}>
                <Ionicons name="create-outline" size={22} color="#2979FF" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.optText}>Write text note</Text>
                <Text style={s.optSub}>Type lecture notes, formulas, or key points</Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity style={s.opt} onPress={pickPdfForUnit}>
              <View style={[s.optIcon, { backgroundColor: '#FF525226' }]}>
                <Ionicons name="document-text" size={22} color="#FF5252" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.optText}>Upload PDF / File</Text>
                <Text style={s.optSub}>Pick a PDF or study file from your phone</Text>
              </View>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* save uploaded PDF modal */}
      <Modal visible={draft !== null} transparent animationType="fade" onRequestClose={() => setDraft(null)}>
        <View style={s.dialogWrap}>
          <View style={s.dialog}>
            <Text style={s.dTitle}>Upload PDF note</Text>
            {draft && (
              <View style={s.draftChip}>
                <Ionicons name="document-text" size={18} color="#FF5252" />
                <Text style={s.draftChipTxt} numberOfLines={1}>
                  {draft.name}{sizeText(draft.size) ? ' (' + sizeText(draft.size) + ')' : ''}
                </Text>
              </View>
            )}
            <Text style={s.label}>Note title</Text>
            <TextInput
              style={s.input}
              value={draftTitle}
              onChangeText={setDraftTitle}
              placeholder="e.g. Unit 2 Thermodynamics Notes"
              placeholderTextColor={colors.textDim}
            />
            <Text style={s.label}>Optional short note</Text>
            <TextInput
              style={[s.input, { height: 74, paddingTop: 10, textAlignVertical: 'top' }]}
              value={draftBody}
              onChangeText={setDraftBody}
              placeholder="Chapters covered or summary (optional)"
              placeholderTextColor={colors.textDim}
              multiline
            />
            <View style={{ flexDirection: 'row', marginTop: 16 }}>
              <TouchableOpacity style={[s.btn, { backgroundColor: colors.border }]} onPress={() => setDraft(null)} disabled={savingDraft}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.btn, { backgroundColor: accent, marginLeft: 10, opacity: savingDraft ? 0.6 : 1 }]}
                onPress={savePdfDraft}
                disabled={savingDraft}
              >
                <Text style={{ color: '#fff', fontWeight: '700' }}>{savingDraft ? 'Saving...' : 'Save PDF'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* note actions sheet */}
      <Modal visible={menuNote !== null} transparent animationType="slide" onRequestClose={() => setMenuNote(null)}>
        <TouchableOpacity activeOpacity={1} style={s.sheetWrap} onPress={() => setMenuNote(null)}>
          <View style={s.sheet}>
            <Text style={s.sheetTitle} numberOfLines={1}>{menuNote?.title}</Text>
            {menuNote?.attachment && (
              <TouchableOpacity
                style={s.opt}
                onPress={() => {
                  const target = menuNote;
                  setMenuNote(null);
                  setTimeout(() => openAttachment(target.attachment!, target.title), 250);
                }}
              >
                <View style={[s.optIcon, { backgroundColor: '#FF525226' }]}><Ionicons name="open-outline" size={22} color="#FF5252" /></View>
                <Text style={s.optText}>Open PDF</Text>
              </TouchableOpacity>
            )}
            {menuNote?.attachment && (
              <TouchableOpacity
                style={s.opt}
                onPress={() => {
                  const target = menuNote;
                  setMenuNote(null);
                  setTimeout(() => shareAttachment(target.attachment!, target.title), 250);
                }}
              >
                <View style={[s.optIcon, { backgroundColor: '#2979FF26' }]}><Ionicons name="share-social" size={22} color="#2979FF" /></View>
                <Text style={s.optText}>Share file</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={s.opt}
              onPress={() => {
                const target = menuNote!;
                setMenuNote(null);
                setEditing({ id: target.id, title: target.title, body: target.body, attachment: target.attachment });
              }}
            >
              <View style={[s.optIcon, { backgroundColor: '#FFC40026' }]}><Ionicons name="create" size={22} color="#FFC400" /></View>
              <Text style={s.optText}>{menuNote?.attachment ? 'Edit title / notes' : 'Edit note'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.opt} onPress={() => deleteNoteById(menuNote!)}>
              <View style={[s.optIcon, { backgroundColor: '#FF525226' }]}><Ionicons name="trash" size={22} color="#FF5252" /></View>
              <Text style={[s.optText, { color: '#FF5252' }]}>Delete note</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* unit menu */}
      <Modal visible={menuUnit !== null} transparent animationType="slide" onRequestClose={() => setMenuUnit(null)}>
        <TouchableOpacity activeOpacity={1} style={s.sheetWrap} onPress={() => setMenuUnit(null)}>
          <View style={s.sheet}>
            <Text style={s.sheetTitle} numberOfLines={1}>{menuUnit?.name}</Text>
            <TouchableOpacity style={s.opt} onPress={() => renameUnit(menuUnit!)}>
              <View style={[s.optIcon, { backgroundColor: '#FFC40026' }]}><Ionicons name="create" size={22} color="#FFC400" /></View>
              <Text style={s.optText}>Rename unit</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.opt} onPress={() => deleteUnit(menuUnit!)}>
              <View style={[s.optIcon, { backgroundColor: '#FF525226' }]}><Ionicons name="trash" size={22} color="#FF5252" /></View>
              <Text style={[s.optText, { color: '#FF5252' }]}>Delete unit</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* text prompt */}
      <Modal visible={prompt !== null} transparent animationType="fade" onRequestClose={() => setPrompt(null)}>
        <View style={s.dialogWrap}>
          <View style={s.dialog}>
            <Text style={s.dTitle}>{prompt?.title}</Text>
            <Text style={s.label}>{prompt?.label}</Text>
            <TextInput style={s.input} value={promptText} onChangeText={setPromptText} autoFocus placeholderTextColor={colors.textDim} />
            <View style={{ flexDirection: 'row', marginTop: 16 }}>
              <TouchableOpacity style={[s.btn, { backgroundColor: colors.border }]} onPress={() => setPrompt(null)}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.btn, { backgroundColor: colors.accent, marginLeft: 10 }]}
                onPress={() => { const p = prompt; setPrompt(null); p && p.onSubmit(promptText); }}
              >
                <Text style={{ color: '#fff', fontWeight: '700' }}>OK</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 14 },
  back: { marginRight: 10, marginLeft: -6, width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.text, fontSize: 28, fontWeight: '800' },
  crumb: { fontSize: 13, fontWeight: '700', marginTop: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 14, paddingTop: 4, paddingBottom: 40 },
  sCard: { width: '47%', margin: '1.5%', backgroundColor: colors.card, borderRadius: 20, borderWidth: 1, padding: 16, paddingBottom: 20, overflow: 'hidden' },
  sIcon: { width: 54, height: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  sName: { color: colors.text, fontSize: 18, fontWeight: '800' },
  sCount: { color: colors.textDim, fontSize: 13, marginTop: 3 },
  sBar: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 4 },
  uRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14, marginBottom: 10 },
  addRow: { justifyContent: 'center', borderStyle: 'dashed' },
  uIcon: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  uName: { color: colors.text, fontSize: 16, fontWeight: '700' },
  uSub: { color: colors.textDim, fontSize: 12, marginTop: 2 },
  hint: { color: colors.textDim, fontSize: 12, textAlign: 'center', marginTop: 12 },
  empty: { alignItems: 'center', marginTop: 70 },
  emptyText: { color: colors.text, fontSize: 16, fontWeight: '700', marginTop: 10 },
  emptySub: { color: colors.textDim, fontSize: 13, marginTop: 4 },
  nCard: { backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, padding: 14, marginBottom: 10 },
  nTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  nBody: { color: colors.textDim, fontSize: 13, marginTop: 6, lineHeight: 18 },
  nDate: { color: colors.textDim, fontSize: 11, marginTop: 8, opacity: 0.8 },
  pdfBadge: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  attCardMeta: { color: '#FF8A80', fontSize: 12, fontWeight: '600', marginTop: 2 },
  dots: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', marginLeft: 4 },
  attBar: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 20, marginBottom: 8, backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 10 },
  attMain: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  attIcon: { width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  attName: { color: colors.text, fontSize: 13, fontWeight: '700' },
  attMeta: { color: colors.textDim, fontSize: 11, marginTop: 2 },
  attClose: { paddingLeft: 8 },
  optSub: { color: colors.textDim, fontSize: 12, marginTop: 2 },
  draftChip: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1E1E2A', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 4 },
  draftChipTxt: { color: colors.text, fontSize: 13, fontWeight: '600', marginLeft: 8, flex: 1 },
  fab: { position: 'absolute', right: 20, bottom: 24, width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', elevation: 6 },
  edTop: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 },
  edCrumb: { flex: 1, color: colors.textDim, fontSize: 13, fontWeight: '600' },
  iconBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', marginRight: 4 },
  saveBtn: { paddingHorizontal: 18, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  edTitle: { color: colors.text, fontSize: 24, fontWeight: '800', paddingHorizontal: 20, paddingTop: 10, paddingBottom: 8 },
  edBody: { flex: 1, color: colors.text, fontSize: 16, lineHeight: 24, paddingHorizontal: 20, paddingTop: 6, paddingBottom: 20 },
  sheetWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 30 },
  sheetTitle: { color: colors.text, fontSize: 18, fontWeight: '800', marginBottom: 10 },
  opt: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  optIcon: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginRight: 14 },
  optText: { color: colors.text, fontSize: 16, fontWeight: '600' },
  dialogWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: 24 },
  dialog: { backgroundColor: colors.card, borderRadius: 20, padding: 20, borderWidth: 1, borderColor: colors.border },
  dTitle: { color: colors.text, fontSize: 20, fontWeight: '700', marginBottom: 8 },
  label: { color: colors.textDim, fontSize: 12, fontWeight: '600', marginTop: 10, marginBottom: 6 },
  input: { backgroundColor: '#1E1E2A', color: colors.text, borderRadius: 12, paddingHorizontal: 14, height: 46, fontSize: 16 },
  btn: { flex: 1, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
