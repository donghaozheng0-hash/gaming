/**
 * UI-MVP-01 锁定验收尺子。supervisor 所有，engineer 绝对只读。
 * 恰好 8 个用例，不得 skip/todo/only。
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const storePath = resolve(root, "src/app/LocalPlayerSessionStore.ts");
const controllerPath = resolve(root, "src/app/AppShellController.ts");

async function load(path: string): Promise<Record<string, unknown>> {
  return import(pathToFileURL(path).href);
}

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key: string): string | null {
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      values.set(key, value);
    },
    dump(): Record<string, string> {
      return Object.fromEntries(values);
    },
  };
}

async function makeStore(storage = memoryStorage()) {
  const module = await load(storePath);
  const Store = module.LocalPlayerSessionStore as new (storage: ReturnType<typeof memoryStorage>) => {
    load(): unknown;
    saveLocalGuest(displayName: string): unknown;
  };
  return { module, storage, store: new Store(storage) };
}

async function makeController(options: { savedName?: string; launches?: string[] } = {}) {
  const { module: storeModule, storage, store } = await makeStore();
  if (options.savedName !== undefined) store.saveLocalGuest(options.savedName);
  const controllerModule = await load(controllerPath);
  const Controller = controllerModule.AppShellController as new (deps: {
    sessionStore: typeof store;
    progress: { currentDepth: number; highestClearedDepth: number };
    onLaunchInfinite: () => void;
  }) => {
    snapshot(): Record<string, unknown>;
    continueFromSplash(): void;
    enterLocalGuest(name: string): void;
    launchInfinite(): void;
    dispose(): void;
  };
  const launches = options.launches ?? [];
  return {
    storeModule,
    storage,
    launches,
    controller: new Controller({
      sessionStore: store,
      progress: { currentDepth: 7, highestClearedDepth: 6 },
      onLaunchInfinite: () => launches.push("launch"),
    }),
  };
}

describe("UI-MVP-01 · 本地会话", () => {
  it("缺少记录返回 null，保存会 trim 并写入唯一 schema v1", async () => {
    const { module, storage, store } = await makeStore();
    expect(store.load()).toBeNull();
    expect(module.LOCAL_PLAYER_SESSION_KEY).toBe("futa.player.session.v1");
    expect(store.saveLocalGuest("  云游者  ")).toEqual({
      schemaVersion: 1,
      kind: "local-guest",
      displayName: "云游者",
    });
    expect(JSON.parse(storage.dump()["futa.player.session.v1"])).toEqual(store.load());
  });

  it("坏 JSON、坏版本、坏 kind 与坏昵称全部失败快而响", async () => {
    const invalid = [
      "{",
      "null",
      "[]",
      JSON.stringify({ schemaVersion: 2, kind: "local-guest", displayName: "云游者" }),
      JSON.stringify({ schemaVersion: 1, kind: "wechat", displayName: "云游者" }),
      JSON.stringify({ schemaVersion: 1, kind: "local-guest", displayName: "" }),
      JSON.stringify({ schemaVersion: 1, kind: "local-guest", displayName: "一二三四五六七八九" }),
      JSON.stringify({ schemaVersion: 1, kind: "local-guest", displayName: 7 }),
      JSON.stringify({ schemaVersion: 1, kind: "local-guest", displayName: "云游者", wechatOpenId: "forbidden" }),
      JSON.stringify({ schemaVersion: 1, kind: "local-guest", displayName: "云游者", unexpectedField: true }),
      JSON.stringify({ schemaVersion: 1, kind: "local-guest", displayName: " 云游者 " }),
    ];
    for (const value of invalid) {
      const { store } = await makeStore(memoryStorage({ "futa.player.session.v1": value }));
      expect(() => store.load()).toThrow();
    }
  });

  it("昵称按 Unicode 字符计数，边界 1/8 通过，0/9 拒绝", async () => {
    const { store } = await makeStore();
    expect(store.saveLocalGuest("符")).toMatchObject({ displayName: "符" });
    expect(store.saveLocalGuest("🐉🐉🐉🐉🐉🐉🐉🐉")).toMatchObject({ displayName: "🐉🐉🐉🐉🐉🐉🐉🐉" });
    expect(() => store.saveLocalGuest("   ")).toThrow();
    expect(() => store.saveLocalGuest("🐉🐉🐉🐉🐉🐉🐉🐉🐉")).toThrow();
  });
});

describe("UI-MVP-01 · 壳层状态机", () => {
  it("无会话固定从 splash 进入 localLogin，不自动跳转", async () => {
    const { controller, launches } = await makeController();
    expect(controller.snapshot()).toMatchObject({ phase: "splash", session: null });
    expect(launches).toEqual([]);
    controller.continueFromSplash();
    expect(controller.snapshot()).toMatchObject({ phase: "localLogin", session: null });
    expect(launches).toEqual([]);
  });

  it("已有会话从 splash 进入 home，并保留既有无限深度只读快照", async () => {
    const { controller, launches } = await makeController({ savedName: "云游者" });
    controller.continueFromSplash();
    expect(controller.snapshot()).toMatchObject({
      phase: "home",
      session: { schemaVersion: 1, kind: "local-guest", displayName: "云游者" },
      progress: { currentDepth: 7, highestClearedDepth: 6 },
    });
    expect(launches).toEqual([]);
  });

  it("localLogin 提交真实持久化后进入 home", async () => {
    const { controller, storage, launches } = await makeController();
    controller.continueFromSplash();
    controller.enterLocalGuest("  墨客  ");
    expect(controller.snapshot()).toMatchObject({
      phase: "home",
      session: { displayName: "墨客" },
    });
    expect(JSON.parse(storage.dump()["futa.player.session.v1"])).toMatchObject({ displayName: "墨客" });
    expect(launches).toEqual([]);
  });

  it("非法/重复转移与 dispose 后调用均抛错，无限 runtime 恰启动一次", async () => {
    const { controller, launches } = await makeController({ savedName: "云游者" });
    expect(() => controller.launchInfinite()).toThrow();
    controller.continueFromSplash();
    expect(() => controller.enterLocalGuest("越权")).toThrow();
    controller.launchInfinite();
    expect(controller.snapshot()).toMatchObject({ phase: "launchingInfinite" });
    expect(launches).toEqual(["launch"]);
    expect(() => controller.launchInfinite()).toThrow();
    controller.dispose();
    expect(() => controller.continueFromSplash()).toThrow();
  });
});

describe("UI-MVP-01 · 真实装配与文案边界", () => {
  it("main/UI/index/style 暴露锁定 testid、palette 与本地/无限语义", () => {
    const main = readFileSync(resolve(root, "src/main.ts"), "utf8");
    const ui = readFileSync(resolve(root, "src/ui/AppShellUI.ts"), "utf8");
    const style = readFileSync(resolve(root, "src/style.css"), "utf8");
    const html = readFileSync(resolve(root, "index.html"), "utf8");
    expect(main).toContain("AppShellController");
    expect(main).toContain("mountAppShellUi");
    expect(main).toContain("LocalInfiniteProgressStore");
    expect(main).toContain("onLaunchInfinite");
    expect([...main.matchAll(/new\s+InfiniteGameRuntime\s*\(/g)]).toHaveLength(1);
    expect(main.search(/new\s+InfiniteGameRuntime\s*\(/)).toBeGreaterThan(main.indexOf("onLaunchInfinite"));
    expect([...main.matchAll(/\.start\s*\(/g)]).toHaveLength(1);
    expect(main.search(/\.start\s*\(/)).toBeGreaterThan(main.indexOf("onLaunchInfinite"));
    for (const testId of [
      "app-shell-root", "app-splash", "app-enter", "app-local-login", "local-name",
      "local-login-submit", "local-login-disclosure", "app-home", "home-player-name",
      "home-current-depth", "home-highest", "home-infinite-entry",
    ]) expect(ui).toContain(testId);
    expect(ui).toContain("本地体验");
    expect(ui).toContain("微信账号尚未接入");
    expect(ui).toContain("无限爬塔");
    expect(ui).not.toMatch(/第\s*1[-—]\d+关|主线\s*1[-—]\d+/);
    expect(ui).not.toMatch(/\b(?:innerHTML|insertAdjacentHTML|fetch|XMLHttpRequest|WebSocket)\b/);
    expect(ui).toContain("config.visual.palette");
    expect(ui).not.toMatch(/#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color)\s*\(/i);
    expect(style).toContain("var(--app-paper)");
    expect(style).toContain("env(safe-area-inset-bottom)");
    expect(html).toMatch(/<html\s+lang="zh-CN">/);
    expect(html).toMatch(/<title>\s*符塔\s*<\/title>/);
  });
});
