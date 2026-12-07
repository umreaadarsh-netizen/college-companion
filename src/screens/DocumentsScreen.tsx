import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, Modal, TextInput, Image, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { colors } from '../theme/colors';
import {
  Folder, Doc, loadAll, saveFolders, saveDocs, uid, importFile, removeFile,
  kindOf, dateText, sizeText, palette,
} from '../features/documents/store';

type Draft = { uri: string; name: string; mime: string; size: number };
type Prompt = { title: string; initial: string; label: string; onSubmit: (v: string) => void } | null;

export default function DocumentsScreen() {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [ready, setReady] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const [addSheet, setAddSheet] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [saving, setSaving] = useState(false);

  const [menuDoc, setMenuDoc] = useState<Doc | null>(null);
  const [menuFolder, setMenuFolder] = useState<Folder | null>(null);
  const [viewer, setViewer] = useState<Doc | null>(null);
  const [prompt, setPrompt] = useState<Prompt>(null);
  const [promptText, setPromptText] = useState('');

  useEffect(() => {
    loadAll().then((r) => { setFolders(r.folders); setDocs(r.docs); setReady(true); });
  }, []);

  const updFolders = (f: Folder[]) => { setFolders(f); saveFolders(f); };
  const updDocs = (d: Doc[]) => { setDocs(d); saveDocs(d); };

  const folder = folders.find((f) => f.id === openId) || null;
  const list = docs.filter((d) => d.folderId === openId).sort((a, b) => b.added - a.added);
  const countOf = (id: string) => docs.filter((d) => d.folderId === id).length;

  function ask(title: string, label: string, initial: string, onSubmit: (v: string) => void) {
    setPromptText(initial);
    setPrompt({ title, label, initial, onSubmit });
  }

  // ---------- adding ----------
  async function fromCamera() {
    setAddSheet(false);
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) { Alert.alert('Camera permission needed', 'Allow camera access to take photos.'); return; }
    const r = await ImagePicker.launchCameraAsync({ quality: 0.85 });
    if (r.canceled || !r.assets?.length) return;
    const a = r.assets[0];
    startDraft({ uri: a.uri, name: a.fileName || 'photo.jpg', mime: a.mimeType || 'image/jpeg', size: a.fileSize || 0 });
  }

  async function fromGallery() {
    setAddSheet(false);
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
    if (r.canceled || !r.assets?.length) return;
    const a = r.assets[0];
    startDraft({ uri: a.uri, name: a.fileName || 'image.jpg', mime: a.mimeType || 'image/jpeg', size: a.fileSize || 0 });
  }

  async function fromFiles() {
    setAddSheet(false);
    const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, type: '*/*' });
    if (r.canceled || !r.assets?.length) return;
    const a = r.assets[0];
    startDraft({ uri: a.uri, name: a.name, mime: a.mimeType || '', size: a.size || 0 });
  }

  function startDraft(d: Draft) {
    setDraftTitle(d.name.replace(/\.[^.]+$/, ''));
    setDraft(d);
  }

  async function saveDraft() {
    if (!draft || !openId || saving) return;
    setSaving(true);
    try {
      const uri = await importFile(draft.uri, draft.name);
      const doc: Doc = {
        id: uid(),
        folderId: openId,
        title: draftTitle.trim() || draft.name,
        uri,
        kind: kindOf(draft.mime, draft.name),
        mime: draft.mime,
        size: draft.size,
        added: Date.now(),
      };
      updDocs([doc, ...docs]);
      setDraft(null);
    } catch {
      Alert.alert('Could not save', 'Something went wrong while saving this file. Please try again.');
    }
    setSaving(false);
  }

  // ---------- opening / sharing ----------
  async function share(d: Doc) {
    try {
      if (!(await Sharing.isAvailableAsync())) { Alert.alert('Sharing is not available on this device'); return; }
      await Sharing.shareAsync(d.uri, { mimeType: d.mime || undefined, dialogTitle: d.title });
    } catch {
      Alert.alert('Could not open this file');
    }
  }

  function open(d: Doc) {
    if (d.kind === 'image') setViewer(d);
    else share(d);
  }

  // ---------- doc actions ----------
  function renameDoc(d: Doc) {
    setMenuDoc(null);
    setTimeout(() => ask('Rename document', 'Title', d.title, (v) => {
      if (v.trim()) updDocs(docs.map((x) => (x.id === d.id ? { ...x, title: v.trim() } : x)));
    }), 250);
  }

  function deleteDoc(d: Doc) {
    setMenuDoc(null);
    Alert.alert('Delete document?', '"' + d.title + '" will be removed from this phone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { removeFile(d.uri); updDocs(docs.filter((x) => x.id !== d.id)); } },
    ]);
  }

  // ---------- folder actions ----------
  function newFolder() {
    ask('New folder', 'Folder name', '', (v) => {
      const name = v.trim();
      if (!name) return;
      const color = palette[folders.length % palette.length];
      updFolders([...folders, { id: uid(), name, icon: 'folder-outline', color }]);
    });
  }

  function renameFolder(f: Folder) {
    setMenuFolder(null);
    setTimeout(() => ask('Rename folder', 'Folder name', f.name, (v) => {
      if (v.trim()) updFolders(folders.map((x) => (x.id === f.id ? { ...x, name: v.trim() } : x)));
    }), 250);
  }

  function deleteFolder(f: Folder) {
    setMenuFolder(null);
    const n = countOf(f.id);
    Alert.alert(
      'Delete folder?',
      n > 0 ? '"' + f.name + '" and its ' + n + ' document' + (n > 1 ? 's' : '') + ' will be deleted.' : '"' + f.name + '" will be deleted.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete', style: 'destructive',
          onPress: () => {
            docs.filter((d) => d.folderId === f.id).forEach((d) => removeFile(d.uri));
            updDocs(docs.filter((d) => d.folderId !== f.id));
            updFolders(folders.filter((x) => x.id !== f.id));
          },
        },
      ]
    );
  }

  if (!ready) return <SafeAreaView edges={['top', 'left', 'right']} style={s.safe} />;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={s.safe}>
      {/* header */}
      <View style={s.top}>
        {folder && (
          <TouchableOpacity onPress={() => setOpenId(null)} style={s.back}>
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </TouchableOpacity>
        )}
        <Text style={s.title} numberOfLines={1}>{folder ? folder.name : 'Documents'}</Text>
      </View>

      {!folder ? (
        <ScrollView contentContainerStyle={s.grid} showsVerticalScrollIndicator={false}>
          {folders.map((f) => (
            <TouchableOpacity
              key={f.id}
              activeOpacity={0.8}
              style={s.fCard}
              onPress={() => setOpenId(f.id)}
              onLongPress={() => setMenuFolder(f)}
            >
              <View style={[s.fIcon, { backgroundColor: f.color + '26' }]}>
                <Ionicons name={f.icon as any} size={26} color={f.color} />
              </View>
              <Text style={s.fName} numberOfLines={1}>{f.name}</Text>
              <Text style={s.fCount}>{countOf(f.id)} file{countOf(f.id) === 1 ? '' : 's'}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity activeOpacity={0.8} style={[s.fCard, s.newCard]} onPress={newFolder}>
            <Ionicons name="add" size={30} color={colors.accent} />
            <Text style={[s.fName, { color: colors.accent, marginTop: 6 }]}>New folder</Text>
          </TouchableOpacity>
          <Text style={s.hint}>Tip: long-press a folder to rename or delete it.</Text>
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 6, paddingBottom: 110 }} showsVerticalScrollIndicator={false}>
            {list.length === 0 && (
              <View style={s.empty}>
                <Ionicons name="document-outline" size={34} color={colors.textDim} />
                <Text style={s.emptyText}>No documents here yet</Text>
                <Text style={s.emptySub}>Tap the + button to add one</Text>
              </View>
            )}
            {list.map((d) => (
              <TouchableOpacity key={d.id} activeOpacity={0.8} style={s.row} onPress={() => open(d)}>
                {d.kind === 'image' ? (
                  <Image source={{ uri: d.uri }} style={s.thumb} />
                ) : (
                  <View style={[s.thumb, s.thumbIcon, { backgroundColor: (folder.color) + '26' }]}>
                    <Ionicons name={d.kind === 'pdf' ? 'document-text' : 'document'} size={26} color={folder.color} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={s.dTitle} numberOfLines={1}>{d.title}</Text>
                  <Text style={s.dSub}>
                    {d.kind === 'pdf' ? 'PDF' : d.kind === 'image' ? 'Photo' : 'File'}
                    {sizeText(d.size) ? '  |  ' + sizeText(d.size) : ''}  |  {dateText(d.added)}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setMenuDoc(d)} style={s.dots} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                  <Ionicons name="ellipsis-vertical" size={20} color={colors.textDim} />
                </TouchableOpacity>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <TouchableOpacity activeOpacity={0.85} style={s.fab} onPress={() => setAddSheet(true)}>
            <Ionicons name="add" size={32} color="#fff" />
          </TouchableOpacity>
        </View>
      )}

      {/* add sheet */}
      <Modal visible={addSheet} transparent animationType="slide" onRequestClose={() => setAddSheet(false)}>
        <TouchableOpacity activeOpacity={1} style={s.sheetWrap} onPress={() => setAddSheet(false)}>
          <View style={s.sheet}>
            <Text style={s.sheetTitle}>Add document</Text>
            {[
              { l: 'Take a photo', i: 'camera', c: '#2979FF', f: fromCamera },
              { l: 'Choose from gallery', i: 'images', c: '#AB47BC', f: fromGallery },
              { l: 'Pick a PDF or file', i: 'document-attach', c: '#00E676', f: fromFiles },
            ].map((o) => (
              <TouchableOpacity key={o.l} style={s.opt} onPress={o.f}>
                <View style={[s.optIcon, { backgroundColor: o.c + '26' }]}>
                  <Ionicons name={o.i as any} size={22} color={o.c} />
                </View>
                <Text style={s.optText}>{o.l}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* title after picking */}
      <Modal visible={draft !== null} transparent animationType="fade" onRequestClose={() => setDraft(null)}>
        <View style={s.dialogWrap}>
          <View style={s.dialog}>
            <Text style={s.dTitleBig}>Save document</Text>
            {draft && kindOf(draft.mime, draft.name) === 'image' && <Image source={{ uri: draft.uri }} style={s.preview} />}
            <Text style={s.label}>Title</Text>
            <TextInput style={s.input} value={draftTitle} onChangeText={setDraftTitle} placeholder="e.g. 12th Marksheet" placeholderTextColor={colors.textDim} />
            <Text style={s.label}>Folder: {folder ? folder.name : ''}</Text>
            <View style={{ flexDirection: 'row', marginTop: 16 }}>
              <TouchableOpacity style={[s.btn, { backgroundColor: colors.border }]} onPress={() => setDraft(null)}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.btn, { backgroundColor: colors.accent, marginLeft: 10, opacity: saving ? 0.6 : 1 }]} onPress={saveDraft}>
                <Text style={{ color: '#fff', fontWeight: '700' }}>{saving ? 'Saving...' : 'Save'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* document menu */}
      <Modal visible={menuDoc !== null} transparent animationType="slide" onRequestClose={() => setMenuDoc(null)}>
        <TouchableOpacity activeOpacity={1} style={s.sheetWrap} onPress={() => setMenuDoc(null)}>
          <View style={s.sheet}>
            <Text style={s.sheetTitle} numberOfLines={1}>{menuDoc?.title}</Text>
            <TouchableOpacity style={s.opt} onPress={() => { const d = menuDoc!; setMenuDoc(null); setTimeout(() => share(d), 250); }}>
              <View style={[s.optIcon, { backgroundColor: '#2979FF26' }]}><Ionicons name="share-social" size={22} color="#2979FF" /></View>
              <Text style={s.optText}>Share / Open with</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.opt} onPress={() => renameDoc(menuDoc!)}>
              <View style={[s.optIcon, { backgroundColor: '#FFC40026' }]}><Ionicons name="create" size={22} color="#FFC400" /></View>
              <Text style={s.optText}>Rename</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.opt} onPress={() => deleteDoc(menuDoc!)}>
              <View style={[s.optIcon, { backgroundColor: '#FF525226' }]}><Ionicons name="trash" size={22} color="#FF5252" /></View>
              <Text style={[s.optText, { color: '#FF5252' }]}>Delete</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* folder menu */}
      <Modal visible={menuFolder !== null} transparent animationType="slide" onRequestClose={() => setMenuFolder(null)}>
        <TouchableOpacity activeOpacity={1} style={s.sheetWrap} onPress={() => setMenuFolder(null)}>
          <View style={s.sheet}>
            <Text style={s.sheetTitle} numberOfLines={1}>{menuFolder?.name}</Text>
            <TouchableOpacity style={s.opt} onPress={() => renameFolder(menuFolder!)}>
              <View style={[s.optIcon, { backgroundColor: '#FFC40026' }]}><Ionicons name="create" size={22} color="#FFC400" /></View>
              <Text style={s.optText}>Rename folder</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.opt} onPress={() => deleteFolder(menuFolder!)}>
              <View style={[s.optIcon, { backgroundColor: '#FF525226' }]}><Ionicons name="trash" size={22} color="#FF5252" /></View>
              <Text style={[s.optText, { color: '#FF5252' }]}>Delete folder</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* text prompt */}
      <Modal visible={prompt !== null} transparent animationType="fade" onRequestClose={() => setPrompt(null)}>
        <View style={s.dialogWrap}>
          <View style={s.dialog}>
            <Text style={s.dTitleBig}>{prompt?.title}</Text>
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

      {/* image viewer */}
      <Modal visible={viewer !== null} animationType="fade" onRequestClose={() => setViewer(null)}>
        <View style={s.viewer}>
          {viewer && <Image source={{ uri: viewer.uri }} style={{ flex: 1 }} resizeMode="contain" />}
          <View style={s.vBar}>
            <TouchableOpacity onPress={() => setViewer(null)} style={s.vBtn}>
              <Ionicons name="close" size={24} color="#fff" />
            </TouchableOpacity>
            <Text style={s.vTitle} numberOfLines={1}>{viewer?.title}</Text>
            <TouchableOpacity onPress={() => viewer && share(viewer)} style={s.vBtn}>
              <Ionicons name="share-social" size={22} color="#fff" />
            </TouchableOpacity>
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
  title: { color: colors.text, fontSize: 28, fontWeight: '800', flex: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 14, paddingTop: 4, paddingBottom: 40 },
  fCard: { width: '47%', margin: '1.5%', backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 16 },
  newCard: { alignItems: 'center', justifyContent: 'center', borderStyle: 'dashed', borderColor: colors.accent },
  fIcon: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  fName: { color: colors.text, fontSize: 15, fontWeight: '700' },
  fCount: { color: colors.textDim, fontSize: 12, marginTop: 3 },
  hint: { width: '100%', color: colors.textDim, fontSize: 12, textAlign: 'center', marginTop: 14 },
  empty: { alignItems: 'center', marginTop: 70 },
  emptyText: { color: colors.text, fontSize: 16, fontWeight: '700', marginTop: 10 },
  emptySub: { color: colors.textDim, fontSize: 13, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 12, marginBottom: 10 },
  thumb: { width: 52, height: 52, borderRadius: 12, marginRight: 12, backgroundColor: '#1E1E2A' },
  thumbIcon: { alignItems: 'center', justifyContent: 'center' },
  dTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  dSub: { color: colors.textDim, fontSize: 12, marginTop: 3 },
  dots: { paddingLeft: 10, paddingVertical: 6 },
  fab: { position: 'absolute', right: 20, bottom: 24, width: 60, height: 60, borderRadius: 30, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', elevation: 6 },
  sheetWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 30 },
  sheetTitle: { color: colors.text, fontSize: 18, fontWeight: '800', marginBottom: 10 },
  opt: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  optIcon: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginRight: 14 },
  optText: { color: colors.text, fontSize: 16, fontWeight: '600' },
  dialogWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'center', padding: 24 },
  dialog: { backgroundColor: colors.card, borderRadius: 20, padding: 20, borderWidth: 1, borderColor: colors.border },
  dTitleBig: { color: colors.text, fontSize: 20, fontWeight: '700', marginBottom: 8 },
  preview: { width: '100%', height: 150, borderRadius: 12, marginVertical: 8, backgroundColor: '#1E1E2A' },
  label: { color: colors.textDim, fontSize: 12, fontWeight: '600', marginTop: 10, marginBottom: 6 },
  input: { backgroundColor: '#1E1E2A', color: colors.text, borderRadius: 12, paddingHorizontal: 14, height: 46, fontSize: 16 },
  btn: { flex: 1, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  viewer: { flex: 1, backgroundColor: '#000' },
  vBar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', paddingTop: 36, paddingHorizontal: 12, paddingBottom: 10, backgroundColor: 'rgba(0,0,0,0.5)' },
  vBtn: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  vTitle: { flex: 1, color: '#fff', fontSize: 16, fontWeight: '700', marginHorizontal: 6 },
});
