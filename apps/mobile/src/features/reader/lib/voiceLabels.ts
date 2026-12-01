import type { TtsEngineKind } from '../../../native/index.ts';

/** Message-catalogue segment for each engine (`reader.voice.engine.<segment>.short|note`). */
export function engineSegment(engine: TtsEngineKind): 'android' | 'browser' | 'simulated' {
  switch (engine) {
    case 'android-native':
      return 'android';
    case 'web-speech':
      return 'browser';
    case 'simulation':
      return 'simulated';
  }
}
