import AsyncStorage from '@react-native-async-storage/async-storage';
import { File, Directory, Paths } from 'expo-file-system';

export type Folder = { id: string; name: string; icon: string; color: string };
export type Doc = {
  id: string;
  folderId: string;
  title: string;
  uri: string;
  kind: 'image' | 'pdf' | 'file';
  mime: string;
  size: number;
  added: number;
};

export const defaultFolders: Folder[] = [
  { id: 'id', name: 'ID Cards', icon: 'card-outline', color: '#2979FF' },
  { id: 'marks', name: 'Marksheets', icon: 'school-outline', color: '#AB47BC' },
  { id: 'fees', name: 'Fee Receipts', icon: 'receipt-outline', color: '#00E676' },
  { id: 'certs', name: 'Certificates', icon: 'ribbon-outline', color: '#FFC400' },
  { id: 'admit', name: 'Admit Cards', icon: 'ticket-outline', color: '#FF9100' },
  { id: 'govt', name: 'Government IDs', icon: 'finger-print-outline', color: '#FF5252' },
  { id: 'others', name: 'Others', icon: 'folder-outline', color: '#26C6DA' },
];

export const palette = ['#2979FF', '#AB47BC', '#00E676', '#FFC400', '#FF9100', '#FF5252', '#26C6DA', '#EC407A'];

const FK = 'docs_folders_v1';
const DK = 'docs_items_v1';

export async function loadAll(): Promise<{ folders: Folder[]; docs: Doc[] }> {
  let folders = defaultFolders;
  let docs: Doc[] = [];
  try {
    const f = await AsyncStorage.getItem(FK);
    if (f) folders = JSON.parse(f);
    const d = await AsyncStorage.getItem(DK);
    if (d) docs = JSON.parse(d);
  } catch {}
  return { folders, docs };
}

export const saveFolders = (f: Folder[]) => AsyncStorage.setItem(FK, JSON.stringify(f)).catch(() => {});
export const saveDocs = (d: Doc[]) => AsyncStorage.setItem(DK, JSON.stringify(d)).catch(() => {});

export const uid = () => Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);

function docsDir() {
  const dir = new Directory(Paths.document, 'docs');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

// copy a picked file into the app's private storage and return its new uri
export async function importFile(srcUri: string, name: string): Promise<string> {
  const dir = docsDir();
  const raw = name.includes('.') ? (name.split('.').pop() as string) : 'bin';
  const ext = raw.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
  const dest = new File(dir, uid() + '.' + ext);
  await new File(srcUri).copy(dest);
  return dest.uri;
}

export function removeFile(uri: string) {
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {}
}

export function kindOf(mime: string, name: string): Doc['kind'] {
  const m = (mime || '').toLowerCase();
  const n = name.toLowerCase();
  if (m.startsWith('image/') || /\.(jpg|jpeg|png|webp|heic)$/.test(n)) return 'image';
  if (m === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
  return 'file';
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function dateText(t: number) {
  const d = new Date(t);
  return d.getDate() + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear();
}

export function sizeText(b: number) {
  if (!b) return '';
  if (b < 1024 * 1024) return Math.max(1, Math.round(b / 1024)) + ' KB';
  return (b / (1024 * 1024)).toFixed(1) + ' MB';
}
