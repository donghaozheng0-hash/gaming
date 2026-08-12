import type { AppShellController, AppShellSnapshot } from "../app/AppShellController";
import type { GameConfig } from "../config";

interface AppShellUiDeps {
  config: GameConfig;
  controller: AppShellController;
}

export interface AppShellUiHandle {
  dispose(): void;
}

let activeCleanup: (() => void) | undefined;

export function mountAppShellUi(deps: AppShellUiDeps): AppShellUiHandle {
  activeCleanup?.();
  const host = document.querySelector<HTMLElement>("#hud");
  if (host === null) {
    throw new Error("Missing #hud");
  }

  const root = element("div", "app-shell-root");
  root.dataset.testid = "app-shell-root";
  const palette = deps.config.visual.palette;
  root.style.setProperty("--app-paper", palette.surface.paper);
  root.style.setProperty("--app-ink", palette.ink.main);
  root.style.setProperty("--app-seal", palette.ink.warning);
  root.style.setProperty("--app-water", palette.elements.water.primary);
  root.style.setProperty("--app-earth", palette.elements.earth.primary);
  root.style.setProperty("--app-silver", palette.elements.metal.primary);
  host.append(root);

  let disposed = false;
  const render = (): void => {
    if (disposed) return;
    root.replaceChildren(renderSnapshot(deps.controller.snapshot(), deps.controller, render));
  };
  const cleanup = (): void => {
    if (disposed) return;
    disposed = true;
    root.remove();
    if (activeCleanup === cleanup) activeCleanup = undefined;
  };

  activeCleanup = cleanup;
  render();
  return { dispose: cleanup };
}

function renderSnapshot(
  snapshot: AppShellSnapshot,
  controller: AppShellController,
  render: () => void,
): HTMLElement {
  if (snapshot.phase === "splash") return renderSplash(controller, render);
  if (snapshot.phase === "localLogin") return renderLocalLogin(controller, render);
  if (snapshot.phase === "home") return renderHome(snapshot, controller);
  throw new Error(`cannot render app shell phase ${snapshot.phase}`);
}

function renderSplash(controller: AppShellController, render: () => void): HTMLElement {
  const screen = screenElement("app-shell-screen--splash", "app-splash");
  const copy = element("section", "app-shell-copy");
  copy.append(
    textElement("p", "app-shell-kicker", "无尽符塔 · 水墨试炼"),
    textElement("h1", "app-shell-title", "符塔"),
    textElement("p", "app-shell-lead", "一念落墨，登临万重。"),
  );

  const actions = element("div", "app-shell-actions");
  const enter = actionButton("入塔", "app-enter");
  enter.addEventListener("click", () => {
    controller.continueFromSplash();
    render();
  });
  actions.append(textElement("p", "app-shell-caption", "当前为本地浏览器体验"), enter);
  screen.append(copy, actions);
  return screen;
}

function renderLocalLogin(controller: AppShellController, render: () => void): HTMLElement {
  const screen = screenElement("app-shell-screen--login", "app-local-login");
  const card = element("main", "app-shell-card app-shell-login-card");
  card.append(
    textElement("p", "app-shell-kicker", "留名入塔"),
    textElement("h1", "app-shell-heading", "本地体验"),
    textElement("p", "app-shell-body", "取一个八字以内的称呼，进度仅留存在当前设备。"),
  );

  const form = document.createElement("form");
  form.className = "app-shell-form";
  const label = textElement("label", "app-shell-label", "道号");
  label.setAttribute("for", "local-player-name");
  const input = document.createElement("input");
  input.id = "local-player-name";
  input.name = "displayName";
  input.type = "text";
  input.autocomplete = "name";
  input.placeholder = "例如：云游者";
  input.required = true;
  input.dataset.testid = "local-name";
  input.className = "app-shell-input";
  const disclosure = textElement(
    "p",
    "app-shell-disclosure",
    "本地体验，微信账号尚未接入；当前记录不会同步到其他设备。",
  );
  disclosure.dataset.testid = "local-login-disclosure";
  const error = element("p", "app-shell-error");
  error.setAttribute("role", "alert");
  error.setAttribute("aria-live", "polite");
  const submit = actionButton("进入符塔", "local-login-submit");
  submit.type = "submit";

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      controller.enterLocalGuest(input.value);
      render();
    } catch (caught: unknown) {
      error.textContent = caught instanceof Error ? caught.message : "道号不可用";
      input.focus();
    }
  });
  form.append(label, input, disclosure, error, submit);
  card.append(form);
  screen.append(card);
  return screen;
}

function renderHome(snapshot: AppShellSnapshot, controller: AppShellController): HTMLElement {
  if (snapshot.session === null) {
    throw new Error("home requires a local player session");
  }

  const screen = screenElement("app-shell-screen--home", "app-home");
  const welcome = element("header", "app-shell-home-welcome");
  welcome.append(
    textElement("p", "app-shell-kicker", "塔门已开"),
    textElement("h1", "app-shell-title app-shell-home-title", "符塔"),
    textElement("p", "app-shell-body", "唯一主流程 · 无限爬塔"),
  );

  const card = element("main", "app-shell-card app-shell-home-card");
  const player = textElement("strong", "app-shell-player", snapshot.session.displayName);
  player.dataset.testid = "home-player-name";
  const progress = element("div", "app-shell-progress-grid");
  const current = progressItem("当前深度", `第 ${snapshot.progress.currentDepth} 层`);
  current.dataset.testid = "home-current-depth";
  const highest = progressItem("最高已通关", `${snapshot.progress.highestClearedDepth} 层`);
  highest.dataset.testid = "home-highest";
  progress.append(current, highest);

  const entry = actionButton("无限爬塔", "home-infinite-entry");
  entry.addEventListener("click", () => controller.launchInfinite());
  card.append(textElement("span", "app-shell-player-label", "本地修士"), player, progress, entry);
  screen.append(welcome, card);
  return screen;
}

function screenElement(className: string, testId: string): HTMLElement {
  const screen = element("div", `app-shell-screen ${className}`);
  screen.dataset.testid = testId;
  return screen;
}

function progressItem(label: string, value: string): HTMLElement {
  const item = element("div", "app-shell-progress-item");
  item.append(
    textElement("span", "app-shell-progress-label", label),
    textElement("strong", "app-shell-progress-value", value),
  );
  return item;
}

function actionButton(label: string, testId: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "app-shell-primary";
  button.textContent = label;
  button.dataset.testid = testId;
  return button;
}

function textElement(tag: string, className: string, text: string): HTMLElement {
  return element(tag, className, text);
}

function element(tag: string, className: string, text?: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
