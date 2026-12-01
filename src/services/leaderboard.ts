import type { KeyValueStore } from './save';

export interface ScoreEntry {
  name: string;
  score: number;
  levelId: string;
}

/** Bảng chiến dịch (điểm từng màn) và bảng Sinh tồn. Bảng được chọn theo `levelId` của bản ghi. */
export type Board = 'campaign' | 'survival';
export const boardOf = (levelId: string): Board => (levelId === 'survival' ? 'survival' : 'campaign');

export interface LeaderboardService {
  /** Nơi lưu điểm, dùng để thông báo cho người chơi. */
  readonly source: 'firestore' | 'local';
  submit(entry: ScoreEntry): Promise<void>;
  top(limit: number, board?: Board): Promise<ScoreEntry[]>;
}

export const MAX_NAME = 16;
export const MAX_SCORE = 1_000_000;

/** Làm sạch và kiểm tra bản ghi. Trả về null nếu không hợp lệ. */
export function sanitizeEntry(e: ScoreEntry): ScoreEntry | null {
  const name = String(e.name ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, MAX_NAME);
  const score = Math.floor(Number(e.score));
  const levelId = String(e.levelId ?? '');
  if (!name || !Number.isFinite(score) || score < 0 || score > MAX_SCORE) return null;
  if (!/^l\d{1,2}$/.test(levelId) && levelId !== 'survival') return null;
  return { name, score, levelId };
}

const sortDesc = (list: ScoreEntry[]) => [...list].sort((a, b) => b.score - a.score);

/** Bảng xếp hạng lưu trên máy. */
export class LocalLeaderboard implements LeaderboardService {
  readonly source = 'local' as const;
  private static KEYS: Record<Board, string> = { campaign: 'tiny-game-scores', survival: 'tiny-game-survival-scores' };

  constructor(private readonly store: KeyValueStore | null = defaultStore()) {}

  private read(board: Board): ScoreEntry[] {
    try {
      const raw = this.store?.getItem(LocalLeaderboard.KEYS[board]);
      const data: unknown = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(data)) return [];
      return data.map((d) => sanitizeEntry(d as ScoreEntry)).filter((d): d is ScoreEntry => d !== null && boardOf(d.levelId) === board);
    } catch {
      return [];
    }
  }

  async submit(entry: ScoreEntry): Promise<void> {
    const clean = sanitizeEntry(entry);
    if (!clean) throw new Error('Bản ghi điểm không hợp lệ');
    const board = boardOf(clean.levelId);
    const list = sortDesc([...this.read(board), clean]).slice(0, 100);
    this.store?.setItem(LocalLeaderboard.KEYS[board], JSON.stringify(list));
  }

  async top(limit: number, board: Board = 'campaign'): Promise<ScoreEntry[]> {
    return sortDesc(this.read(board)).slice(0, limit);
  }
}

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

/** Mỗi bảng một collection, để không cần chỉ mục ghép khi lọc theo chế độ và sắp theo điểm. */
const COLLECTION: Record<Board, string> = { campaign: 'scores', survival: 'survivalScores' };

/** Bảng xếp hạng Firestore, gọi qua REST nên không cần SDK. */
export class FirestoreLeaderboard implements LeaderboardService {
  readonly source = 'firestore' as const;

  constructor(
    private readonly projectId: string,
    private readonly apiKey: string,
    private readonly fetchFn: FetchFn = (i, init) => fetch(i, init),
  ) {}

  private url(path: string): string {
    const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(this.projectId)}/databases/(default)/documents`;
    return `${base}${path}?key=${encodeURIComponent(this.apiKey)}`;
  }

  async submit(entry: ScoreEntry): Promise<void> {
    const clean = sanitizeEntry(entry);
    if (!clean) throw new Error('Bản ghi điểm không hợp lệ');
    const res = await this.fetchFn(this.url(`/${COLLECTION[boardOf(clean.levelId)]}`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          name: { stringValue: clean.name },
          score: { integerValue: String(clean.score) },
          levelId: { stringValue: clean.levelId },
        },
      }),
    });
    if (!res.ok) throw new Error(`Gửi điểm thất bại (${res.status})`);
  }

  async top(limit: number, board: Board = 'campaign'): Promise<ScoreEntry[]> {
    const res = await this.fetchFn(this.url(':runQuery'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: COLLECTION[board] }],
          orderBy: [{ field: { fieldPath: 'score' }, direction: 'DESCENDING' }],
          limit,
        },
      }),
    });
    if (!res.ok) throw new Error(`Tải bảng xếp hạng thất bại (${res.status})`);
    const rows = (await res.json()) as Array<{ document?: { fields?: Record<string, Record<string, string>> } }>;
    const out: ScoreEntry[] = [];
    for (const row of rows) {
      const f = row.document?.fields;
      if (!f) continue;
      const entry = sanitizeEntry({
        name: f.name?.stringValue ?? '',
        score: Number(f.score?.integerValue ?? f.score?.doubleValue ?? NaN),
        levelId: f.levelId?.stringValue ?? '',
      });
      if (entry && boardOf(entry.levelId) === board) out.push(entry);
    }
    return out;
  }
}

/** Thử dịch vụ chính, nếu lỗi thì dùng bản lưu trên máy. */
export class FallbackLeaderboard implements LeaderboardService {
  constructor(
    private readonly primary: LeaderboardService,
    private readonly fallback: LeaderboardService,
  ) {}

  get source(): 'firestore' | 'local' {
    return this.primary.source;
  }

  async submit(entry: ScoreEntry): Promise<void> {
    // Luôn lưu bản trên máy để người chơi không mất điểm khi mất mạng.
    await this.fallback.submit(entry).catch(() => undefined);
    await this.primary.submit(entry);
  }

  async top(limit: number, board: Board = 'campaign'): Promise<ScoreEntry[]> {
    try {
      return await this.primary.top(limit, board);
    } catch {
      return this.fallback.top(limit, board);
    }
  }
}

export function createLeaderboard(env: { VITE_FIREBASE_PROJECT_ID?: string; VITE_FIREBASE_API_KEY?: string }): LeaderboardService {
  const local = new LocalLeaderboard();
  const { VITE_FIREBASE_PROJECT_ID: pid, VITE_FIREBASE_API_KEY: key } = env;
  if (pid && key) return new FallbackLeaderboard(new FirestoreLeaderboard(pid, key), local);
  return local;
}

function defaultStore(): KeyValueStore | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}
