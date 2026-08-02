import type { GameConfig } from "../config";
import type { InfiniteRunSnapshot } from "../game/infinite/InfiniteRunController";

export type InfiniteRunUiPhase = "ready" | "loading" | "battle" | "victory" | "defeat";

export interface InfiniteRunUiView {
  progress: InfiniteRunSnapshot;
  requiredPower: number;
  phase: InfiniteRunUiPhase;
}

interface InfiniteRunUiDeps {
  config: GameConfig;
  initial: InfiniteRunUiView;
  onStart: () => Promise<void>;
  onContinue: () => Promise<void>;
  onRetry: () => Promise<void>;
}

export interface InfiniteRunUiHandle {
  render(view: InfiniteRunUiView): void;
  dispose(): void;
}

let activeCleanup: (() => void) | undefined;

export function mountInfiniteRunUi(deps: InfiniteRunUiDeps): InfiniteRunUiHandle {
  activeCleanup?.();
  const host = document.querySelector<HTMLElement>("#hud");
  if (host === null) {
    throw new Error("Missing #hud");
  }

  const root = element("div", "infinite-run-root");
  applyRootStyle(root, deps.config);
  host.append(root);
  let currentView = deps.initial;
  let disposed = false;

  const render = (view: InfiniteRunUiView): void => {
    if (disposed) return;
    currentView = view;
    root.replaceChildren(
      view.phase === "ready" || view.phase === "loading"
        ? renderEntry(deps, view, render)
        : renderSession(deps, view, render),
    );
  };

  const cleanup = (): void => {
    if (disposed) return;
    disposed = true;
    root.remove();
    if (activeCleanup === cleanup) activeCleanup = undefined;
  };
  activeCleanup = cleanup;
  render(currentView);

  return { render, dispose: cleanup };
}

function renderEntry(
  deps: InfiniteRunUiDeps,
  view: InfiniteRunUiView,
  render: (view: InfiniteRunUiView) => void,
): HTMLElement {
  const panel = element("main", "infinite-run-entry");
  stylePanel(panel, deps.config);
  panel.style.position = "absolute";
  panel.style.left = "50%";
  panel.style.top = "50%";
  panel.style.transform = "translate(-50%, -50%)";
  panel.style.width = px(deps.config.visual.battleUi.menuWidthPx);
  panel.style.maxWidth = `calc(100% - ${px(deps.config.visual.battleUi.hudMarginPx * 2)})`;

  const title = element("h1", "infinite-run-title", "无限爬塔");
  title.dataset.testid = "infinite-mode-title";
  styleTitle(title, deps.config);
  panel.append(
    title,
    progressRow("当前深度", `第 ${view.progress.currentDepth} 层`, "infinite-depth", deps.config),
    progressRow("最高已通关", `${view.progress.highestClearedDepth} 层`, "infinite-highest", deps.config),
    progressRow("本层需求战力", formatPower(view.requiredPower), "", deps.config),
  );

  const start = actionButton(
    deps.config,
    view.phase === "loading" ? "正在展开战场…" : "开始挑战",
    "infinite-start",
    deps.onStart,
    view,
    render,
  );
  start.disabled = view.phase === "loading";
  panel.append(start);
  return panel;
}

function renderSession(
  deps: InfiniteRunUiDeps,
  view: InfiniteRunUiView,
  render: (view: InfiniteRunUiView) => void,
): HTMLElement {
  const panel = element("aside", "infinite-run-session");
  panel.dataset.testid = "infinite-session";
  stylePanel(panel, deps.config);
  panel.style.position = "absolute";
  panel.style.right = px(deps.config.visual.battleUi.hudMarginPx);
  panel.style.top = "50%";
  panel.style.transform = "translateY(-50%)";
  panel.style.width = px(deps.config.visual.battleUi.intelCompactWidthPx);
  panel.style.maxWidth = `calc(100% - ${px(deps.config.visual.battleUi.hudMarginPx * 2)})`;

  const title = element("strong", "infinite-run-session-title", "无限爬塔");
  title.dataset.testid = "infinite-mode-title";
  panel.append(
    title,
    progressRow("当前", `第 ${view.progress.currentDepth} 层`, "infinite-depth", deps.config),
    progressRow("最高", `${view.progress.highestClearedDepth} 层`, "infinite-highest", deps.config),
    progressRow("需求", formatPower(view.requiredPower), "", deps.config),
  );

  if (view.phase === "battle") {
    panel.append(statusText("战斗进行中", deps.config));
  } else if (view.phase === "victory") {
    panel.append(
      statusText("本层已突破", deps.config),
      actionButton(
        deps.config,
        "继续下一层",
        "infinite-continue",
        deps.onContinue,
        view,
        render,
      ),
    );
  } else {
    panel.append(
      statusText("本层挑战失败", deps.config),
      actionButton(deps.config, "重试本层", "infinite-retry", deps.onRetry, view, render),
    );
  }

  return panel;
}

