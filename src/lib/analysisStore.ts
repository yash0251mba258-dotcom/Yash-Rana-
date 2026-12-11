import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { AdvisorResponse, DatasetProfile } from '../types/analysis';
import { db, handleFirestoreError, OperationType } from './firebase';

export interface SavedAnalysisRecord {
  id: string;
  ownerId: string;
  title: string;
  fileName: string;
  selectedSheet: string;
  rowCount: number;
  columnCount: number;
  businessQuestion: string;
  targetColumn: string;
  likelyDomain: string;
  profile: DatasetProfile;
  advisor: AdvisorResponse | null;
  createdAtMs: number;
  updatedAtMs: number;
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function truncateStr(val: string | undefined, maxLen: number): string {
  const s = (val ?? '').trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function generateValidDocId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `an_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `an_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function syncUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const payload = {
      uid: user.uid,
      displayName: truncateStr(user.displayName ?? 'AlgoAdvisor User', 120),
      email: truncateStr(user.email ?? '', 254),
      photoURL: truncateStr(user.photoURL ?? '', 500),
      updatedAt: serverTimestamp(),
    };

    if (!snap.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: payload.displayName,
        email: payload.email,
        photoURL: payload.photoURL,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function buildCompactCloudProfile(profile: DatasetProfile): DatasetProfile {
  // Never store unmasked rawSampleRows in Firestore; keep columns compact so document < 1MB
  const compact: DatasetProfile = {
    ...profile,
    rawSampleRows: [],
    columns: profile.columns.slice(0, 120).map((c) => ({
      ...c,
      sampleValues: c.maskedSampleValues,
    })),
  };
  return stripUndefinedDeep(compact);
}

export async function saveAnalysisToFirestore(params: {
  ownerId: string;
  existingId?: string | null;
  title?: string;
  profile: DatasetProfile;
  advisor: AdvisorResponse | null;
  businessQuestion?: string;
  targetColumn?: string;
}): Promise<string> {
  const { ownerId, existingId, profile, advisor, businessQuestion, targetColumn } = params;
  const docId = existingId && /^[a-zA-Z0-9_-]{1,128}$/.test(existingId)
    ? existingId
    : generateValidDocId();
  const path = `analyses/${docId}`;
  const ref = doc(db, 'analyses', docId);

  const safeTitle = truncateStr(
    params.title ||
      (profile.selectedSheet
        ? `${profile.fileName} (${profile.selectedSheet})`
        : profile.fileName),
    200
  );

  const compactProfile = buildCompactCloudProfile(profile);
  const cleanAdvisor = advisor ? stripUndefinedDeep(advisor) : null;
  const likelyDomain = truncateStr(
    advisor?.datasetSummary?.likelyDomain ?? 'Unclassified',
    200
  );

  try {
    if (existingId) {
      await updateDoc(ref, {
        title: safeTitle,
        businessQuestion: truncateStr(businessQuestion, 1000),
        targetColumn: truncateStr(targetColumn, 200),
        likelyDomain,
        profile: compactProfile,
        advisor: cleanAdvisor,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: docId,
        ownerId,
        title: safeTitle,
        fileName: truncateStr(profile.fileName, 260),
        selectedSheet: truncateStr(profile.selectedSheet, 128),
        rowCount: Math.max(0, Math.floor(profile.rowCount)),
        columnCount: Math.max(0, Math.floor(profile.columnCount)),
        businessQuestion: truncateStr(businessQuestion, 1000),
        targetColumn: truncateStr(targetColumn, 200),
        likelyDomain,
        profile: compactProfile,
        advisor: cleanAdvisor,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return docId;
  } catch (error) {
    handleFirestoreError(
      error,
      existingId ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'seconds' in val) {
    return Number((val as { seconds: number }).seconds) * 1000;
  }
  return Date.now();
}

export async function listUserAnalyses(ownerId: string): Promise<SavedAnalysisRecord[]> {
  const path = 'analyses';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', ownerId),
      limit(25)
    );
    const snap = await getDocs(q);
    const records: SavedAnalysisRecord[] = snap.docs.map((d) => {
      const data = d.data();
      const rawProfile = data.profile as DatasetProfile;
      const hydratedProfile: DatasetProfile = {
        ...rawProfile,
        rawSampleRows: rawProfile.maskedSampleRows ?? [],
      };
      return {
        id: String(data.id ?? d.id),
        ownerId: String(data.ownerId ?? ownerId),
        title: String(data.title ?? data.fileName ?? 'Untitled Analysis'),
        fileName: String(data.fileName ?? 'dataset.csv'),
        selectedSheet: String(data.selectedSheet ?? ''),
        rowCount: Number(data.rowCount ?? 0),
        columnCount: Number(data.columnCount ?? 0),
        businessQuestion: String(data.businessQuestion ?? ''),
        targetColumn: String(data.targetColumn ?? ''),
        likelyDomain: String(data.likelyDomain ?? 'Unclassified'),
        profile: hydratedProfile,
        advisor: (data.advisor as AdvisorResponse | null) ?? null,
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
      };
    });

    records.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    return records;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteAnalysisFromFirestore(analysisId: string): Promise<void> {
  const path = `analyses/${analysisId}`;
  try {
    await deleteDoc(doc(db, 'analyses', analysisId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
