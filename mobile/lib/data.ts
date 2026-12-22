// Concrete collections + import/export helpers.

import { clearModules, exportModules, importModules, loadModules, moduleNames, reloadModules } from './modules';
import { snapshotCollections } from './storage';
import { Collection } from './store';
import type { CareerOutput, ExportBundle, LangCard, QuickMemo, Reflection, Task, WorkLog } from './types';

export const workLogs = new Collection<WorkLog>('work_logs');
export const quickMemos = new Collection<QuickMemo>('quick_memos');
export const tasks = new Collection<Task>('tasks');
export const reflections = new Collection<Reflection>('reflections');
export const careerOutputs = new Collection<CareerOutput>('career_outputs');
export const langCards = new Collection<LangCard>('lang_cards');

export async function loadAll(): Promise<void> {
  await Promise.all([
    workLogs.load(),
    quickMemos.load(),
    tasks.load(),
    reflections.load(),
    careerOutputs.load(),
    langCards.load(),
    loadModules(),
  ]);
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
    modules: exportModules(),
  };
}

/** Validate + import a bundle, replacing all local data. Throws on invalid input. */
export async function importBundle(raw: string): Promise<void> {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error('JSONとして読み取れませんでした。');
  }
  const b = data as Partial<ExportBundle>;
  if (!b || b.app !== 'bridge-worklog') {
    throw new Error('BRIDGE Worklog のバックアップファイルではありません。');
  }
  // 欠けや型違いのあるファイルで、いまの記録を空にしない
  const records = (v: unknown) => Array.isArray(v) && v.every((x) => !!x && typeof x === 'object' && typeof (x as { id?: unknown }).id === 'string');
  const optional = [b.reflections, b.careerOutputs, b.langCards, ...Object.values(b.modules ?? {})];
  if (![b.workLogs, b.quickMemos, b.tasks].every(records) || !optional.every((v) => v === undefined || records(v))) {
    throw new Error('ファイルの中身が欠けているか、形が違います。いまのデータは変えていません。');
  }
  const all = [workLogs, quickMemos, tasks, reflections, careerOutputs, langCards];
  const restore = await snapshotCollections([...all.map((c) => c.name), ...moduleNames()]);
  try {
    await workLogs.replaceAll(b.workLogs!);
    await quickMemos.replaceAll(b.quickMemos!);
    await tasks.replaceAll(b.tasks!);
    await reflections.replaceAll(b.reflections ?? []);
    await careerOutputs.replaceAll(b.careerOutputs ?? []);
    await langCards.replaceAll(b.langCards ?? []);
    await importModules(b.modules);
  } catch {
    await restore();
    await Promise.all([...all.map((c) => c.reload()), reloadModules()]);
    throw new Error('保存できなかったので、取り込みを中止しました。いまのデータは変えていません。');
  }
}

export async function clearAll(): Promise<void> {
  await Promise.all([
    workLogs.clear(),
    quickMemos.clear(),
    tasks.clear(),
    reflections.clear(),
    careerOutputs.clear(),
    langCards.clear(),
    clearModules(),
  ]);
}
