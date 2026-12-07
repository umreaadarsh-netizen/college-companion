import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Alert, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { colors } from '../../theme/colors';
import { loadCustomSchedule } from '../../utils/schedule';
import { rescheduleAll } from '../../utils/reminders';

// Exportable keys (intentionally excludes cp9_gemini_key so secret keys are never written to plain JSON)
const BACKUP_KEYS = [
  'profile_v1',
  'batch_v1',
  'custom_timetable_v1',
  'attendance_v1',
  'att_marks_v1',
  'att_hist_v1',
  'att_holidays_v1',
  'assignments_v1',
  'expenses_v1',
  'expense_budget_v1',
  'notes_units_v1',
  'notes_items_v1',
  'docs_folders_v1',
  'docs_items_v1',
  'sgpa_v1',
  'cgpa_v1',
  'pomo_v1',
  'reminders_v1',
  'home_layout_v1',
  'snippets_custom_v1',
  'flashcards_v1',
  'exam_plan_v1',
  'contacts_v1',
  'cp9_settings_v1',
  'cp9_chat_v1',
];

export default function BackupView() {
  const [busy, setBusy] = useState(false);
  const [storedCount, setStoredCount] = useState(0);
  const [lastInfo, setLastInfo] = useState('');

  async function scanCount() {
    try {
      const pairs = await AsyncStorage.multiGet(BACKUP_KEYS);
      setStoredCount(pairs.filter(([, v]) => v !== null).length);
    } catch {}
  }

  useEffect(() => {
    AsyncStorage.multiGet(BACKUP_KEYS)
      .then((pairs) => setStoredCount(pairs.filter(([, v]) => v !== null).length))
      .catch(() => {});
  }, []);

  async function exportBackup() {
    if (busy) return;
    setBusy(true);
    try {
      const pairs = await AsyncStorage.multiGet(BACKUP_KEYS);
      const data: Record<string, string> = {};
      for (const [k, v] of pairs) {
        if (v !== null) data[k] = v;
      }

      const payload = {
        app: 'college-companion',
        version: 1,
        exportedAt: new Date().toISOString(),
        data,
      };

      const stamp = new Date().toISOString().slice(0, 10);
      const file = new File(Paths.cache, `college-companion-backup-${stamp}.json`);
      file.write(JSON.stringify(payload, null, 2));

      if (!(await Sharing.isAvailableAsync())) {
        Alert.alert('Backup saved', `Created backup with ${Object.keys(data).length} sections at ${file.uri}`);
      } else {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'application/json',
          dialogTitle: 'Save College Companion Backup',
        });
      }
      setLastInfo(`Exported ${Object.keys(data).length} data sections (${stamp}).`);
    } catch {
      Alert.alert('Export failed', 'Could not create the backup file. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function importBackup() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length) {
        setBusy(false);
        return;
      }

      const picked = new File(res.assets[0].uri);
      const raw = await picked.text();
      const parsed = JSON.parse(raw);

      if (!parsed || parsed.app !== 'college-companion' || typeof parsed.data !== 'object' || !parsed.data) {
        Alert.alert('Invalid backup file', 'Please pick a JSON file exported from College Companion.');
        setBusy(false);
        return;
      }

      const entries: [string, string][] = [];
      for (const k of BACKUP_KEYS) {
        if (typeof parsed.data[k] === 'string') entries.push([k, parsed.data[k]]);
      }

      if (entries.length === 0) {
        Alert.alert('Empty backup', 'No valid data sections were found in this file.');
        setBusy(false);
        return;
      }

      Alert.alert(
        'Restore backup?',
        `This will restore ${entries.length} sections from ${parsed.exportedAt ? parsed.exportedAt.slice(0, 10) : 'this file'} and overwrite current local data.`,
        [
          { text: 'Cancel', style: 'cancel', onPress: () => setBusy(false) },
          {
            text: 'Restore',
            style: 'destructive',
            onPress: async () => {
              try {
                await AsyncStorage.multiSet(entries);
                await loadCustomSchedule();
                await rescheduleAll().catch(() => {});
                await scanCount();
                setLastInfo(`Restored ${entries.length} data sections.`);
                Alert.alert('Restored', `Successfully restored ${entries.length} sections.`);
              } catch {
                Alert.alert('Restore failed', 'Could not write backup data to storage.');
              } finally {
                setBusy(false);
              }
            },
          },
        ]
      );
    } catch {
      Alert.alert('Could not read file', 'Make sure you selected a valid College Companion .json backup.');
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 6, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
      <View style={s.hero}>
        <View style={s.heroIcon}>
          <Ionicons name="cloud-upload" size={30} color="#FF9100" />
        </View>
        <Text style={s.heroTitle}>Backup & Restore</Text>
        <Text style={s.heroSub}>
          Export your attendance, assignments, notes, timetable, expenses, GPA, and contacts into one JSON file.
        </Text>
        <View style={s.pill}>
          <Text style={s.pillText}>{storedCount} active data sections on this phone</Text>
        </View>
      </View>

      <TouchableOpacity style={[s.btn, { backgroundColor: colors.accent }, busy && { opacity: 0.6 }]} onPress={exportBackup} disabled={busy}>
        {busy ? <ActivityIndicator color="#fff" /> : (
          <>
            <Ionicons name="download-outline" size={20} color="#fff" />
            <Text style={s.btnText}>Export Backup (.json)</Text>
          </>
        )}
      </TouchableOpacity>

      <TouchableOpacity style={[s.btn, { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }, busy && { opacity: 0.6 }]} onPress={importBackup} disabled={busy}>
        <Ionicons name="push-outline" size={20} color={colors.text} />
        <Text style={[s.btnText, { color: colors.text }]}>Restore from Backup File</Text>
      </TouchableOpacity>

      {lastInfo !== '' && (
        <View style={s.infoBox}>
          <Ionicons name="checkmark-circle" size={18} color="#00E676" />
          <Text style={s.infoText}>{lastInfo}</Text>
        </View>
      )}

      <Text style={s.note}>
        Security note: Your Gemini API key is never included in exported backup files. Document Vault attachments stay inside private app storage on your device.
      </Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  hero: { backgroundColor: colors.card, borderRadius: 20, borderWidth: 1, borderColor: colors.border, padding: 20, alignItems: 'center', marginBottom: 16 },
  heroIcon: { width: 58, height: 58, borderRadius: 18, backgroundColor: '#FF910026', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  heroTitle: { color: colors.text, fontSize: 20, fontWeight: '800' },
  heroSub: { color: colors.textDim, fontSize: 13, textAlign: 'center', lineHeight: 19, marginTop: 6 },
  pill: { backgroundColor: '#1E1E2A', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6, marginTop: 12 },
  pillText: { color: colors.accent, fontSize: 12, fontWeight: '700' },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 52, borderRadius: 14, marginBottom: 12 },
  btnText: { color: '#fff', fontSize: 15, fontWeight: '800', marginLeft: 8 },
  infoBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0F2E1D', borderRadius: 12, padding: 12, marginTop: 4 },
  infoText: { color: '#00E676', fontSize: 13, fontWeight: '600', marginLeft: 8, flex: 1 },
  note: { color: colors.textDim, fontSize: 12, lineHeight: 18, marginTop: 14, textAlign: 'center' },
});
