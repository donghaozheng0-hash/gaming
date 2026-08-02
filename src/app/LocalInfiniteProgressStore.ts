import type { GameConfig } from "../config";
import {
  assertInfiniteProgressV1,
  createInitialInfiniteProgress,
  type InfiniteProgressV1,
} from "../game/infinite/InfiniteRunController";

export const T8_INFINITE_PROGRESS_KEY = "futa.infinite.progress.v1";

export class LocalInfiniteProgressStore {
  constructor(private readonly storage: Pick<Storage, "getItem" | "setItem">) {}

  load(config: GameConfig): InfiniteProgressV1 {
    const raw = this.storage.getItem(T8_INFINITE_PROGRESS_KEY);
    if (raw === null) {
      return createInitialInfiniteProgress(config);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error: unknown) {
      throw new Error("infinite progress is not valid JSON", { cause: error });
    }

    return assertInfiniteProgressV1(parsed);
  }

  save(progress: InfiniteProgressV1): void {
    const checked = assertInfiniteProgressV1(progress);
    this.storage.setItem(T8_INFINITE_PROGRESS_KEY, JSON.stringify(checked));
  }
}
