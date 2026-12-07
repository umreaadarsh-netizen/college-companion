import AsyncStorage from '@react-native-async-storage/async-storage';

export type ContactGroup = 'Faculty' | 'Friends' | 'Hostel & Campus';

export type Contact = {
  id: string;
  name: string;
  role: string;
  phone: string;
  group: ContactGroup;
  note?: string;
};

const KEY = 'contacts_v1';
export const GROUPS: ContactGroup[] = ['Faculty', 'Friends', 'Hostel & Campus'];
export const uid = () => Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);

export const DEFAULT_CONTACTS: Contact[] = [
  { id: 'f1', name: 'Prof. Jayesh Jain', role: 'Class In-charge & Micro Project (BT-107)', phone: '9926443051', group: 'Faculty', note: 'CSDS-I' },
  { id: 'f2', name: 'Prof. Divya Tiwari', role: 'Class In-charge & Physics (BT-201)', phone: '', group: 'Faculty', note: 'CSDS-I' },
  { id: 'f3', name: 'Prof. Ajay Kumar', role: 'Basic Civil Engineering (BT-204)', phone: '', group: 'Faculty' },
  { id: 'f4', name: 'Dr. Subhash Gautam', role: 'Engineering Mechanics (BT-204)', phone: '', group: 'Faculty' },
  { id: 'f5', name: 'Dr. Madhulika Shukla', role: 'Engineering Mathematics-1 (BT-102)', phone: '', group: 'Faculty' },
  { id: 'f6', name: 'Prof. Abhishek Tiwari', role: 'Basic Mechanical Engineering (BT-203)', phone: '', group: 'Faculty' },
  { id: 'f7', name: 'Prof. Amit Sahu', role: 'PFPS / C Programming (BT-205)', phone: '', group: 'Faculty' },
  { id: 'f8', name: 'Prof. Juhi Jain', role: 'Workshop (BT-206)', phone: '', group: 'Faculty', note: 'Room CPL1' },
  { id: 'f9', name: 'Prof. Abhishek Khare', role: 'Physics Lab (BT-201)', phone: '', group: 'Faculty' },
  { id: 'f10', name: 'Dr. Shalini Singh', role: 'Timetable In-charge', phone: '', group: 'Faculty' },
];

export async function loadContacts(): Promise<Contact[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return DEFAULT_CONTACTS;
}

export const saveContacts = (list: Contact[]) =>
  AsyncStorage.setItem(KEY, JSON.stringify(list)).catch(() => {});
