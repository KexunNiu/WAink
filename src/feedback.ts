import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import { isFeedbackOn } from '@/settings/preferences';

// 扫描各阶段的音效和震动。音效由 scripts/make-sounds.mjs 生成。

const { impactAsync, notificationAsync, ImpactFeedbackStyle, NotificationFeedbackType } = Haptics;

const EVENTS = {
  scan: {
    sound: require('../assets/sounds/scan.wav'),
    haptic: () => impactAsync(ImpactFeedbackStyle.Light),
  },
  found: {
    sound: require('../assets/sounds/found.wav'),
    haptic: () => notificationAsync(NotificationFeedbackType.Success),
  },
  newCar: {
    sound: require('../assets/sounds/new-car.wav'),
    haptic: () => impactAsync(ImpactFeedbackStyle.Heavy),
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
      newCar: createAudioPlayer(EVENTS.newCar.sound),
      noVehicle: createAudioPlayer(EVENTS.noVehicle.sound),
      error: createAudioPlayer(EVENTS.error.sound),
    };
  } catch {
    // 没有声音不影响扫描
  }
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
