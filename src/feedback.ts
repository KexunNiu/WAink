import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import { isFeedbackOn } from '@/settings/preferences';

// 扫描各阶段的音效和震动。音效由 scripts/make-sounds.mjs 生成。

const {
  impactAsync,
  notificationAsync,
  performAndroidHapticsAsync,
  AndroidHaptics,
  ImpactFeedbackStyle,
  NotificationFeedbackType,
} = Haptics;

/** Android 的 impactAsync 是用马达模拟的，短促的力度要用系统自带的震感才清脆 */
function tap(ios: Haptics.ImpactFeedbackStyle, android: Haptics.AndroidHaptics) {
  return Platform.OS === 'android' ? performAndroidHapticsAsync(android) : impactAsync(ios);
}

// 由轻到重。Android 只选了所有系统版本都有的几种
const TENSION = [
  () => tap(ImpactFeedbackStyle.Soft, AndroidHaptics.Clock_Tick),
  () => tap(ImpactFeedbackStyle.Light, AndroidHaptics.Keyboard_Tap),
  () => tap(ImpactFeedbackStyle.Medium, AndroidHaptics.Context_Click),
  () => tap(ImpactFeedbackStyle.Heavy, AndroidHaptics.Long_Press),
] as const;

const EVENTS = {
  scan: {
    sound: require('../assets/sounds/scan.wav'),
    // 松手弹开的那一下，要干脆
    haptic: () => tap(ImpactFeedbackStyle.Rigid, AndroidHaptics.Long_Press),
  },
  found: {
    sound: require('../assets/sounds/found.wav'),
    haptic: () => notificationAsync(NotificationFeedbackType.Success),
  },
  noVehicle: {
    sound: require('../assets/sounds/fail.wav'),
    haptic: () => notificationAsync(NotificationFeedbackType.Warning),
  },
  error: {
    sound: require('../assets/sounds/fail.wav'),
    haptic: () => notificationAsync(NotificationFeedbackType.Error),
  },
} as const;

export type FeedbackEvent = keyof typeof EVENTS;

let players: Record<FeedbackEvent, AudioPlayer> | null = null;

/** 提前加载音效，第一次播放才不会慢半拍 */
export function prepareFeedback() {
  if (players) return;
  try {
    // 手机静音时不出声，也不打断正在放的音乐
    setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
    players = {
      scan: createAudioPlayer(EVENTS.scan.sound),
      found: createAudioPlayer(EVENTS.found.sound),
      noVehicle: createAudioPlayer(EVENTS.noVehicle.sound),
      error: createAudioPlayer(EVENTS.error.sound),
    };
  } catch {
    // 没有声音不影响扫描
  }
}

/** 按住扫描按钮、弹簧压紧途中的一格震动，没有音效 */
export function tensionTick(strength: 0 | 1 | 2 | 3) {
  if (isFeedbackOn('haptics') && Platform.OS !== 'web') TENSION[strength]().catch(() => {});
}

/** 音效和震动都是锦上添花，出错就算了 */
export function feedback(event: FeedbackEvent) {
  if (isFeedbackOn('haptics') && Platform.OS !== 'web') EVENTS[event].haptic().catch(() => {});
  if (!isFeedbackOn('sound')) return;
  prepareFeedback();
  const player = players?.[event];
  // 播完后停在末尾，要先倒回开头
  player
    ?.seekTo(0)
    .then(() => player.play())
    .catch(() => {});
}
