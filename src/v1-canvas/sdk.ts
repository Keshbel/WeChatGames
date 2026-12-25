import type { MetaSaveData } from '../game/types';

export interface PlatformSDK {
  readonly name: string;
  loadMeta(): MetaSaveData;
  saveMeta(data: MetaSaveData): void;
  showRewardedAd(placement: string): Promise<boolean>;
}

const SAVE_KEY = 'fever_corridor_meta_v2';

const DEFAULT_META: MetaSaveData = {
  dnaBank: 0,
  bestScore: 0,
  totalKills: 0,
  runsCount: 0,
  levels: {},
};

class WebDemoSDK implements PlatformSDK {
  readonly name = 'web-demo';

  loadMeta(): MetaSaveData {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return { ...DEFAULT_META, levels: {} };
      const parsed = JSON.parse(raw) as Partial<MetaSaveData>;
      return {
        dnaBank: Number(parsed.dnaBank) || 0,
        bestScore: Number(parsed.bestScore) || 0,
        totalKills: Number(parsed.totalKills) || 0,
        runsCount: Number(parsed.runsCount) || 0,
        levels: parsed.levels && typeof parsed.levels === 'object' ? { ...parsed.levels } : {},
      };
    } catch {
      return { ...DEFAULT_META, levels: {} };
    }
  }

  saveMeta(data: MetaSaveData): void {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      // ignore private storage issues
    }
  }

  async showRewardedAd(_placement: string): Promise<boolean> {
    // Prototype stub: swap with WeChat wx.createRewardedVideoAd / Yandex / CrazyGames SDK
    return true;
  }
}

export const platformSDK: PlatformSDK = new WebDemoSDK();
