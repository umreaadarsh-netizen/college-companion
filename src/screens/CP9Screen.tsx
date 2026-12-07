import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput, Image, Alert,
  KeyboardAvoidingView, Platform, ActivityIndicator, Linking, Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import * as Clipboard from 'expo-clipboard';
import { colors } from '../theme/colors';
import RichText from '../components/RichText';
import { buildAppContext } from '../utils/appContext';
import { Cp9Action, describeAction, executeCp9Action, parseActionFromReply } from '../utils/aiActions';
import { loadCustomSchedule } from '../utils/schedule';
import {
  DEFAULT_GEMINI_MODEL, ErrorKind, GeminiError, Msg,
  getKey, setKey, clearKey, listModels, pickDefault, ask, isProxyMode, getProxyUrl,
} from '../utils/gemini';

type UiMsg = {
  id: string;
  role: 'user' | 'model';
  text: string;
  hasImage?: boolean;
  thumb?: string;
  error?: boolean;
  errorKind?: ErrorKind;
  failed?: boolean;
  retryPrompt?: string;
  retryImage?: Pending;
  action?: Cp9Action;
  actionDone?: string;
};
type Pending = { uri: string; mime: string; data: string };
type Settings = { model: string; style: 'short' | 'detailed' };

const CHAT_KEY = 'cp9_chat_v1';
const SET_KEY = 'cp9_settings_v1';
const PURPLE = '#6C4CF0';
const uid = () => Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);

const SUGGEST = [
  { l: 'Which class is going on right now?', send: true },
  { l: 'How is my attendance and what can I skip?', send: true },
  { l: 'What exams or assignments are coming up?', send: true },
  { l: "Explain Newton's rings in simple words", send: true },
  { l: 'Help me write a C program for: ', send: false },
];

const QUICK_CHIPS = [
  { l: 'Class now?', p: 'Which class is going on right now, and what is next?' },
  { l: 'Attendance', p: 'Check my attendance and tell me which subjects are safe or low.' },
  { l: 'Quiz me', p: 'Quiz me with 5 MCQs from my subjects, one question at a time or with answers at the end.' },
  { l: 'My notes', p: 'Summarize what notes I have saved in the app.' },
];

async function buildSystem(style: 'short' | 'detailed') {
  await loadCustomSchedule();
  const appData = await buildAppContext(new Date());
  return [
    'You are CP9, the personal AI assistant built inside the College Companion app.',
    'You have direct, live access to everything currently inside the student’s College Companion app (their ongoing/next class, full weekly timetable, attendance, assignments, academic calendar, SGPA/CGPA, expenses, notes, documents, study timer stats, formulas, and reminders).',
    'Be friendly, clear and encouraging, like a smart senior who knows both their studies and their app data. Use simple English.',
    'When the student asks about their ongoing class, next class, timetable, teacher, room, attendance, assignments, upcoming exams/dates, GPA, budget/expenses, notes, documents, or study stats, answer directly and accurately using the LIVE COLLEGE COMPANION APP DATA below.',
    'Never guess or invent app data that is not listed below. If a section is empty (for example no assignments or expenses recorded yet), state that clearly.',
    'APP ACTIONS: Only when the student explicitly asks you to save or update something in their app (mark attendance, add an assignment, log an expense/income, or save a note), include ONE valid JSON tag at the very end of your reply in this exact format:',
    '<cp9_action>{"type":"mark_attendance","subject":"Physics","status":"P"}</cp9_action>',
    'Supported action schemas:',
    '- {"type":"mark_attendance","subject":"Physics|Maths|BME|Mechanical|Civil|PFPS","status":"P|A"}',
    '- {"type":"add_assignment","title":"...","subject":"Physics|Maths|BME|Mechanical|Civil|PFPS|Other","kind":"Assignment|Lab file|Project|Test|Other","due":"YYYY-MM-DD","note":""}',
    '- {"type":"add_expense","entryType":"out|in","amount":50,"cat":"Food|Travel|Books|Fees|Recharge|Fun|Shopping|Pocket money|Scholarship|Other","note":""}',
    '- {"type":"add_note","subject":"Physics|Maths|BME|Mechanical|Civil|PFPS","unitName":"Unit 1","title":"...","body":"..."}',
    'Do not emit <cp9_action> unless the user explicitly asks to add, log, save, or mark something.',
    style === 'short'
      ? 'Keep answers short and to the point, under about 150 words, unless the student asks for full details or a full schedule.'
      : 'Explain step by step with a worked example or full breakdown when it helps.',
    'For maths and physics problems, show the method step by step so the student understands it, and state the final answer clearly.',
    'For C programs, give clean, correct code in a code block, then explain it briefly.',
    'Write math in plain text or unicode (for example x^2, sqrt(x), pi). Never use LaTeX or dollar signs.',
    'If a photo is shared, read it carefully first. If you cannot read something, say so instead of guessing.',
    'If you are not sure about something, say so honestly.',
    '',
    appData,
  ].join('\n');
}