function actionButton(
  config: GameConfig,
  label: string,
  testId: string,
  action: () => Promise<void>,
  view: InfiniteRunUiView,
  render: (view: InfiniteRunUiView) => void,
): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.dataset.testid = testId;
  button.style.width = "100%";
  button.style.minHeight = px(config.visual.battleUi.buttonHeightPx);
  button.style.marginTop = px(config.visual.battleUi.panelGapPx);
  button.style.borderColor = config.visual.palette.ink.main;
  button.style.borderStyle = "solid";
  button.style.borderWidth = px(1);
  button.style.borderRadius = px(config.visual.battleUi.controlRadiusPx);
  button.style.backgroundColor = config.visual.palette.ink.warning;
  button.style.color = config.visual.palette.surface.paper;
  button.style.cursor = "pointer";
  button.style.fontWeight = "700";
  button.addEventListener("click", () => {
    if (button.disabled) return;
    button.disabled = true;
    render({ ...view, phase: "loading" });
    void action().catch((error: unknown) => {
      console.error("[infinite] 无法启动战斗:", error);
      render(view);
    });
  });
  return button;
}

function progressRow(
  label: string,
  value: string,
  testId: string,
  config: GameConfig,
): HTMLElement {
  const row = element("div", "infinite-run-row");
  if (testId !== "") row.dataset.testid = testId;
  row.style.display = "flex";
  row.style.justifyContent = "space-between";
  row.style.gap = px(config.visual.battleUi.panelGapPx);
  row.style.marginTop = px(config.visual.battleUi.panelGapPx);
  row.append(element("span", "", label), element("strong", "", value));
  return row;
}

function statusText(text: string, config: GameConfig): HTMLElement {
  const status = element("div", "infinite-run-status", text);
  status.style.marginTop = px(config.visual.battleUi.panelGapPx);
  status.style.color = config.visual.palette.ink.warning;
  status.style.fontWeight = "700";
  return status;
}

function stylePanel(panel: HTMLElement, config: GameConfig): void {
  const ui = config.visual.battleUi;
  const palette = config.visual.palette;
  panel.style.pointerEvents = "auto";
  panel.style.boxSizing = "border-box";
  panel.style.padding = px(ui.panelPaddingPx);
  panel.style.borderColor = palette.ink.main;
  panel.style.borderStyle = "solid";
  panel.style.borderWidth = px(1);
  panel.style.borderRadius = px(ui.controlRadiusPx);
  panel.style.backgroundColor = palette.surface.paper;
  panel.style.color = palette.ink.main;
}

function styleTitle(title: HTMLElement, config: GameConfig): void {
  title.style.margin = "0";
  title.style.fontSize = px(config.visual.battleUi.iconSizePx);
  title.style.textAlign = "center";
}

function applyRootStyle(root: HTMLElement, config: GameConfig): void {
  root.style.position = "absolute";
  root.style.inset = "0";
  root.style.pointerEvents = "none";
  root.style.zIndex = String(config.visual.battleUi.zIndex + 1);
  root.style.fontFamily = "system-ui, sans-serif";
}

function formatPower(value: number): string {
  return Math.round(value).toLocaleString("zh-CN");
}

function element(tag: string, className: string, text?: string): HTMLElement {
  const node = document.createElement(tag);
  if (className !== "") node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function px(value: number): string {
  return `${value}px`;
}
