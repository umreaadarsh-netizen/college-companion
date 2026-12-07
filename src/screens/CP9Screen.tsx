import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput, Image, Alert,
  KeyboardAvoidingView, Platform, ActivityIndicator, Linking, Animated, Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import * as Clipboard from 'expo-clipboard';
import * as Speech from 'expo-speech';
import {
  RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder,
} from 'expo-audio';
import { File } from 'expo-file-system';
import { colors } from '../theme/colors';
import RichText from '../components/RichText';
import { buildAppContext } from '../utils/appContext';
import { Cp9Action, describeAction, executeCp9Action, parseActionFromReply } from '../utils/aiActions';
import { loadCustomSchedule } from '../utils/schedule';
import {
  DEFAULT_GEMINI_MODEL, ErrorKind, GeminiError, Msg,
  getKey, setKey, clearKey, listModels, pickDefault, ask, isProxyMode, getProxyUrl, speechCleanText,
} from '../utils/gemini';

type UiMsg = {
  id: string;
  role: 'user' | 'model';
  text: string;
  hasImage?: boolean;
  hasAudio?: boolean;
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
type Settings = { model: string; style: 'short' | 'detailed'; autoSpeak: boolean };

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

const DIAGRAM_PROMPT_PREFIX =
  '[DIAGRAM / FBD ANALYSIS MODE]\nCarefully inspect this diagram (Mechanical Free-Body Diagram, Civil beam/truss, Physics ray/interference diagram, or C flowchart). First list every visible force, angle, label, sign convention, or component; then derive the equations step by step and state the final result clearly.\n\n';

async function buildSystem(style: 'short' | 'detailed') {
  await loadCustomSchedule();
  const appData = await buildAppContext(new Date());
  return [
    'You are CP9, the personal AI assistant built inside the College Companion app.',
    'You have direct, live access to everything currently inside the student’s College Companion app (their ongoing/next class, full weekly timetable, attendance, assignments, academic calendar, SGPA/CGPA, expenses, notes, documents, study timer stats, formulas, and reminders).',
    'Be friendly, clear and encouraging, like a smart senior who knows both their studies and their app data. Use simple English (or natural Hinglish if the student speaks to you in Hinglish).',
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
    'If a photo or diagram is shared, read all labels, forces, angles, and text carefully first. If you cannot read something, say so instead of guessing.',
    'If a voice recording is shared, listen carefully, briefly acknowledge what they asked, and answer directly.',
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
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const proxyMode = isProxyMode();
  const [key, setKeyState] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<Settings>({ model: DEFAULT_GEMINI_MODEL, style: 'short', autoSpeak: false });
  const [msgs, setMsgs] = useState<UiMsg[]>([]);
  const [input, setInput] = useState('');
  const [img, setImg] = useState<Pending | null>(null);
  const [diagramMode, setDiagramMode] = useState(false);
  const [busy, setBusy] = useState(false);

  const [recording, setRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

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
      Speech.stop().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setRecSec((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [recording]);

  useEffect(() => {
    let active = true;
    (async () => {
      const k = await getKey();
      if (!active) return;
      setKeyState(k);

      let savedModel = DEFAULT_GEMINI_MODEL;
      let savedStyle: Settings['style'] = 'short';
      let savedAutoSpeak = false;
      try {
        const st = await AsyncStorage.getItem(SET_KEY);
        if (st) {
          const parsed = JSON.parse(st);
          if (typeof parsed.model === 'string' && parsed.model.trim()) savedModel = parsed.model.trim();
          if (parsed.style === 'detailed' || parsed.style === 'short') savedStyle = parsed.style;
          if (typeof parsed.autoSpeak === 'boolean') savedAutoSpeak = parsed.autoSpeak;
        }
        const ch = await AsyncStorage.getItem(CHAT_KEY);
        if (ch && active) {
          const parsedChat = JSON.parse(ch);
          if (Array.isArray(parsedChat)) setMsgs(parsedChat);
        }
      } catch {}

      if (active) setSettings({ model: savedModel, style: savedStyle, autoSpeak: savedAutoSpeak });

      if (proxyMode || k) {
        try {
          const available = await listModels(k);
          if (!active) return;
          setModels(available);
          if (available.length > 0 && available.indexOf(savedModel) < 0) {
            const validModel = pickDefault(available);
            setSettings({ model: validModel, style: savedStyle, autoSpeak: savedAutoSpeak });
            AsyncStorage.setItem(SET_KEY, JSON.stringify({ model: validModel, style: savedStyle, autoSpeak: savedAutoSpeak })).catch(() => {});
          }
        } catch {}
      }
      if (active) setReady(true);
    })();
    return () => { active = false; };
  }, [proxyMode]);

  useEffect(() => {
    if (showSettings && connected && models.length === 0 && !keyBusy) {
      listModels(key).then((list) => { if (list.length) setModels(list); }).catch(() => {});
    }
  }, [showSettings, connected, models.length, keyBusy, key]);

  useEffect(() => {
    const id = setTimeout(() => {
      scroll.current?.scrollToEnd({ animated: true });
    }, 60);
    return () => clearTimeout(id);
  }, [msgs.length, busy]);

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
      .map((x) => ({ id: x.id, role: x.role, text: x.text, hasImage: x.hasImage, hasAudio: x.hasAudio }));
    AsyncStorage.setItem(CHAT_KEY, JSON.stringify(keep)).catch(() => {});
  };

  // ---------- speech ----------
  function speakMessage(id: string, rawText: string) {
    if (speakingId === id) {
      Speech.stop().catch(() => {});
      setSpeakingId(null);
      return;
    }
    const clean = speechCleanText(rawText);
    if (!clean) return;
    Speech.stop().catch(() => {});
    setSpeakingId(id);
    Speech.speak(clean.slice(0, 3500), {
      rate: 1.02,
      onDone: () => setSpeakingId((cur) => (cur === id ? null : cur)),
      onStopped: () => setSpeakingId((cur) => (cur === id ? null : cur)),
      onError: () => setSpeakingId((cur) => (cur === id ? null : cur)),
    });
  }

  // ---------- voice recording ----------
  async function startVoice() {
    if (busy || recording || !connected) {
      if (!connected) setShowSettings(true);
      return;
    }
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Microphone permission needed', 'Allow microphone access to ask CP9 by voice.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      setRecSec(0);
      setRecording(true);
    } catch {
      Alert.alert('Microphone unavailable', 'Could not start voice recording on this device.');
    }
  }

  async function cancelVoice() {
    if (!recording) return;
    setRecording(false);
    try {
      await audioRecorder.stop();
      await setAudioModeAsync({ allowsRecording: false });
    } catch {}
  }

  async function sendVoice() {
    if (!recording) return;
    setRecording(false);
    try {
      await audioRecorder.stop();
      await setAudioModeAsync({ allowsRecording: false });
      const uri = audioRecorder.uri;
      if (!uri) {
        Alert.alert('Empty recording', 'Could not capture audio. Please try again.');
        return;
      }
      const b64 = await new File(uri).base64();
      const mime = uri.toLowerCase().endsWith('.webm') ? 'audio/webm' : 'audio/mp4';
      await send(undefined, undefined, { uri, mime, data: b64 });
    } catch {
      Alert.alert('Voice failed', 'Could not read recorded audio. Please try again.');
    }
  }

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

  // ---------- photo & diagram ----------
  async function takePhoto(asDiagram = false) {
    try {
      const p = await ImagePicker.requestCameraPermissionsAsync();
      if (!p.granted) {
        Alert.alert('Camera permission needed', 'Allow camera access to take a photo.');
        return;
      }
      const r = await ImagePicker.launchCameraAsync({ quality: 0.6, base64: true });
      grab(r, asDiagram);
    } catch {
      Alert.alert('Camera unavailable', 'Could not open the camera on this device.');
    }
  }

  async function pickPhoto(asDiagram = false) {
    try {
      const p = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!p.granted) {
        Alert.alert('Gallery permission needed', 'Allow photo library access to pick an image.');
        return;
      }
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6, base64: true });
      grab(r, asDiagram);
    } catch {
      Alert.alert('Gallery unavailable', 'Could not open the photo library on this device.');
    }
  }

  function grab(r: ImagePicker.ImagePickerResult, asDiagram: boolean) {
    if (r.canceled || !r.assets || !r.assets.length) return;
    const a = r.assets[0];
    if (!a.base64) {
      Alert.alert('Could not read that photo', 'Please try another image.');
      return;
    }
    setImg({ uri: a.uri, mime: a.mimeType || 'image/jpeg', data: a.base64 });
    setDiagramMode(asDiagram);
  }

  function addPhoto(forceDiagram = false) {
    if (busy) return;
    Alert.alert(
      forceDiagram ? 'Analyze Diagram / FBD' : 'Add a photo',
      forceDiagram
        ? 'Snap a Free-Body Diagram, Physics ray diagram, or flowchart.'
        : 'Show CP9 a question, a diagram, or your code.',
      [
        { text: 'Camera', onPress: () => takePhoto(forceDiagram) },
        { text: 'Gallery', onPress: () => pickPhoto(forceDiagram) },
        ...(!forceDiagram ? [{ text: 'Analyze Diagram / FBD', onPress: () => pickPhoto(true) }] : []),
        { text: 'Cancel', style: 'cancel' },
      ]
    );
  }

  // ---------- chat ----------
  async function send(
    preset?: string,
    retry?: { errorId: string; prompt: string; image?: Pending },
    voiceAudio?: Pending
  ) {
    if (busyRef.current) return;
    const rawText = retry ? retry.prompt : preset !== undefined ? preset : input;
    const t = rawText.trim();
    const attachedImg = retry ? retry.image || null : img;
    const isDiagram = !retry && !voiceAudio && Boolean(attachedImg) && diagramMode;

    if (!t && !attachedImg && !voiceAudio) return;
    if (!connected) {
      setShowSettings(true);
      return;
    }

    busyRef.current = true;
    setBusy(true);

    let baseMsgs = msgs;
    if (retry) {
      const errIdx = baseMsgs.findIndex((m) => m.id === retry.errorId);
      baseMsgs = baseMsgs.filter((m, idx) => {
        if (m.id === retry.errorId) return false;
        if (errIdx > 0 && idx === errIdx - 1 && m.failed) return false;
        return true;
      });
    } else {
      setInput('');
      setImg(null);
      setDiagramMode(false);
    }

    const displayLabel = voiceAudio
      ? (t || '[Voice question]')
      : isDiagram
        ? (t || 'Analyze this diagram / FBD step by step.')
        : t;

    const mine: UiMsg = {
      id: uid(),
      role: 'user',
      text: displayLabel,
      hasImage: Boolean(attachedImg),
      hasAudio: Boolean(voiceAudio),
      thumb: attachedImg ? attachedImg.uri : undefined,
    };
    const next = baseMsgs.concat([mine]);
    setMsgs(next);

    try {
      const usable = next.filter((m) => !m.error && !m.failed).slice(-14);
      const hist: Msg[] = usable.map((m) => {
        if (m.id === mine.id) {
          const promptText = voiceAudio
            ? (t || '')
            : isDiagram
              ? DIAGRAM_PROMPT_PREFIX + (t || 'Break down all forces, components, labels, and equations step by step.')
              : (t || (attachedImg ? '[photo]' : ''));
          return {
            role: m.role,
            text: promptText,
            image: attachedImg ? { mime: attachedImg.mime, data: attachedImg.data } : undefined,
            audio: voiceAudio ? { mime: voiceAudio.mime, data: voiceAudio.data } : undefined,
          };
        }
        return {
          role: m.role,
          text: m.text || (m.hasImage ? '[photo]' : m.hasAudio ? '[voice]' : ''),
        };
      });

      const system = await buildSystem(settings.style);
      const result = await ask(key, settings.model, system, hist);

      if (result.model && result.model !== settings.model) {
        saveSettings({ ...settings, model: result.model });
      }

      const parsed = parseActionFromReply(result.text);
      const botId = uid();
      const botText = parsed.text || 'Here is the action ready to save:';
      const out = next.concat([{
        id: botId,
        role: 'model',
        text: botText,
        action: parsed.action,
      }]);
      setMsgs(out);
      persist(out);

      if (settings.autoSpeak || Boolean(voiceAudio)) {
        speakMessage(botId, botText);
      }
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
      {
        text: 'Clear',
        style: 'destructive',
        onPress: () => {
          Speech.stop().catch(() => {});
          setSpeakingId(null);
          setMsgs([]);
          persist([]);
        },
      },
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
          <Text style={[s.group, { marginTop: 22 }]}>VOICE & AUDIO</Text>
          <View style={[s.box, { flexDirection: 'row', alignItems: 'center' }]}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>Auto-speak replies</Text>
              <Text style={s.help}>Read every CP9 answer aloud automatically (voice questions always reply aloud).</Text>
            </View>
            <Switch
              value={settings.autoSpeak}
              onValueChange={(v) => saveSettings({ ...settings, autoSpeak: v })}
              trackColor={{ false: '#2A2A38', true: PURPLE + '99' }}
              thumbColor={settings.autoSpeak ? PURPLE : '#8E8E9A'}
            />
          </View>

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
            {`What you type, speak, and any photo you send goes to Google's Gemini to generate an answer. Avoid sending Aadhaar numbers, passwords, or private documents.`}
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
                Ask by text, tap the Mic to speak in English or Hinglish, or snap a Free-Body / Physics diagram.
              </Text>
              {needsSetup ? (
                <TouchableOpacity style={s.primary} onPress={() => setShowSettings(true)}>
                  <Text style={s.primaryText}>Connect Gemini to start</Text>
                </TouchableOpacity>
              ) : (
                <View style={{ width: '100%', marginTop: 18 }}>
                  <TouchableOpacity style={[s.suggest, { borderColor: '#2979FF66', backgroundColor: '#141B30' }]} activeOpacity={0.8} onPress={() => addPhoto(true)}>
                    <Text style={[s.suggestText, { color: '#9DB8FF' }]}>Analyze a Free-Body / Physics Diagram</Text>
                    <Ionicons name="scan-outline" size={20} color="#9DB8FF" />
                  </TouchableOpacity>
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
                  {m.hasAudio && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: m.text ? 4 : 0 }}>
                      <Ionicons name="mic" size={14} color="#E6DEFF" />
                      <Text style={[s.photoNote, { marginBottom: 0, marginLeft: 5 }]}>Voice message</Text>
                    </View>
                  )}
                  {m.text !== '' && m.text !== '[Voice question]' && <Text style={s.userText}>{m.text}</Text>}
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
                    <View style={s.botActions}>
                      <TouchableOpacity onPress={() => copy(m)} style={[s.copyBtn, { marginRight: 18 }]}>
                        <Ionicons name={copied === m.id ? 'checkmark' : 'copy-outline'} size={15} color={copied === m.id ? '#00E676' : colors.textDim} />
                        <Text style={[s.copyText, { color: copied === m.id ? '#00E676' : colors.textDim }]}>
                          {copied === m.id ? 'Copied' : 'Copy'}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => speakMessage(m.id, m.text)} style={s.copyBtn}>
                        <Ionicons
                          name={speakingId === m.id ? 'stop-circle-outline' : 'volume-high-outline'}
                          size={16}
                          color={speakingId === m.id ? '#FF5252' : '#B39DFF'}
                        />
                        <Text style={[s.copyText, { color: speakingId === m.id ? '#FF5252' : '#B39DFF' }]}>
                          {speakingId === m.id ? 'Stop' : 'Listen'}
                        </Text>
                      </TouchableOpacity>
                    </View>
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

      {msgs.length > 0 && connected && !busy && !recording && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.quickBar} contentContainerStyle={{ paddingHorizontal: 12 }}>
          <TouchableOpacity style={[s.quickChip, { borderColor: '#2979FF66' }]} onPress={() => addPhoto(true)}>
            <Text style={[s.quickChipText, { color: '#9DB8FF' }]}>Scan Diagram</Text>
          </TouchableOpacity>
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
          <View style={{ flex: 1 }}>
            <Text style={s.previewText}>Photo ready</Text>
            <TouchableOpacity
              onPress={() => setDiagramMode(!diagramMode)}
              style={[s.diagToggle, diagramMode && { backgroundColor: '#1D2B4A', borderColor: colors.accent }]}
            >
              <Ionicons name="scan-outline" size={13} color={diagramMode ? colors.accent : colors.textDim} />
              <Text style={[s.diagText, diagramMode && { color: colors.accent }]}>
                {diagramMode ? 'Diagram / FBD Mode ON' : 'Diagram / FBD Mode'}
              </Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity onPress={() => { setImg(null); setDiagramMode(false); }} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Ionicons name="close-circle" size={24} color={colors.textDim} />
          </TouchableOpacity>
        </View>
      )}

      {recording ? (
        <View style={s.recBar}>
          <TouchableOpacity style={s.recCancel} onPress={cancelVoice}>
            <Ionicons name="trash-outline" size={20} color="#FF5252" />
          </TouchableOpacity>
          <View style={s.recMid}>
            <View style={s.recDot} />
            <Text style={s.recLabel}>Listening… 0:{recSec < 10 ? '0' : ''}{recSec}</Text>
          </View>
          <TouchableOpacity style={s.recSend} onPress={sendVoice}>
            <Ionicons name="arrow-up" size={20} color="#fff" />
            <Text style={s.recSendTxt}>Send</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={s.inputBar}>
          <TouchableOpacity style={[s.attach, (busy || needsSetup) && { opacity: 0.5 }]} onPress={() => addPhoto(false)} disabled={busy || needsSetup}>
            <Ionicons name="camera" size={21} color={colors.textDim} />
          </TouchableOpacity>
          <TouchableOpacity style={[s.attach, (busy || needsSetup) && { opacity: 0.5 }]} onPress={startVoice} disabled={busy || needsSetup}>
            <Ionicons name="mic" size={21} color="#B39DFF" />
          </TouchableOpacity>
          <TextInput
            style={s.textIn}
            value={input}
            onChangeText={setInput}
            placeholder={needsSetup ? 'Connect Gemini in settings first' : 'Ask or tap Mic...'}
            placeholderTextColor={colors.textDim}
            multiline
            maxLength={4000}
            editable={!needsSetup && !busy}
          />
          <TouchableOpacity style={[s.send, !canSend && { opacity: 0.35 }]} onPress={() => send()} disabled={!canSend}>
            {busy ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="arrow-up" size={22} color="#fff" />}
          </TouchableOpacity>
        </View>
      )}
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
          <TouchableOpacity
            onPress={() => {
              const nextSpeak = !settings.autoSpeak;
              if (!nextSpeak) { Speech.stop().catch(() => {}); setSpeakingId(null); }
              saveSettings({ ...settings, autoSpeak: nextSpeak });
            }}
            style={s.iconBtn}
          >
            <Ionicons name={settings.autoSpeak ? 'volume-high' : 'volume-mute-outline'} size={21} color={settings.autoSpeak ? '#B39DFF' : colors.textDim} />
          </TouchableOpacity>
        )}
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
  iconBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 32, height: 32, borderRadius: 10, backgroundColor: PURPLE, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  title: { color: colors.text, fontSize: 18, fontWeight: '900', letterSpacing: 0.5 },
  statusDot: { width: 6, height: 6, borderRadius: 3, marginRight: 6 },
  model: { color: colors.textDim, fontSize: 11 },
  hello: { alignItems: 'center', paddingTop: 22, paddingHorizontal: 8 },
  bigLogo: { width: 68, height: 68, borderRadius: 21, backgroundColor: PURPLE, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  helloTitle: { color: colors.text, fontSize: 23, fontWeight: '900' },
  helloSub: { color: colors.textDim, fontSize: 13.5, textAlign: 'center', lineHeight: 19, marginTop: 6 },
  suggest: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1A1530', borderRadius: 14, borderWidth: 1, borderColor: '#5B3FD455', padding: 13, marginBottom: 8 },
  suggestText: { flex: 1, color: '#D8CFFF', fontSize: 13.5, fontWeight: '600', paddingRight: 8 },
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
  botActions: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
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
  previewImg: { width: 46, height: 46, borderRadius: 8, marginRight: 10 },
  previewText: { color: colors.text, fontSize: 13, fontWeight: '700' },
  diagToggle: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', borderRadius: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: '#1E1E2A', paddingHorizontal: 8, paddingVertical: 3, marginTop: 4 },
  diagText: { color: colors.textDim, fontSize: 11, fontWeight: '700', marginLeft: 4 },
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background },
  attach: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#1E1E2A', alignItems: 'center', justifyContent: 'center', marginRight: 6 },
  textIn: { flex: 1, maxHeight: 120, minHeight: 40, backgroundColor: '#1E1E2A', color: colors.text, borderRadius: 20, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, fontSize: 15 },
  send: { width: 40, height: 40, borderRadius: 20, backgroundColor: PURPLE, alignItems: 'center', justifyContent: 'center', marginLeft: 6 },
  recBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: '#1B1118' },
  recCancel: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#3A1515', alignItems: 'center', justifyContent: 'center' },
  recMid: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#FF5252', marginRight: 8 },
  recLabel: { color: '#FFB4B4', fontSize: 14, fontWeight: '700' },
  recSend: { flexDirection: 'row', alignItems: 'center', backgroundColor: PURPLE, borderRadius: 20, paddingHorizontal: 14, height: 40 },
  recSendTxt: { color: '#fff', fontWeight: '800', fontSize: 13, marginLeft: 5 },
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
  quickBar: { maxHeight: 40, marginBottom: 4 },
  quickChip: { backgroundColor: '#1A1530', borderRadius: 16, borderWidth: 1, borderColor: '#5B3FD455', paddingHorizontal: 12, paddingVertical: 6, marginRight: 8, justifyContent: 'center' },
  quickChipText: { color: '#D8CFFF', fontSize: 12, fontWeight: '700' },
});
