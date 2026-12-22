// react-native-web の Alert.alert は何もしないため、Web では確認と知らせが黙って消える。
// 画面側はこの Alert を使う(呼び方は React Native と同じ)。

import { Alert as NativeAlert, Platform, type AlertButton } from 'react-native';

function alert(title: string, message?: string, buttons?: AlertButton[]): void {
  if (Platform.OS !== 'web') return NativeAlert.alert(title, message, buttons);
  if (typeof window === 'undefined') return;
  const text = [title, message].filter(Boolean).join('\n\n');
  const action = buttons?.find((b) => b.style !== 'cancel' && b.onPress);
  if (!action) window.alert(text);
  else if (window.confirm(`${text}\n\nOK: ${action.text}`)) action.onPress?.();
}

export const Alert = { alert };
