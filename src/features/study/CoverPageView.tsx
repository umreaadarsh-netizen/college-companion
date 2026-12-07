import React, { useEffect, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, Alert, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { colors } from '../../theme/colors';
import { loadProfile } from '../../utils/profile';

type CoverPreset = {
  label: string;
  subjectName: string;
  subjectCode: string;
  faculty: string;
  color: string;
};

const PRESETS: CoverPreset[] = [
  { label: 'PFPS', subjectName: 'Programming for Problem Solving', subjectCode: 'BT-205', faculty: 'Prof. Amit Sahu', color: '#00E676' },
  { label: 'Physics', subjectName: 'Engineering Physics', subjectCode: 'BT-201', faculty: 'Prof. Divya Tiwari', color: '#AB47BC' },
  { label: 'Maths-I', subjectName: 'Engineering Mathematics-I', subjectCode: 'BT-102', faculty: 'Dr. Madhulika Shukla', color: '#1DE9B6' },
  { label: 'BME', subjectName: 'Basic Mechanical Engineering', subjectCode: 'BT-203', faculty: 'Prof. Abhishek Tiwari', color: '#2979FF' },
  { label: 'Civil', subjectName: 'Basic Civil Engineering & Mechanics', subjectCode: 'BT-204', faculty: 'Prof. Ajay Kumar', color: '#FFC400' },
  { label: 'Project', subjectName: 'Micro Project-I', subjectCode: 'BT-107', faculty: 'Prof. Jayesh Jain', color: '#EC407A' },
];

const DOC_TYPES = ['Assignment', 'Lab File', 'Practical Record', 'Micro Project'] as const;

function escHtml(v: string): string {
  return v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export default function CoverPageView() {
  const [docType, setDocType] = useState<(typeof DOC_TYPES)[number]>('Assignment');
  const [loading, setLoading] = useState(false);
  const [details, setDetails] = useState({
    collegeName: 'Gyan Ganga Institute of Technology & Sciences, Jabalpur',
    department: 'Department of Computer Science & Engineering (Data Science)',
    assignmentTitle: 'Assignment 01',
    subjectName: PRESETS[0].subjectName,
    subjectCode: PRESETS[0].subjectCode,
    studentName: 'AADARSH UMRE',
    rollNumber: '0206CD261002',
    semester: '1st Semester (CSDS - I)',
    branch: 'CSE - Data Science',
    submittedTo: PRESETS[0].faculty,
    submissionDate: new Date().toLocaleDateString('en-GB'),
  });

  useEffect(() => {
    loadProfile().then((p) => {
      setDetails((cur) => ({
        ...cur,
        studentName: p.name || cur.studentName,
        rollNumber: p.rollNo || cur.rollNumber,
        branch: p.branch || cur.branch,
      }));
    }).catch(() => {});
  }, []);

  function applyPreset(p: CoverPreset) {
    setDetails((cur) => ({
      ...cur,
      subjectName: p.subjectName,
      subjectCode: p.subjectCode,
      submittedTo: p.faculty,
    }));
  }

  function generateHtml() {
    const d = {
      collegeName: escHtml(details.collegeName),
      department: escHtml(details.department),
      docType: escHtml(docType.toUpperCase()),
      assignmentTitle: escHtml(details.assignmentTitle),
      subjectName: escHtml(details.subjectName),
      subjectCode: escHtml(details.subjectCode),
      studentName: escHtml(details.studentName),
      rollNumber: escHtml(details.rollNumber),
      semester: escHtml(details.semester),
      branch: escHtml(details.branch),
      submittedTo: escHtml(details.submittedTo),
      submissionDate: escHtml(details.submissionDate),
    };

    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <style>
    @page { size: A4 portrait; margin: 0; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20mm 16mm;
      font-family: Georgia, 'Times New Roman', serif;
      color: #111827;
      background: #ffffff;
    }
    .frame {
      border: 4px double #1e293b;
      padding: 28px 30px;
      min-height: 254mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      text-align: center;
    }
    .inner {
      border: 1px solid #cbd5e1;
      padding: 26px 24px;
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .college { font-size: 22px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; color: #0f172a; margin: 0; }
    .dept { font-size: 14px; color: #475569; margin: 10px 0 0 0; }
    .badge {
      display: inline-block;
      margin-top: 26px;
      padding: 6px 18px;
      border: 1.5px solid #1e3a8a;
      color: #1e3a8a;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 2px;
    }
    .title-box {
      border-top: 2px solid #1e293b;
      border-bottom: 2px solid #1e293b;
      padding: 22px 12px;
      margin: 26px 0;
    }
    .title-box h2 { font-size: 23px; margin: 0 0 10px 0; color: #0f172a; }
    .subject { font-size: 16px; margin: 0; color: #334155; }
    .grid {
      display: flex;
      justify-content: space-between;
      text-align: left;
      gap: 24px;
      margin: 24px 6px;
      font-size: 14.5px;
      line-height: 1.75;
    }
    .col { width: 48%; }
    .col h4 {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 1.4px;
      color: #1e3a8a;
      border-bottom: 1px solid #cbd5e1;
      padding-bottom: 4px;
      margin: 0 0 8px 0;
    }
    .footer {
      border-top: 1px solid #e2e8f0;
      padding-top: 16px;
      display: flex;
      justify-content: space-between;
      font-size: 13.5px;
      color: #334155;
    }
  </style>
</head>
<body>
  <div class="frame">
    <div class="inner">
      <div>
        <h1 class="college">${d.collegeName}</h1>
        <p class="dept">${d.department}</p>
        <div class="badge">${d.docType}</div>
        <div class="title-box">
          <h2>${d.assignmentTitle || d.docType}</h2>
          <p class="subject"><strong>Subject:</strong> ${d.subjectName}${d.subjectCode ? ` (${d.subjectCode})` : ''}</p>
        </div>
      </div>

      <div class="grid">
        <div class="col">
          <h4>Submitted By</h4>
          <div><strong>Name:</strong> ${d.studentName}</div>
          <div><strong>Roll No:</strong> ${d.rollNumber || 'N/A'}</div>
          <div><strong>Semester:</strong> ${d.semester}</div>
          <div><strong>Branch:</strong> ${d.branch}</div>
        </div>
        <div class="col">
          <h4>Submitted To</h4>
          <div><strong>Faculty:</strong> ${d.submittedTo}</div>
          <div><strong>Department:</strong> ${d.branch}</div>
        </div>
      </div>

      <div class="footer">
        <div><strong>Date of Submission:</strong> ${d.submissionDate}</div>
        <div><strong>Signature of Faculty:</strong> __________________</div>
      </div>
    </div>
  </div>
</body>
</html>`;
  }

  async function handleGeneratePdf() {
    if (!details.subjectName.trim() || !details.studentName.trim()) {
      Alert.alert('Missing details', 'Please enter at least your name and subject.');
      return;
    }
    try {
      setLoading(true);
      const { uri } = await Print.printToFileAsync({ html: generateHtml(), base64: false });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          UTI: '.pdf',
          mimeType: 'application/pdf',
          dialogTitle: 'Share or Print Cover Page PDF',
        });
      } else {
        Alert.alert('PDF Created', `Saved cover page PDF to: ${uri}`);
      }
    } catch (err: any) {
      Alert.alert('Could not create PDF', err && err.message ? err.message : 'Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={s.container} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <Text style={s.group}>QUICK SUBJECT PRESET</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
        {PRESETS.map((p) => {
          const active = details.subjectCode === p.subjectCode && details.subjectName === p.subjectName;
          return (
            <TouchableOpacity
              key={p.label}
              onPress={() => applyPreset(p)}
              style={[s.preset, active && { backgroundColor: p.color + '26', borderColor: p.color }]}
            >
              <View style={[s.presetDot, { backgroundColor: p.color }]} />
              <Text style={[s.presetText, active && { color: p.color }]}>{p.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <Text style={s.group}>DOCUMENT TYPE</Text>
      <View style={s.typeRow}>
        {DOC_TYPES.map((t) => (
          <TouchableOpacity
            key={t}
            onPress={() => setDocType(t)}
            style={[s.typeChip, docType === t && { backgroundColor: colors.accent, borderColor: colors.accent }]}
          >
            <Text style={[s.typeText, docType === t && { color: '#fff' }]}>{t}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Live Preview Card */}
      <Text style={s.group}>LIVE A4 PREVIEW</Text>
      <View style={s.preview}>
        <Text style={s.pvCollege} numberOfLines={2}>{details.collegeName}</Text>
        <Text style={s.pvDept} numberOfLines={1}>{details.department}</Text>
        <View style={s.pvBadge}><Text style={s.pvBadgeText}>{docType.toUpperCase()}</Text></View>
        <View style={s.pvMid}>
          <Text style={s.pvTitle}>{details.assignmentTitle || docType}</Text>
          <Text style={s.pvSub}>{details.subjectName} ({details.subjectCode})</Text>
        </View>
        <View style={s.pvGrid}>
          <View style={{ flex: 1 }}>
            <Text style={s.pvLabel}>BY</Text>
            <Text style={s.pvVal}>{details.studentName}</Text>
            <Text style={s.pvVal}>{details.rollNumber}</Text>
          </View>
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            <Text style={s.pvLabel}>TO</Text>
            <Text style={s.pvVal}>{details.submittedTo}</Text>
            <Text style={s.pvVal}>{details.submissionDate}</Text>
          </View>
        </View>
      </View>

      <Text style={s.group}>COVER DETAILS</Text>
      <View style={s.card}>
        <Text style={s.label}>Title / Topic</Text>
        <TextInput style={s.input} value={details.assignmentTitle} onChangeText={(t) => setDetails({ ...details, assignmentTitle: t })} placeholder="e.g. Assignment 01: Loops in C" placeholderTextColor={colors.textDim} />

        <View style={{ flexDirection: 'row' }}>
          <View style={{ flex: 2, marginRight: 8 }}>
            <Text style={s.label}>Subject Name</Text>
            <TextInput style={s.input} value={details.subjectName} onChangeText={(t) => setDetails({ ...details, subjectName: t })} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>Code</Text>
            <TextInput style={s.input} value={details.subjectCode} onChangeText={(t) => setDetails({ ...details, subjectCode: t })} />
          </View>
        </View>

        <Text style={s.label}>Submitted To (Faculty)</Text>
        <TextInput style={s.input} value={details.submittedTo} onChangeText={(t) => setDetails({ ...details, submittedTo: t })} />

        <View style={{ flexDirection: 'row' }}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <Text style={s.label}>Student Name</Text>
            <TextInput style={s.input} value={details.studentName} onChangeText={(t) => setDetails({ ...details, studentName: t })} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>Roll Number</Text>
            <TextInput style={s.input} value={details.rollNumber} onChangeText={(t) => setDetails({ ...details, rollNumber: t })} />
          </View>
        </View>

        <View style={{ flexDirection: 'row' }}>
          <View style={{ flex: 1, marginRight: 8 }}>
            <Text style={s.label}>Semester / Section</Text>
            <TextInput style={s.input} value={details.semester} onChangeText={(t) => setDetails({ ...details, semester: t })} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>Submission Date</Text>
            <TextInput style={s.input} value={details.submissionDate} onChangeText={(t) => setDetails({ ...details, submissionDate: t })} />
          </View>
        </View>
      </View>

      <TouchableOpacity style={[s.btn, loading && { opacity: 0.6 }]} onPress={handleGeneratePdf} disabled={loading} activeOpacity={0.85}>
        {loading ? <ActivityIndicator color="#fff" /> : (
          <>
            <Ionicons name="document-text-outline" size={20} color="#fff" />
            <Text style={s.btnText}>Generate & Share Cover PDF</Text>
          </>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  container: { padding: 20, paddingTop: 6, paddingBottom: 50 },
  group: { color: colors.textDim, fontSize: 11, fontWeight: '800', letterSpacing: 1.2, marginBottom: 8 },
  preset: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 8, marginRight: 8 },
  presetDot: { width: 8, height: 8, borderRadius: 4, marginRight: 7 },
  presetText: { color: colors.text, fontSize: 13, fontWeight: '700' },
  typeRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 14 },
  typeChip: { borderRadius: 11, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, paddingHorizontal: 12, paddingVertical: 7, marginRight: 8, marginBottom: 6 },
  typeText: { color: colors.text, fontSize: 12, fontWeight: '700' },
  preview: { backgroundColor: '#F8FAFC', borderRadius: 16, padding: 16, borderWidth: 2, borderColor: '#CBD5E1', marginBottom: 18, alignItems: 'center' },
  pvCollege: { color: '#0F172A', fontSize: 13, fontWeight: '800', textAlign: 'center', textTransform: 'uppercase' },
  pvDept: { color: '#475569', fontSize: 10, marginTop: 3, textAlign: 'center' },
  pvBadge: { borderWidth: 1, borderColor: '#1E3A8A', paddingHorizontal: 10, paddingVertical: 2, marginTop: 10 },
  pvBadgeText: { color: '#1E3A8A', fontSize: 9, fontWeight: '800', letterSpacing: 1.2 },
  pvMid: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#1E293B', width: '100%', paddingVertical: 10, marginVertical: 10, alignItems: 'center' },
  pvTitle: { color: '#0F172A', fontSize: 15, fontWeight: '800', textAlign: 'center' },
  pvSub: { color: '#334155', fontSize: 11, marginTop: 3, textAlign: 'center' },
  pvGrid: { flexDirection: 'row', width: '100%', justifyContent: 'space-between' },
  pvLabel: { color: '#1E3A8A', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  pvVal: { color: '#1E293B', fontSize: 10, fontWeight: '600', marginTop: 2 },
  card: { backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 14, marginBottom: 16 },
  label: { color: colors.textDim, fontSize: 11, fontWeight: '700', marginTop: 10, marginBottom: 5 },
  input: { backgroundColor: colors.surface, color: colors.text, borderRadius: 11, paddingHorizontal: 12, height: 42, fontSize: 14 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent, borderRadius: 14, height: 52 },
  btnText: { color: '#fff', fontSize: 15, fontWeight: '800', marginLeft: 8 },
});
