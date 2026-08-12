import "./style.css";
import { AppShellController } from "./app/AppShellController";
import { InfiniteGameRuntime } from "./app/InfiniteGameRuntime";
import { LocalInfiniteProgressStore } from "./app/LocalInfiniteProgressStore";
import { LocalPlayerSessionStore } from "./app/LocalPlayerSessionStore";
import { loadGameConfig } from "./config";
import { shouldLoadDebugPanel, shouldShowStyleboard } from "./debug/gate";
import { mountAppShellUi, type AppShellUiHandle } from "./ui/AppShellUI";

const canvas = document.querySelector<HTMLCanvasElement>("#game-canvas");

if (!canvas) {
  throw new Error("Missing #game-canvas");
}

const config = loadGameConfig();
const seed = readSeed();
const infiniteProgress = new LocalInfiniteProgressStore(window.localStorage).load(config);
let runtime: InfiniteGameRuntime | undefined;
let shellUi: AppShellUiHandle | undefined;
const shellController = new AppShellController({
  sessionStore: new LocalPlayerSessionStore(window.localStorage),
  progress: {
    currentDepth: infiniteProgress.highestClearedDepth + 1,
    highestClearedDepth: infiniteProgress.highestClearedDepth,
  },
  onLaunchInfinite: () => {
    const nextRuntime = new InfiniteGameRuntime({
      canvas,
      config,
      baseSeed: seed,
      storage: window.localStorage,
    });
    shellUi?.dispose();
    shellUi = undefined;
    try {
      nextRuntime.start();
      runtime = nextRuntime;
    } catch (error: unknown) {
      nextRuntime.dispose();
      throw error;
    }
  },
});
shellUi = mountAppShellUi({ config, controller: shellController });

// 外层 import.meta.env.DEV 是静态守门:生产构建时整块连同动态 chunk 被摇树剔除,
// 因此内层 isDev 实参在此恒为 true(gate 的完整语义由尺子单测钉住)。
if (import.meta.env.DEV && shouldLoadDebugPanel(window.location.search, true)) {
  import("./debug/panel")
    .then((module) => module.mountDebugPanel({ config, seed }))
    .catch((error: unknown) => {
      console.error("[debug] 调参台加载失败:", error);
    });
}

if (import.meta.env.DEV && shouldShowStyleboard(window.location.search, true)) {
  import("./debug/styleboard")
    .then((module) => module.mountStyleboard({ config }))
    .catch((error: unknown) => {
      console.error("[debug] 草图板加载失败:", error);
    });
}

if (import.meta.env.DEV && import.meta.hot) {
  import.meta.hot.dispose(() => {
    shellUi?.dispose();
    shellController.dispose();
    runtime?.dispose();
  });
}

function readSeed(): number {
  const value = new URLSearchParams(location.search).get("seed");
  if (value === null) return 1;

  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : 1;
}
