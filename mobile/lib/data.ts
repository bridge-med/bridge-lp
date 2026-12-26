// Concrete collections + import/export helpers.

import { Alert } from './alert';
import { MODULES, moduleCollection } from './modules';
import { snapshotKeys } from './storage';
import { Collection } from './store';
import type { AssetCandidate, BaseRecord, CareerOutput, ExportBundle, LangCard, LogInsight, QuickMemo, Reflection, Task, WorkLog } from './types';

export const workLogs = new Collection<WorkLog>('work_logs', '仕事ログ', 'date');
export const quickMemos = new Collection<QuickMemo>('quick_memos', 'メモ', 'content');
export const tasks = new Collection<Task>('tasks', 'タスク', 'title');
export const reflections = new Collection<Reflection>('reflections', '振り返り');
export const careerOutputs = new Collection<CareerOutput>('career_outputs', 'キャリア変換');
export const langCards = new Collection<LangCard>('lang_cards', '学習カード');
// v1.1 assetization (経験→キャリア資産)
export const logInsights = new Collection<LogInsight>('log_insights', '資産化分析', 'logId');
export const assetCandidates = new Collection<AssetCandidate>('asset_candidates', '資産候補', 'title');

const everything = (): Collection<BaseRecord>[] => [
  workLogs, quickMemos, tasks, reflections, careerOutputs, langCards, logInsights, assetCandidates,
  ...MODULES.map((m) => moduleCollection(m.key)),
];

export async function loadAll(): Promise<void> {
  await Promise.all(everything().map((c) => c.load()));
}

export function buildExport(): ExportBundle {
  return {
    app: 'bridge-worklog',
    version: 1,
    exportedAt: new Date().toISOString(),
    workLogs: workLogs.getSnapshot(),
    quickMemos: quickMemos.getSnapshot(),
    tasks: tasks.getSnapshot(),
    reflections: reflections.getSnapshot(),
    careerOutputs: careerOutputs.getSnapshot(),
    langCards: langCards.getSnapshot(),
    modules: Object.fromEntries(MODULES.map((m) => [m.key, moduleCollection(m.key).getSnapshot()])),
    logInsights: logInsights.getSnapshot(),
    assetCandidates: assetCandidates.getSnapshot(),
  };
}

type Replacement = [list: Collection<BaseRecord>, items: BaseRecord[]];

const isRecords = (v: unknown): boolean => Array.isArray(v) && v.every((x) => !!x && typeof x === 'object' && typeof x.id === 'string');

/** 書き出したファイルを読み、どの一覧を何に入れ替えるかを返す。欠けや形のちがいがあれば断る(いまの記録を空にしない) */
function readBundle(raw: string): Replacement[] {
  const refuse = (why: string) => new Error(`${why}\nいまの記録は変えていません。`);
  let file: Partial<ExportBundle> | null;
  try {
    file = JSON.parse(raw);
  } catch {
    throw refuse('JSONとして読み取れませんでした。');
  }
  if (file?.app !== 'bridge-worklog') throw refuse('BRIDGE Worklog のバックアップファイルではありません。');
  const { modules } = file;
  const next = [
    [workLogs, file.workLogs],
    [quickMemos, file.quickMemos],
    [tasks, file.tasks],
    [reflections, file.reflections],
    [careerOutputs, file.careerOutputs],
    // 版を重ねて増えた項目。古いファイルにはない
    [langCards, file.langCards ?? []],
    [logInsights, file.logInsights ?? []],
    [assetCandidates, file.assetCandidates ?? []],
    ...(modules ? MODULES.map((m) => [moduleCollection(m.key), modules[m.key] ?? []]) : []),
  ] as Replacement[];
  // 日付のないログを入れると、それを出す画面が開けなくなる
  const bad = next.filter(([list, items]) => !isRecords(items) || (list === workLogs && !(items as WorkLog[]).every((l) => typeof l.date === 'string')));
  if (bad.length) throw refuse(`ファイルの中身が欠けているか、形が違います(${bad.map(([list]) => list.label).join('、')})。`);
  return next;
}

async function replaceAll(next: Replacement[]): Promise<void> {
  const restore = await snapshotKeys(next.map(([list]) => list.key));
  try {
    for (const [list, items] of next) await list.replaceAll(items);
  } catch {
    const restored = await restore();
    await Promise.all(next.map(([list]) => list.reload()));
    throw new Error(
      `この端末に書き込めなかったので、取り込みをやめました。\n${restored ? 'いまの記録は変えていません。' : '一部の記録を元に戻せませんでした。バックアップのファイルを消さずに残してください。'}`,
    );
  }
}

/** バックアップを読み、いまの件数と並べて見せる。選ばれたときだけ入れ替え、終わったら `done` を呼ぶ */
export async function confirmImport(raw: string, done: () => void): Promise<void> {
  const failed = (e: unknown) => Alert.alert('取り込み失敗', e instanceof Error ? e.message : '不明なエラー');
  try {
    const next = readBundle(raw);
    await Promise.all(next.map(([list]) => list.reload())); // 件数は、保存してある中身で数える
    const counts = next
      .map(([list, items]) => ({ label: list.label, now: list.getSnapshot().length, after: items.length }))
      .filter(({ now, after }) => now || after)
      .map(({ label, now, after }) => `${label}: いま ${now}件 → ${after}件`);
    const run = async () => {
      await replaceAll(next);
      done();
      Alert.alert('取り込み完了', 'バックアップを読み込みました。');
    };
    Alert.alert('いまの記録と入れ替えますか', `いまの記録を消して、ファイルの中身にします。元には戻せません。\n\n${counts.join('\n') || 'ファイルに記録はありません。'}`, [
      { text: 'やめる', style: 'cancel' },
      { text: '入れ替える', style: 'destructive', onPress: () => void run().catch(failed) },
    ]);
  } catch (e) {
    failed(e);
  }
}

export async function clearAll(): Promise<void> {
  await Promise.all(everything().map((c) => c.clear()));
}
