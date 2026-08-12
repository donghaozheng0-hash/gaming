import type {
  LocalPlayerSessionStore,
  LocalPlayerSessionV1,
} from "./LocalPlayerSessionStore";

export type AppShellPhase = "splash" | "localLogin" | "home" | "launchingInfinite";

export interface AppShellProgressSnapshot {
  currentDepth: number;
  highestClearedDepth: number;
}

export interface AppShellSnapshot {
  phase: AppShellPhase;
  session: LocalPlayerSessionV1 | null;
  progress: AppShellProgressSnapshot;
}

interface AppShellControllerDeps {
  sessionStore: Pick<LocalPlayerSessionStore, "load" | "saveLocalGuest">;
  progress: AppShellProgressSnapshot;
  onLaunchInfinite: () => void;
}

export class AppShellController {
  private readonly sessionStore: AppShellControllerDeps["sessionStore"];
  private readonly progress: AppShellProgressSnapshot;
  private readonly onLaunchInfinite: () => void;
  private phase: AppShellPhase = "splash";
  private session: LocalPlayerSessionV1 | null;
  private disposed = false;

  constructor(deps: AppShellControllerDeps) {
    assertProgress(deps.progress);
    this.sessionStore = deps.sessionStore;
    this.progress = { ...deps.progress };
    this.onLaunchInfinite = deps.onLaunchInfinite;
    this.session = deps.sessionStore.load();
  }

  snapshot(): AppShellSnapshot {
    this.assertActive();
    return {
      phase: this.phase,
      session: this.session === null ? null : { ...this.session },
      progress: { ...this.progress },
    };
  }

  continueFromSplash(): void {
    this.assertPhase("splash", "continue from splash");
    this.phase = this.session === null ? "localLogin" : "home";
  }

  enterLocalGuest(displayName: string): void {
    this.assertPhase("localLogin", "enter local guest");
    this.session = this.sessionStore.saveLocalGuest(displayName);
    this.phase = "home";
  }

  launchInfinite(): void {
    this.assertPhase("home", "launch infinite");
    this.phase = "launchingInfinite";
    this.onLaunchInfinite();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
  }

  private assertPhase(expected: AppShellPhase, action: string): void {
    this.assertActive();
    if (this.phase !== expected) {
      throw new Error(`cannot ${action} while app shell is ${this.phase}`);
    }
  }

  private assertActive(): void {
    if (this.disposed) {
      throw new Error("app shell controller is disposed");
    }
  }
}

function assertProgress(progress: AppShellProgressSnapshot): void {
  if (!Number.isSafeInteger(progress.highestClearedDepth) || progress.highestClearedDepth < 0) {
    throw new Error("app shell highestClearedDepth must be a non-negative safe integer");
  }
  if (!Number.isSafeInteger(progress.currentDepth) || progress.currentDepth !== progress.highestClearedDepth + 1) {
    throw new Error("app shell currentDepth must follow highestClearedDepth");
  }
}
