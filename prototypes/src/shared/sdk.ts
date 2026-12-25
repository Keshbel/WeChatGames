export interface PlatformSDK {
  readonly name: string;
  load<T>(key: string, fallback: T): T;
  save<T>(key: string, data: T): void;
  showRewardedAd(placement: string): Promise<boolean>;
}

class WebWeChatStubSDK implements PlatformSDK {
  readonly name = 'web-wechat-stub';

  load<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return structuredClone(fallback);
      return { ...structuredClone(fallback), ...JSON.parse(raw) };
    } catch {
      return structuredClone(fallback);
    }
  }

  save<T>(key: string, data: T): void {
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch {
      // Ignore storage quota/privacy mode errors
    }
  }

  async showRewardedAd(_placement: string): Promise<boolean> {
    // Swap with wx.createRewardedVideoAd / YaGames.adv.showRewardedVideo on target platform
    return true;
  }
}

export const sdk: PlatformSDK = new WebWeChatStubSDK();
