import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Alert, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors } from '../../theme/colors';
import { subjects } from '../../constants/subjects';
import { label as eventLabel, range as eventRange } from '../../constants/calendar';
import { ask, DEFAULT_GEMINI_MODEL, getKey, isProxyMode } from '../../utils/gemini';
import { buildAppContext } from '../../utils/appContext';
import {
  ExamPlan, generateOfflineStudyPlan, getNextExam, loadExamPlan, parseAiStudyPlan, saveExamPlan,
} from '../../utils/examPlanner';

const SET_KEY = 'cp9_settings_v1';

export default function ExamPlanView() {
  const [plan, setPlan] = useState<ExamPlan | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  const nextExam = getNextExam(new Date());

  useEffect(() => {
    loadExamPlan().then((saved) => {
      if (saved) setPlan(saved);
      else generateOfflineStudyPlan().then(setPlan);
    });
  }, []);

  async function buildOffline() {
    const p = await generateOfflineStudyPlan(new Date());
    setPlan(p);
  }

  async function buildWithAi() {
    const key = await getKey();
    if (!isProxyMode() && !key) {
      Alert.alert('Connect CP9 AI first', 'Open CP9 settings to add your Gemini key (or backend proxy), or use Quick Offline Plan.');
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

      const appData = await buildAppContext(new Date());
      const examTitle = nextExam ? nextExam.title : 'II Sessional Exam';
      const examStart = nextExam ? nextExam.start : plan?.examStart || '2026-12-29';

      const prompt = [
        `Build a smart day-by-day revision plan for "${examTitle}" starting ${examStart}.`,
        'Generate 10 to 14 focused study tasks (2 tasks per day starting today) across Physics, Maths, BME, Mechanical, Civil, and PFPS.',
        'Prioritize subjects with lower attendance, pending assignments, or fewer notes.',
        'Return ONLY a strict JSON array: [{"date":"YYYY-MM-DD","subject":"Physics","topic":"Newton rings & thin film numericals","mins":45}].',
        '',
        appData,
      ].join('\n');

      const res = await ask(key, model, 'You are an expert B.Tech study planner returning strict JSON arrays only.', [
        { role: 'user', text: prompt },
      ]);

      const nextPlan = parseAiStudyPlan(res.text, examTitle, examStart);
      await saveExamPlan(nextPlan);
      setPlan(nextPlan);
    } catch (e: any) {
      Alert.alert('AI plan failed', e && e.message ? e.message : 'Could not build AI plan.');
    } finally {
      setAiBusy(false);
    }
  }

  function toggleTask(id: string) {
    if (!plan) return;
    const next: ExamPlan = {
      ...plan,
      tasks: plan.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
    };
    setPlan(next);
    saveExamPlan(next);
  }

  const doneCount = plan ? plan.tasks.filter((t) => t.done).length : 0;
  const totalCount = plan ? plan.tasks.length : 0;
  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  // Group tasks by date
  const dates: string[] = [];
  if (plan) {
    plan.tasks.forEach((t) => { if (!dates.includes(t.date)) dates.push(t.date); });
  }

  return (
    <ScrollView contentContainerStyle={s.wrap} showsVerticalScrollIndicator={false}>
      {nextExam && (
        <View style={s.hero}>
          <View style={s.heroTop}>
            <View style={{ flex: 1 }}>
              <Text style={s.heroEyebrow}>NEXT EXAM TARGET</Text>
              <Text style={s.heroTitle}>{nextExam.title}</Text>
              <Text style={s.heroSub}>{eventRange(nextExam)}  •  {eventLabel(nextExam)}</Text>
            </View>
            <View style={s.pctBadge}>
              <Text style={s.pctText}>{pct}%</Text>
            </View>
          </View>
          <View style={s.barBg}>
            <View style={[s.barFill, { width: `${pct}%` }]} />
          </View>
          <Text style={s.progressSub}>{doneCount} of {totalCount} study blocks completed</Text>
        </View>
      )}

      <View style={s.btnRow}>
        <TouchableOpacity style={s.actionBtn} onPress={buildOffline} disabled={aiBusy}>
          <Ionicons name="flash-outline" size={16} color={colors.accent} />
          <Text style={s.actionTxt}>Quick Rebuild</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[s.actionBtn, { borderColor: '#5B3FD466', backgroundColor: '#1A1530' }]} onPress={buildWithAi} disabled={aiBusy}>
          {aiBusy ? <ActivityIndicator size="small" color="#B39DFF" /> : <Ionicons name="sparkles" size={16} color="#B39DFF" />}
          <Text style={[s.actionTxt, { color: '#D8CFFF' }]}>{aiBusy ? 'Building...' : 'AI Custom Plan'}</Text>
        </TouchableOpacity>
      </View>

      {dates.map((date) => {
        const dayTasks = plan!.tasks.filter((t) => t.date === date);
        return (
          <View key={date} style={{ marginBottom: 14 }}>
            <Text style={s.dayHead}>{dayTasks[0].dayLabel.toUpperCase()}</Text>
            {dayTasks.map((t) => {
              const col = subjects.find((x) => x.name === t.subject)?.color || colors.accent;
              return (
                <TouchableOpacity key={t.id} activeOpacity={0.8} style={[s.card, t.done && { opacity: 0.55 }]} onPress={() => toggleTask(t.id)}>
                  <Ionicons name={t.done ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={t.done ? '#00E676' : colors.textDim} />
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <View style={[s.tag, { backgroundColor: col + '26' }]}>
                        <Text style={{ color: col, fontSize: 11, fontWeight: '800' }}>{t.subject}</Text>
                      </View>
                      <Text style={s.mins}>{t.mins} min</Text>
                    </View>
                    <Text style={[s.topic, t.done && { textDecorationLine: 'line-through' }]}>{t.topic}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        );
      })}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 6, paddingBottom: 40 },
  hero: { backgroundColor: colors.card, borderRadius: 20, borderWidth: 1, borderColor: colors.border, padding: 16, marginBottom: 12 },
  heroTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  heroEyebrow: { color: '#FF5252', fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  heroTitle: { color: colors.text, fontSize: 20, fontWeight: '800', marginTop: 2 },
  heroSub: { color: colors.textDim, fontSize: 12.5, marginTop: 2 },
  pctBadge: { width: 52, height: 52, borderRadius: 16, backgroundColor: '#1D2B4A', alignItems: 'center', justifyContent: 'center', marginLeft: 10 },
  pctText: { color: colors.accent, fontSize: 16, fontWeight: '800' },
  barBg: { height: 8, borderRadius: 4, backgroundColor: colors.border, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4, backgroundColor: '#00E676' },
  progressSub: { color: colors.textDim, fontSize: 12, marginTop: 8 },
  btnRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  actionBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, borderRadius: 13, borderWidth: 1, borderColor: colors.border, height: 42 },
  actionTxt: { color: colors.accent, fontSize: 13, fontWeight: '700', marginLeft: 6 },
  dayHead: { color: colors.textDim, fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginBottom: 6 },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14, marginBottom: 8 },
  tag: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  mins: { color: colors.textDim, fontSize: 11, fontWeight: '700', marginLeft: 8 },
  topic: { color: colors.text, fontSize: 14, fontWeight: '600', marginTop: 6, lineHeight: 19 },
});