function ThinkingDots() {
  const [dots] = useState(() => [new Animated.Value(0.3), new Animated.Value(0.3), new Animated.Value(0.3)]);

  useEffect(() => {
    const anims = dots.map((dot, idx) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(idx * 160),
          Animated.timing(dot, { toValue: 1, duration: 320, useNativeDriver: true }),
          Animated.timing(dot, { toValue: 0.3, duration: 320, useNativeDriver: true }),
          Animated.delay((2 - idx) * 160),
        ])
      )
    );
    anims.forEach((a) => a.start());
    return () => anims.forEach((a) => a.stop());
  }, [dots]);

  return (
    <View style={s.dotsRow}>
      {dots.map((opacity, i) => (
        <Animated.View key={i} style={[s.animDot, { opacity }]} />
      ))}
    </View>
  );
}

export default function CP9Screen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const scroll = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const busyRef = useRef(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const proxyMode = isProxyMode();
  const [key, setKeyState] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<Settings>({ model: DEFAULT_GEMINI_MODEL, style: 'short' });
  const [msgs, setMsgs] = useState<UiMsg[]>([]);
  const [input, setInput] = useState('');
  const [img, setImg] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);

  const [showSettings, setShowSettings] = useState(false);
  const [editingKey, setEditingKey] = useState(false);
  const [keyInput, setKeyInput] = useState('');
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState('');
  const [models, setModels] = useState<string[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const connected = proxyMode || Boolean(key);

  useEffect(() => {
    return () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const k = await getKey();
      if (!active) return;
      setKeyState(k);

      let savedModel = DEFAULT_GEMINI_MODEL;
      let savedStyle: Settings['style'] = 'short';
      try {
        const st = await AsyncStorage.getItem(SET_KEY);
        if (st) {
          const parsed = JSON.parse(st);
          if (typeof parsed.model === 'string' && parsed.model.trim()) savedModel = parsed.model.trim();
          if (parsed.style === 'detailed' || parsed.style === 'short') savedStyle = parsed.style;
        }
        const ch = await AsyncStorage.getItem(CHAT_KEY);
        if (ch && active) {
          const parsedChat = JSON.parse(ch);
          if (Array.isArray(parsedChat)) setMsgs(parsedChat);
        }
      } catch {}

      if (active) setSettings({ model: savedModel, style: savedStyle });

      if (proxyMode || k) {
        try {
          const available = await listModels(k);
          if (!active) return;
          setModels(available);
          if (available.length > 0 && available.indexOf(savedModel) < 0) {
            const validModel = pickDefault(available);
            setSettings({ model: validModel, style: savedStyle });
            AsyncStorage.setItem(SET_KEY, JSON.stringify({ model: validModel, style: savedStyle })).catch(() => {});
          }
        } catch {}
      }
      if (active) setReady(true);
    })();
    return () => { active = false; };
  }, [proxyMode]);

  // Auto-scroll smoothly whenever a new message arrives or thinking indicator opens
  useEffect(() => {
    const id = setTimeout(() => {
      scroll.current?.scrollToEnd({ animated: true });
    }, 60);
    return () => clearTimeout(id);
  }, [msgs.length, busy]);

  // A Home chip can open CP9 with a ready-made prompt
  const promptParam = route.params?.prompt;
  useFocusEffect(
    useCallback(() => {
      if (promptParam) {
        setInput(String(promptParam));
        setShowSettings(false);
        nav.setParams({ prompt: undefined, stamp: undefined });
      }
    }, [nav, promptParam])
  );

  const saveSettings = (next: Settings) => {
    setSettings(next);
    AsyncStorage.setItem(SET_KEY, JSON.stringify(next)).catch(() => {});
  };

  const persist = (m: UiMsg[]) => {
    const keep = m
      .filter((x) => !x.error && !x.failed)
      .slice(-60)
      .map((x) => ({ id: x.id, role: x.role, text: x.text, hasImage: x.hasImage }));
    AsyncStorage.setItem(CHAT_KEY, JSON.stringify(keep)).catch(() => {});
  };

  // ---------- key and models ----------
  async function refreshModels(k: string | null, keepCurrent: boolean) {
    const list = await listModels(k);
    setModels(list);
    if (list.length === 0) throw new Error('No chat models were found for this configuration.');
    if (!keepCurrent || list.indexOf(settings.model) < 0) {
      saveSettings({ ...settings, model: pickDefault(list) });
    }
  }

  async function handleSaveKey() {
    const k = keyInput.trim();
    if (k.length < 20) {
      setKeyError('That does not look like a full Gemini API key. Copy it again from Google AI Studio.');
      return;
    }
    setKeyBusy(true);
    setKeyError('');
    try {
      await refreshModels(k, false);
      await setKey(k);
      setKeyState(k);
      setKeyInput('');
      setEditingKey(false);
      setShowSettings(false);
    } catch (e: any) {
      setKeyError(e && e.message ? e.message : 'Could not validate this API key.');
    } finally {
      setKeyBusy(false);
    }
  }

  function handleRemoveKey() {
    Alert.alert('Remove your key?', 'CP9 will stop working until you add a key again.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          await clearKey();
          setKeyState(null);
          setEditingKey(false);
          setModels([]);
        },
      },
    ]);
  }

  async function reloadModels() {
    if (!connected) return;
    setKeyBusy(true);
    setKeyError('');
    try {
      await refreshModels(key, true);
    } catch (e: any) {
      setKeyError(e && e.message ? e.message : 'Could not load models.');
    } finally {
      setKeyBusy(false);
    }
  }

  // ---------- photo ----------
  async function takePhoto() {
    try {
      const p = await ImagePicker.requestCameraPermissionsAsync();
      if (!p.granted) {
        Alert.alert('Camera permission needed', 'Allow camera access to take a photo.');
        return;
      }
      const r = await ImagePicker.launchCameraAsync({ quality: 0.5, base64: true });
      grab(r);
    } catch {
      Alert.alert('Camera unavailable', 'Could not open the camera on this device.');
    }
  }

  async function pickPhoto() {
    try {
      const p = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!p.granted) {
        Alert.alert('Gallery permission needed', 'Allow photo library access to pick an image.');
        return;
      }
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.5, base64: true });
      grab(r);
    } catch {
      Alert.alert('Gallery unavailable', 'Could not open the photo library on this device.');
    }
  }

  function grab(r: ImagePicker.ImagePickerResult) {
    if (r.canceled || !r.assets || !r.assets.length) return;
    const a = r.assets[0];
    if (!a.base64) {
      Alert.alert('Could not read that photo', 'Please try another image.');
      return;
    }
    setImg({ uri: a.uri, mime: a.mimeType || 'image/jpeg', data: a.base64 });
  }

  function addPhoto() {
    if (busy) return;
    Alert.alert('Add a photo', 'Show CP9 a question, a diagram or your code.', [
      { text: 'Camera', onPress: takePhoto },
      { text: 'Gallery', onPress: pickPhoto },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  // ---------- chat ----------
  async function send(preset?: string, retry?: { errorId: string; prompt: string; image?: Pending }) {
    if (busyRef.current) return;
    const rawText = retry ? retry.prompt : preset !== undefined ? preset : input;
    const t = rawText.trim();
    const attachedImg = retry ? retry.image || null : img;

    if (!t && !attachedImg) return;
    if (!connected) {
      setShowSettings(true);
      return;
    }

    busyRef.current = true;
    setBusy(true);

    let baseMsgs = msgs;
    if (retry) {
      // Remove the failed error bubble (and its immediately preceding failed user bubble) before retrying
      const errIdx = baseMsgs.findIndex((m) => m.id === retry.errorId);
      baseMsgs = baseMsgs.filter((m, idx) => {
        if (m.id === retry.errorId) return false;
        if (errIdx > 0 && idx === errIdx - 1 && m.failed) return false;
        return true;
      });
    } else {
      setInput('');
      setImg(null);
    }

    const mine: UiMsg = {
      id: uid(),
      role: 'user',
      text: t,
      hasImage: Boolean(attachedImg),
      thumb: attachedImg ? attachedImg.uri : undefined,
    };
    const next = baseMsgs.concat([mine]);
    setMsgs(next);

    try {
      const usable = next.filter((m) => !m.error && !m.failed).slice(-14);
      const hist: Msg[] = usable.map((m) => ({
        role: m.role,
        text: m.text || (m.hasImage ? '[photo]' : ''),
        image: m.id === mine.id && attachedImg ? { mime: attachedImg.mime, data: attachedImg.data } : undefined,
      }));

      const system = await buildSystem(settings.style);
      const result = await ask(key, settings.model, system, hist);

      if (result.model && result.model !== settings.model) {
        saveSettings({ ...settings, model: result.model });
      }

      const parsed = parseActionFromReply(result.text);
      const out = next.concat([{
        id: uid(),
        role: 'model',
        text: parsed.text || 'Here is the action ready to save:',
        action: parsed.action,
      }]);
      setMsgs(out);
      persist(out);
    } catch (e: any) {
      const errKind: ErrorKind = e instanceof GeminiError ? e.kind : 'unknown';
      const errMessage = e && e.message ? String(e.message) : 'Something went wrong. Please tap Retry.';
      const marked = next.map((m) => (m.id === mine.id ? { ...m, failed: true } : m));
      const withErr = marked.concat([
        {
          id: uid(),
          role: 'model',
          text: errMessage,
          error: true,
          errorKind: errKind,
          retryPrompt: t,
          retryImage: attachedImg || undefined,
        },
      ]);
      setMsgs(withErr);
      persist(baseMsgs);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function newChat() {
    if (msgs.length === 0 || busy) return;
    Alert.alert('Start a new chat?', 'The current conversation will be cleared.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: () => { setMsgs([]); persist([]); } },
    ]);
  }

  async function copy(m: UiMsg) {
    try {
      await Clipboard.setStringAsync(m.text);
      setCopied(m.id);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(null), 1500);
    } catch {}
  }

  async function runAction(m: UiMsg) {
    if (!m.action || m.actionDone) return;
    try {
      const summary = await executeCp9Action(m.action);
      const updated = msgs.map((x) => (x.id === m.id ? { ...x, actionDone: summary } : x));
      setMsgs(updated);
      persist(updated);
    } catch (e: any) {
      Alert.alert('Could not apply action', e && e.message ? e.message : 'Please try again.');
    }
  }

  if (!ready) return <SafeAreaView edges={['top', 'left', 'right']} style={s.safe} />;

  const needsSetup = !connected;
  const showKeyEditor = !key || editingKey;

  // ================= SETTINGS =================
  const settingsView = (
    <ScrollView
      contentContainerStyle={{ padding: 20, paddingBottom: 60 }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {proxyMode ? (
        <View>
          <Text style={s.group}>BACKEND PROXY</Text>
          <View style={s.box}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Ionicons name="shield-checkmark" size={22} color="#00E676" />
              <Text style={s.keySaved}>Connected via secure server proxy</Text>
            </View>
            <Text style={[s.help, { marginTop: 8 }]}>
              Endpoint: {getProxyUrl()}{'\n'}Your Gemini API key stays on the server and is never stored in the app bundle.
            </Text>
          </View>
        </View>
      ) : (
        <View>
          <Text style={s.group}>GEMINI API KEY</Text>
          {!showKeyEditor && key ? (
            <View style={s.box}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Ionicons name="shield-checkmark" size={22} color="#00E676" />
                <Text style={s.keySaved}>Key saved securely on device (ends in {key.slice(-4)})</Text>
              </View>
              <View style={{ flexDirection: 'row', marginTop: 12 }}>
                <TouchableOpacity style={[s.smallBtn, { flex: 1 }]} onPress={() => { setEditingKey(true); setKeyError(''); }}>
                  <Text style={s.smallBtnText}>Replace key</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[s.smallBtn, { flex: 1, marginLeft: 10 }]} onPress={handleRemoveKey}>
                  <Text style={[s.smallBtnText, { color: '#FF5252' }]}>Remove key</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={s.box}>
              <Text style={s.help}>
                1. Open Google AI Studio and create a free API key.{'\n'}
                2. Paste it below. On mobile it is saved in encrypted storage.{'\n'}
                {'\n'}Or configure EXPO_PUBLIC_AI_PROXY_URL to route through the backend proxy instead.
              </Text>
              {Platform.OS === 'web' && (
                <Text style={[s.help, { color: '#FFC400', marginTop: 8 }]}>
                  Web note: For security, keys entered in the browser are kept in session memory only. Use the backend proxy (`npm run proxy`) for persistent web setup.
                </Text>
              )}
              <TouchableOpacity style={s.linkBtn} onPress={() => Linking.openURL('https://aistudio.google.com/apikey')}>
                <Ionicons name="open-outline" size={16} color={colors.accent} />
                <Text style={s.linkText}>Get a free key (aistudio.google.com)</Text>
              </TouchableOpacity>
              <TextInput
                style={s.input}
                value={keyInput}
                onChangeText={setKeyInput}
                placeholder="Paste your Gemini API key here"
                placeholderTextColor={colors.textDim}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
              />
              <View style={{ flexDirection: 'row', marginTop: 12 }}>
                {editingKey && key && (
                  <TouchableOpacity
                    style={[s.smallBtn, { flex: 1, height: 50, marginRight: 10 }]}
                    onPress={() => { setEditingKey(false); setKeyInput(''); setKeyError(''); }}
                  >
                    <Text style={s.smallBtnText}>Cancel</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={[s.primary, { flex: 1, marginTop: 0 }, keyBusy && { opacity: 0.6 }]} disabled={keyBusy} onPress={handleSaveKey}>
                  {keyBusy ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>Verify & save key</Text>}
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      )}
      {keyError !== '' && <Text style={s.error}>{keyError}</Text>}

      {connected && (
        <View>
          <Text style={[s.group, { marginTop: 22 }]}>MODEL</Text>
          <View style={s.box}>
            <Text style={s.help}>
              Active model: <Text style={{ color: colors.text, fontWeight: '800' }}>{settings.model}</Text>{'\n'}
              Flash-Lite models have the most generous free limits. Standard Flash models handle harder reasoning.
            </Text>
            {models.length > 0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 }}>
                {models.slice(0, 10).map((m) => (
                  <TouchableOpacity
                    key={m}
                    onPress={() => saveSettings({ ...settings, model: m })}
                    style={[s.chip, settings.model === m && { backgroundColor: PURPLE, borderColor: PURPLE }]}
                  >
                    <Text style={{ color: settings.model === m ? '#fff' : colors.text, fontSize: 12, fontWeight: '700' }}>{m}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            <TouchableOpacity style={[s.smallBtn, { marginTop: 12 }, keyBusy && { opacity: 0.6 }]} disabled={keyBusy} onPress={reloadModels}>
              {keyBusy ? <ActivityIndicator color={colors.accent} /> : <Text style={s.smallBtnText}>{models.length ? 'Refresh model list' : 'Load available models'}</Text>}
            </TouchableOpacity>
          </View>

          <Text style={[s.group, { marginTop: 22 }]}>ANSWER STYLE</Text>
          <View style={{ flexDirection: 'row' }}>
            {(['short', 'detailed'] as const).map((st) => (
              <TouchableOpacity
                key={st}
                onPress={() => saveSettings({ ...settings, style: st })}
                style={[s.styleBtn, settings.style === st && { backgroundColor: PURPLE, borderColor: PURPLE }]}
              >
                <Text style={{ color: settings.style === st ? '#fff' : colors.text, fontWeight: '800' }}>
                  {st === 'short' ? 'Short & concise' : 'Detailed step-by-step'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={s.privacy}>
            {`What you type, and any photo you send, goes to Google's Gemini to generate an answer. Avoid sending Aadhaar numbers, passwords, or private documents. CP9 requires an internet connection.`}
          </Text>
        </View>
      )}
    </ScrollView>
  );

  const canSend = Boolean(input.trim() || img) && !busy && !needsSetup;

  // ================= CHAT =================
  const chatView = (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
    >
      <View style={{ flex: 1 }}>
        <ScrollView
          ref={scroll}
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 16, paddingBottom: 16 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={100}
          onScroll={(e) => {
            const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
            const nearBottom = layoutMeasurement.height + contentOffset.y >= contentSize.height - 80;
            setShowScrollBottom(!nearBottom && msgs.length > 3);
          }}
        >
          {msgs.length === 0 && (
            <View style={s.hello}>
              <View style={s.bigLogo}><Ionicons name="sparkles" size={32} color="#fff" /></View>
              <Text style={s.helloTitle}>Hi, I am CP9</Text>
              <Text style={s.helloSub}>
                Ask doubts in Physics, Maths, Mechanics, Civil, BME, or C programming. Follow-up questions keep context automatically.
              </Text>
              {needsSetup ? (
                <TouchableOpacity style={s.primary} onPress={() => setShowSettings(true)}>
                  <Text style={s.primaryText}>Connect Gemini to start</Text>
                </TouchableOpacity>
              ) : (
                <View style={{ width: '100%', marginTop: 18 }}>
                  {SUGGEST.map((x) => (
                    <TouchableOpacity key={x.l} style={s.suggest} activeOpacity={0.8} onPress={() => (x.send ? send(x.l) : setInput(x.l))}>
                      <Text style={s.suggestText}>{x.l}</Text>
                      <Ionicons name={x.send ? 'arrow-up-circle' : 'create-outline'} size={20} color="#B39DFF" />
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          )}

          {msgs.map((m) =>
            m.role === 'user' ? (
              <View key={m.id} style={s.userRow}>
                <View style={[s.userBubble, m.failed && { opacity: 0.72 }]}>
                  {m.thumb ? <Image source={{ uri: m.thumb }} style={s.thumb} /> : m.hasImage ? <Text style={s.photoNote}>[photo]</Text> : null}
                  {m.text !== '' && <Text style={s.userText}>{m.text}</Text>}
                </View>
              </View>
            ) : (
              <View key={m.id} style={s.botRow}>
                <View style={[s.botDot, m.error && { backgroundColor: '#B71C1C' }]}>
                  <Ionicons name={m.error ? 'alert-circle' : 'sparkles'} size={14} color="#fff" />
                </View>
                <View style={[s.botBubble, m.error && s.errBubble]}>
                  {m.error ? <Text style={s.errText}>{m.text}</Text> : <RichText text={m.text} />}
                  {m.action && (() => {
                    const info = describeAction(m.action);
                    return (
                      <View style={[s.actionCard, m.actionDone ? { borderColor: '#00E67655', backgroundColor: '#0F2E1D' } : null]}>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                          <Ionicons name={info.icon as any} size={20} color={m.actionDone ? '#00E676' : '#B39DFF'} />
                          <View style={{ flex: 1, marginLeft: 10 }}>
                            <Text style={s.actionTitle}>{info.title}</Text>
                            <Text style={s.actionSub}>{m.actionDone || info.subtitle}</Text>
                          </View>
                        </View>
                        {!m.actionDone ? (
                          <TouchableOpacity style={s.actionBtn} onPress={() => runAction(m)}>
                            <Ionicons name="checkmark-circle-outline" size={16} color="#fff" />
                            <Text style={s.actionBtnText}>Confirm & Save</Text>
                          </TouchableOpacity>
                        ) : (
                          <Text style={s.actionDoneText}>Saved to app ✓</Text>
                        )}
                      </View>
                    );
                  })()}
                  {m.error ? (
                    <View style={s.errActions}>
                      {(m.retryPrompt || m.retryImage) && (
                        <TouchableOpacity
                          onPress={() => send(undefined, { errorId: m.id, prompt: m.retryPrompt || '', image: m.retryImage })}
                          style={[s.copyBtn, { marginRight: 16 }]}
                        >
                          <Ionicons name="refresh" size={15} color="#B39DFF" />
                          <Text style={[s.copyText, { color: '#B39DFF' }]}>Retry</Text>
                        </TouchableOpacity>
                      )}
                      {(m.errorKind === 'auth' || m.errorKind === 'model' || !m.errorKind) && (
                        <TouchableOpacity onPress={() => setShowSettings(true)} style={s.copyBtn}>
                          <Ionicons name="settings-outline" size={15} color={colors.accent} />
                          <Text style={s.copyText}>Open settings</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  ) : (
                    <TouchableOpacity onPress={() => copy(m)} style={s.copyBtn}>
                      <Ionicons name={copied === m.id ? 'checkmark' : 'copy-outline'} size={15} color={copied === m.id ? '#00E676' : colors.textDim} />
                      <Text style={[s.copyText, { color: copied === m.id ? '#00E676' : colors.textDim }]}>
                        {copied === m.id ? 'Copied' : 'Copy'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            )
          )}

          {busy && (
            <View style={s.botRow}>
              <View style={s.botDot}><Ionicons name="sparkles" size={14} color="#fff" /></View>
              <View style={[s.botBubble, s.thinkingBubble]}>
                <ThinkingDots />
                <Text style={s.thinking}>CP9 is thinking...</Text>
              </View>
            </View>
          )}
        </ScrollView>

        {showScrollBottom && (
          <TouchableOpacity style={s.scrollBtn} activeOpacity={0.85} onPress={() => scroll.current?.scrollToEnd({ animated: true })}>
            <Ionicons name="arrow-down" size={18} color="#fff" />
          </TouchableOpacity>
        )}
      </View>

      {msgs.length > 0 && connected && !busy && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.quickBar} contentContainerStyle={{ paddingHorizontal: 12 }}>
          {QUICK_CHIPS.map((c) => (
            <TouchableOpacity key={c.l} style={s.quickChip} onPress={() => send(c.p)}>
              <Text style={s.quickChipText}>{c.l}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {img && (
        <View style={s.preview}>
          <Image source={{ uri: img.uri }} style={s.previewImg} />
          <Text style={s.previewText}>Photo ready to send</Text>
          <TouchableOpacity onPress={() => setImg(null)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Ionicons name="close-circle" size={24} color={colors.textDim} />
          </TouchableOpacity>
        </View>
      )}

      <View style={s.inputBar}>
        <TouchableOpacity style={[s.attach, (busy || needsSetup) && { opacity: 0.5 }]} onPress={addPhoto} disabled={busy || needsSetup}>
          <Ionicons name="camera" size={22} color={colors.textDim} />
        </TouchableOpacity>
        <TextInput
          style={s.textIn}
          value={input}
          onChangeText={setInput}
          placeholder={needsSetup ? 'Connect Gemini in settings first' : 'Ask CP9 a question...'}
          placeholderTextColor={colors.textDim}
          multiline
          maxLength={4000}
          editable={!needsSetup && !busy}
        />
        <TouchableOpacity style={[s.send, !canSend && { opacity: 0.35 }]} onPress={() => send()} disabled={!canSend}>
          {busy ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="arrow-up" size={22} color="#fff" />}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={s.safe}>
      <View style={s.top}>
        <TouchableOpacity onPress={() => (showSettings ? setShowSettings(false) : nav.navigate('Home'))} style={s.iconBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <View style={s.logo}><Ionicons name="sparkles" size={16} color="#fff" /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>{showSettings ? 'CP9 settings' : 'CP9'}</Text>
          {!showSettings && (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 1 }}>
              <View style={[s.statusDot, { backgroundColor: connected ? '#00E676' : '#FF5252' }]} />
              <Text style={s.model} numberOfLines={1}>
                {needsSetup ? 'Not connected' : (proxyMode ? 'Proxy • ' : '') + settings.model}
              </Text>
            </View>
          )}
        </View>
        {!showSettings && (
          <TouchableOpacity onPress={newChat} style={[s.iconBtn, (msgs.length === 0 || busy) && { opacity: 0.4 }]} disabled={msgs.length === 0 || busy}>
            <Ionicons name="create-outline" size={22} color={colors.text} />
          </TouchableOpacity>
        )}
        {!showSettings && (
          <TouchableOpacity onPress={() => setShowSettings(true)} style={s.iconBtn}>
            <Ionicons name="settings-outline" size={22} color={colors.text} />
          </TouchableOpacity>
        )}
      </View>
      {showSettings ? settingsView : chatView}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingTop: 6, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  iconBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 32, height: 32, borderRadius: 10, backgroundColor: PURPLE, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  title: { color: colors.text, fontSize: 18, fontWeight: '900', letterSpacing: 0.5 },
  statusDot: { width: 6, height: 6, borderRadius: 3, marginRight: 6 },
  model: { color: colors.textDim, fontSize: 11 },
  hello: { alignItems: 'center', paddingTop: 28, paddingHorizontal: 10 },
  bigLogo: { width: 72, height: 72, borderRadius: 22, backgroundColor: PURPLE, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  helloTitle: { color: colors.text, fontSize: 24, fontWeight: '900' },
  helloSub: { color: colors.textDim, fontSize: 14, textAlign: 'center', lineHeight: 20, marginTop: 6 },
  suggest: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1A1530', borderRadius: 14, borderWidth: 1, borderColor: '#5B3FD455', padding: 14, marginBottom: 8 },
  suggestText: { flex: 1, color: '#D8CFFF', fontSize: 14, fontWeight: '600', paddingRight: 8 },
  userRow: { alignItems: 'flex-end', marginBottom: 12 },
  userBubble: { maxWidth: '85%', backgroundColor: PURPLE, borderRadius: 18, borderBottomRightRadius: 4, padding: 12 },
  userText: { color: '#fff', fontSize: 15, lineHeight: 21 },
  thumb: { width: 160, height: 120, borderRadius: 10, marginBottom: 8 },
  photoNote: { color: '#E6DEFF', fontSize: 13, marginBottom: 4 },
  botRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 },
  botDot: { width: 26, height: 26, borderRadius: 9, backgroundColor: PURPLE, alignItems: 'center', justifyContent: 'center', marginRight: 8, marginTop: 2 },
  botBubble: { flex: 1, backgroundColor: colors.card, borderRadius: 18, borderTopLeftRadius: 4, borderWidth: 1, borderColor: colors.border, padding: 13 },
  errBubble: { borderColor: '#FF525266', backgroundColor: '#2A1518' },
  errText: { color: '#FFB4B4', fontSize: 14, lineHeight: 20 },
  errActions: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  copyBtn: { flexDirection: 'row', alignItems: 'center', marginTop: 8, alignSelf: 'flex-start' },
  copyText: { color: colors.accent, fontSize: 12, fontWeight: '700', marginLeft: 5 },
  thinkingBubble: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  dotsRow: { flexDirection: 'row', alignItems: 'center', marginRight: 10 },
  animDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: '#B39DFF', marginHorizontal: 2 },
  thinking: { color: colors.textDim, fontSize: 14, fontWeight: '600' },
  scrollBtn: {
    position: 'absolute', right: 16, bottom: 12, width: 38, height: 38, borderRadius: 19,
    backgroundColor: PURPLE, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: '#8B72FF',
  },
  preview: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, marginHorizontal: 12, marginBottom: 6, borderRadius: 14, padding: 8, borderWidth: 1, borderColor: colors.border },
  previewImg: { width: 44, height: 44, borderRadius: 8, marginRight: 10 },
  previewText: { flex: 1, color: colors.text, fontSize: 13, fontWeight: '600' },
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background },
  attach: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#1E1E2A', alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  textIn: { flex: 1, maxHeight: 120, minHeight: 42, backgroundColor: '#1E1E2A', color: colors.text, borderRadius: 21, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 11, fontSize: 15 },
  send: { width: 42, height: 42, borderRadius: 21, backgroundColor: PURPLE, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  group: { color: colors.textDim, fontSize: 12, fontWeight: '800', letterSpacing: 1.3, marginBottom: 8 },
  box: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14 },
  help: { color: colors.textDim, fontSize: 13, lineHeight: 20 },
  keySaved: { color: colors.text, fontSize: 14, fontWeight: '600', marginLeft: 10, flex: 1 },
  linkBtn: { flexDirection: 'row', alignItems: 'center', marginTop: 10, marginBottom: 12 },
  linkText: { color: colors.accent, fontSize: 13, fontWeight: '700', marginLeft: 6 },
  input: { backgroundColor: '#1E1E2A', color: colors.text, borderRadius: 12, paddingHorizontal: 14, height: 48, fontSize: 15 },
  primary: { height: 50, borderRadius: 14, backgroundColor: PURPLE, alignItems: 'center', justifyContent: 'center', marginTop: 12, paddingHorizontal: 20 },
  primaryText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  smallBtn: { height: 42, borderRadius: 12, backgroundColor: '#1E1E2A', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  smallBtnText: { color: colors.accent, fontWeight: '700', fontSize: 13 },
  error: { color: '#FF8A8A', fontSize: 13, lineHeight: 19, marginTop: 10 },
  chip: { borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: '#1E1E2A', paddingHorizontal: 10, paddingVertical: 8, marginRight: 8, marginBottom: 8 },
  styleBtn: { flex: 1, height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  privacy: { color: colors.textDim, fontSize: 12, lineHeight: 18, marginTop: 22 },
  actionCard: { marginTop: 10, borderRadius: 12, borderWidth: 1, borderColor: '#5B3FD466', backgroundColor: '#1A1530', padding: 10 },
  actionTitle: { color: colors.text, fontSize: 13, fontWeight: '800' },
  actionSub: { color: colors.textDim, fontSize: 11, marginTop: 2 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: PURPLE, borderRadius: 10, height: 36, marginTop: 10 },
  actionBtnText: { color: '#fff', fontSize: 12, fontWeight: '800', marginLeft: 6 },
  actionDoneText: { color: '#00E676', fontSize: 12, fontWeight: '800', marginTop: 8 },
  quickBar: { maxHeight: 42, marginBottom: 4 },
  quickChip: { backgroundColor: '#1A1530', borderRadius: 16, borderWidth: 1, borderColor: '#5B3FD455', paddingHorizontal: 12, paddingVertical: 6, marginRight: 8, justifyContent: 'center' },
  quickChipText: { color: '#D8CFFF', fontSize: 12, fontWeight: '700' },
});
