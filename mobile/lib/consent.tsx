// 外部の AI へ送る前の確認。何を・どこへ・何のために送るかを見せ、その都度選んでもらう。
// 同意は保存しない(毎回聞く)。設定で止めると、聞かずに端末の中だけで作る。

import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { Modal, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Button } from '../components/ui';
import { Alert } from './alert';
import type { Approve, Choice } from './backend';
import { credits } from './credits';
import { prefs } from './prefs';
import { colors, radius, spacing, type } from './theme';

const PURPOSE: Record<string, string> = {
  tasks: '文章をタスクに分ける',
  memo: 'メモを読みやすく整える',
  reflection: 'ふり返りを作る',
  career: '職務経歴などの下書きを作る',
  workstyle: '働き方タイプをまとめる',
  translate: '学習カードの訳と単語を作る',
};

const LABEL: Record<string, string> = {
  dump: '書いた文章',
  today: '今日の日付',
  input: 'メモ',
  logsText: '仕事ログ',
  label: '作る文章の種類',
  profession: '職種',
  role: '立場',
  material: '記録の抜き出し',
  text: '変換する文章',
  lang: '訳す言語',
};

/** 送る中身を、項目名つきで全部並べる */
function describe(input: Record<string, unknown>): string {
  return Object.entries(input)
    .flatMap(([k, v]) => (v && typeof v === 'object' ? Object.entries(v) : [[k, v]]))
    .filter(([, v]) => String(v ?? '') !== '')
    .map(([k, v]) => `【${LABEL[String(k)] ?? k}】\n${String(v)}`)
    .join('\n\n');
}

export function useAiSend(cost: number): { approve: Approve; dialog: ReactElement | null } {
  const [req, setReq] = useState<{ kind: string; input: Record<string, unknown> } | null>(null);
  const resolve = useRef<((c: Choice) => void) | null>(null);
  const spent = useRef(false);
  const low = useWindowDimensions().height < 500;

  const choose = useCallback((c: Choice) => {
    const done = resolve.current;
    resolve.current = null; // 連打しても1回だけ
    if (!done) return;
    setReq(null);
    done(c);
  }, []);

  /* 確認中に画面を離れたら「やめる」にする。返事を待ったままだと、次から AI が黙って動かない */
  useEffect(() => () => {
    resolve.current?.('cancel');
    resolve.current = null;
  }, []);

  const approve: Approve = {
    async ask(next) {
      spent.current = false;
      await prefs.load();
      if (prefs.getSnapshot().aiOff) return 'local';
      const choice = await new Promise<Choice>((r) => {
        resolve.current = r;
        setReq(next);
      });
      if (choice !== 'send') return choice;
      await credits.load();
      if (!(await credits.spend(cost))) {
        Alert.alert('コインが足りません', `送るには ${cost} コイン必要です。`, [
          { text: '閉じる', style: 'cancel' },
          { text: 'コインを見る', onPress: () => router.push('/coins') },
        ]);
        return 'cancel';
      }
      spent.current = true;
      return choice;
    },
    failed() {
      if (spent.current) void credits.add(cost);
      spent.current = false;
    },
  };

  const dialog = req ? (
    <Modal visible transparent animationType="fade" onRequestClose={() => choose('cancel')}>
      <View style={styles.backdrop}>
        <View style={styles.box} accessibilityViewIsModal>
          <Text style={type.h2}>外部の AI に送りますか</Text>
          <Text style={[type.body, styles.warn]}>
            患者さんや同僚の氏名、ID、生年月日など、人を特定できる内容が入っている場合は送らないでください。
          </Text>
          {/* 説明と中身だけが動く。ボタンは低い画面でも隠れない */}
          <ScrollView style={styles.scroll} contentContainerStyle={{ gap: spacing.sm }}>
            <Text style={type.body}>
              目的:{PURPOSE[req.kind] ?? req.kind}{'\n'}
              送り先:開発者のサーバー(Supabase)を通して Google の Gemini API
            </Text>
            <Text style={type.label}>送る内容</Text>
            <View style={styles.preview}>
              <Text style={type.body} selectable>{describe(req.input)}</Text>
            </View>
            <Text style={type.muted}>送り先での保存の期間と学習への利用は、このアプリからは確かめられません。</Text>
          </ScrollView>
          <View style={[styles.actions, low && styles.row]}>
            <View style={low && styles.cell}><Button label="送らずに端末の中で作る" onPress={() => choose('local')} /></View>
            <View style={low && styles.cell}><Button label={`この内容を送る(${cost}コイン)`} variant="ghost" onPress={() => choose('send')} /></View>
            <View style={low && styles.cell}><Button label="やめる" variant="ghost" onPress={() => choose('cancel')} /></View>
          </View>
        </View>
      </View>
    </Modal>
  ) : null;

  return { approve, dialog };
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: spacing.md, backgroundColor: 'rgba(20,41,61,0.45)' },
  box: { backgroundColor: colors.bg, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm, maxHeight: '94%', width: '100%', maxWidth: 620, alignSelf: 'center' },
  warn: { color: colors.danger },
  scroll: { flexShrink: 1, flexGrow: 0 },
  actions: { gap: spacing.sm },
  row: { flexDirection: 'row' },
  cell: { flex: 1 },
  preview: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, padding: spacing.sm },
});
