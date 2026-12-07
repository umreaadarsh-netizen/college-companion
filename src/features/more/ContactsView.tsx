import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput, Modal, Alert, Linking,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { colors } from '../../theme/colors';
import { Contact, ContactGroup, GROUPS, loadContacts, saveContacts, uid } from './contactsStore';

const GROUP_COLORS: Record<ContactGroup, string> = {
  Faculty: '#2979FF',
  Friends: '#00E676',
  'Hostel & Campus': '#FF9100',
};

type Form = {
  id: string | null;
  name: string;
  role: string;
  phone: string;
  group: ContactGroup;
  note: string;
};

export default function ContactsView() {
  const [list, setList] = useState<Contact[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'All' | ContactGroup>('All');
  const [form, setForm] = useState<Form | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    loadContacts().then(setList);
  }, []);

  const upd = (next: Contact[]) => {
    setList(next);
    saveContacts(next);
  };

  function openNew() {
    setForm({ id: null, name: '', role: '', phone: '', group: filter === 'All' ? 'Friends' : filter, note: '' });
  }

  function openEdit(c: Contact) {
    setForm({ id: c.id, name: c.name, role: c.role, phone: c.phone, group: c.group, note: c.note || '' });
  }

  function saveForm() {
    if (!form) return;
    if (!form.name.trim()) {
      Alert.alert('Add a name first');
      return;
    }
    const item: Contact = {
      id: form.id || uid(),
      name: form.name.trim(),
      role: form.role.trim(),
      phone: form.phone.trim(),
      group: form.group,
      note: form.note.trim(),
    };
    if (form.id) upd(list.map((c) => (c.id === form.id ? item : c)));
    else upd([item, ...list]);
    setForm(null);
  }

  function removeForm() {
    if (!form?.id) return;
    const id = form.id;
    Alert.alert('Delete contact?', `Remove ${form.name}?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => { upd(list.filter((c) => c.id !== id)); setForm(null); } },
    ]);
  }

  async function callPhone(phone: string) {
    const clean = phone.replace(/[^\d+]/g, '');
    if (!clean) {
      Alert.alert('No phone number', 'Tap this contact to add their phone number.');
      return;
    }
    try {
      await Linking.openURL(`tel:${clean}`);
    } catch {
      Alert.alert('Cannot dial', 'Calling is not supported on this device.');
    }
  }

  async function copyPhone(c: Contact) {
    const text = c.phone ? `${c.name}: ${c.phone}` : `${c.name}${c.role ? ' - ' + c.role : ''}`;
    try {
      await Clipboard.setStringAsync(text);
      setCopiedId(c.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {}
  }

  const q = query.trim().toLowerCase();
  const visible = list.filter((c) => {
    if (filter !== 'All' && c.group !== filter) return false;
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.role.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      (c.note || '').toLowerCase().includes(q)
    );
  });

  return (
    <View style={{ flex: 1 }}>
      <View style={s.searchBox}>
        <Ionicons name="search" size={18} color={colors.textDim} />
        <TextInput
          style={s.searchIn}
          value={query}
          onChangeText={setQuery}
          placeholder="Search faculty, friends, campus..."
          placeholderTextColor={colors.textDim}
        />
        {query !== '' && (
          <TouchableOpacity onPress={() => setQuery('')}>
            <Ionicons name="close-circle" size={18} color={colors.textDim} />
          </TouchableOpacity>
        )}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 44 }} contentContainerStyle={{ paddingHorizontal: 20 }}>
        {(['All', ...GROUPS] as const).map((g) => (
          <TouchableOpacity
            key={g}
            onPress={() => setFilter(g)}
            style={[s.tab, filter === g && { backgroundColor: colors.accent, borderColor: colors.accent }]}
          >
            <Text style={{ color: filter === g ? '#fff' : colors.text, fontWeight: '700', fontSize: 12 }}>{g}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 110 }} showsVerticalScrollIndicator={false}>
        {visible.map((c) => {
          const col = GROUP_COLORS[c.group];
          return (
            <TouchableOpacity key={c.id} activeOpacity={0.85} style={s.card} onPress={() => openEdit(c)}>
              <View style={[s.avatar, { backgroundColor: col + '26' }]}>
                <Text style={[s.avatarTxt, { color: col }]}>{c.name.slice(0, 2).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={s.name}>{c.name}</Text>
                {c.role !== '' && <Text style={s.role} numberOfLines={2}>{c.role}</Text>}
                <Text style={s.phone}>{c.phone || 'Tap to add phone number'}{c.note ? `  •  ${c.note}` : ''}</Text>
              </View>
              <TouchableOpacity style={s.iconAction} onPress={() => copyPhone(c)}>
                <Ionicons name={copiedId === c.id ? 'checkmark' : 'copy-outline'} size={18} color={copiedId === c.id ? '#00E676' : colors.textDim} />
              </TouchableOpacity>
              {c.phone !== '' && (
                <TouchableOpacity style={[s.iconAction, { backgroundColor: '#0F2E1D', marginLeft: 6 }]} onPress={() => callPhone(c.phone)}>
                  <Ionicons name="call" size={18} color="#00E676" />
                </TouchableOpacity>
              )}
            </TouchableOpacity>
          );
        })}
        {visible.length === 0 && <Text style={s.empty}>No contacts found</Text>}
      </ScrollView>

      <TouchableOpacity activeOpacity={0.85} style={s.fab} onPress={openNew}>
        <Ionicons name="add" size={30} color="#fff" />
      </TouchableOpacity>

      <Modal visible={form !== null} transparent animationType="slide" onRequestClose={() => setForm(null)}>
        <View style={s.sheetWrap}>
          <View style={s.sheet}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Text style={s.sheetTitle}>{form?.id ? 'Edit contact' : 'New contact'}</Text>

              <Text style={s.label}>Group</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                {GROUPS.map((g) => (
                  <TouchableOpacity
                    key={g}
                    onPress={() => form && setForm({ ...form, group: g })}
                    style={[s.chip, form?.group === g && { backgroundColor: GROUP_COLORS[g], borderColor: GROUP_COLORS[g] }]}
                  >
                    <Text style={{ color: form?.group === g ? '#fff' : colors.text, fontWeight: '700', fontSize: 12 }}>{g}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={s.label}>Name</Text>
              <TextInput style={s.input} value={form?.name || ''} onChangeText={(t) => form && setForm({ ...form, name: t })} placeholder="e.g. Prof. Amit Sahu" placeholderTextColor={colors.textDim} />

              <Text style={s.label}>Subject / Role</Text>
              <TextInput style={s.input} value={form?.role || ''} onChangeText={(t) => form && setForm({ ...form, role: t })} placeholder="e.g. PFPS (BT-205) or Roommate" placeholderTextColor={colors.textDim} />

              <Text style={s.label}>Phone Number</Text>
              <TextInput style={s.input} value={form?.phone || ''} onChangeText={(t) => form && setForm({ ...form, phone: t })} placeholder="10-digit mobile number" placeholderTextColor={colors.textDim} keyboardType="phone-pad" />

              <Text style={s.label}>Note (optional)</Text>
              <TextInput style={s.input} value={form?.note || ''} onChangeText={(t) => form && setForm({ ...form, note: t })} placeholder="Cabin, room, office hours..." placeholderTextColor={colors.textDim} />

              <View style={{ flexDirection: 'row', marginTop: 18 }}>
                {form?.id && (
                  <TouchableOpacity style={[s.btn, { backgroundColor: '#3A1515', flex: 0, width: 52, marginRight: 10 }]} onPress={removeForm}>
                    <Ionicons name="trash" size={18} color="#FF5252" />
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={[s.btn, { backgroundColor: colors.border }]} onPress={() => setForm(null)}>
                  <Text style={{ color: colors.text, fontWeight: '700' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[s.btn, { backgroundColor: colors.accent, marginLeft: 10 }]} onPress={saveForm}>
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

const s = StyleSheet.create({
  searchBox: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 20, marginBottom: 10, backgroundColor: colors.card, borderRadius: 14, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, height: 44 },
  searchIn: { flex: 1, color: colors.text, fontSize: 14, marginLeft: 8 },
  tab: { height: 34, paddingHorizontal: 14, borderRadius: 17, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14, marginBottom: 10 },
  avatar: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  avatarTxt: { fontSize: 15, fontWeight: '800' },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  role: { color: colors.textDim, fontSize: 12, marginTop: 2 },
  phone: { color: colors.accent, fontSize: 12, marginTop: 4, fontWeight: '600' },
  iconAction: { width: 38, height: 38, borderRadius: 11, backgroundColor: '#1E1E2A', alignItems: 'center', justifyContent: 'center' },
  empty: { color: colors.textDim, textAlign: 'center', marginTop: 50 },
  fab: { position: 'absolute', right: 20, bottom: 24, width: 58, height: 58, borderRadius: 29, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', elevation: 6 },
  sheetWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '90%' },
  sheetTitle: { color: colors.text, fontSize: 20, fontWeight: '800', marginBottom: 6 },
  label: { color: colors.textDim, fontSize: 12, fontWeight: '700', marginTop: 12, marginBottom: 6 },
  input: { backgroundColor: '#1E1E2A', color: colors.text, borderRadius: 12, paddingHorizontal: 14, height: 44, fontSize: 15 },
  chip: { borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: '#1E1E2A', paddingHorizontal: 12, paddingVertical: 6, marginRight: 8 },
  btn: { flex: 1, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
