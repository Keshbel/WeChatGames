export interface PlatformSDK {
  readonly name: string;
  loadBestScore(): number;
  saveBestScore(score: number): void;
  showRewardedAd(placement: string): Promise<boolean>;
}

const BEST_KEY = 'fever_corridor_best_v1';

class WebDemoSDK implements PlatformSDK {
  readonly name = 'web-demo';

  loadBestScore(): number {
    try {
      const raw = localStorage.getItem(BEST_KEY);
      const val = raw ? parseInt(raw, 10) : 0;
      return Number.isFinite(val) ? val : 0;
    } catch {
      return 0;
    }
  }

  saveBestScore(score: number): void {
    try {
      const prev = this.loadBestScore();
      if (score > prev) {
        localStorage.setItem(BEST_KEY, String(Math.floor(score)));
      }
    } catch {
      // ignore storage failures in private contexts
    }
  }

  async showRewardedAd(_placement: string): Promise<boolean> {
    // Stub for prototype: replace with wx.createRewardedVideoAd / ysdk / CrazyGames SDK
    return true;
  }
}

export const platformSDK: PlatformSDK = new WebDemoSDK();
