import type { Engine } from "@babylonjs/core";
import { ArcRotateCamera, Color3, CreatePlane, Scene, StandardMaterial, Texture, TransformNode } from "../app/babylon";
import type { GameConfig } from "../config";
import type { CloudAssetKey, CloudLayerKey } from "../config/schema/visual";
import type { ResolvedMapVisualSpec } from "./mapVisualSpec";
import paperUrl from "../assets/background/cloud/paper-grain.png?url";
import farUrl from "../assets/background/cloud/far-mountains.png?url";
import midUrl from "../assets/background/cloud/mid-mountains.png?url";
import nearUrl from "../assets/background/cloud/near-ink.png?url";

const assetUrls: Record<CloudAssetKey, string> = {
  "paper-grain": paperUrl,
  "far-mountains": farUrl,
  "mid-mountains": midUrl,
  "near-ink": nearUrl,
};
const layerOrder: readonly CloudLayerKey[] = ["paper", "far", "mid", "near"];
const textureOptions = { noMipmap: true, invertY: true, samplingMode: Texture.BILINEAR_SAMPLINGMODE, useSRGBBuffer: false };

/** Remove only this owner's fully released entry; never evict another live lease. */
class CloudTexture extends Texture {
  override dispose(): void {
    const internal = this.getInternalTexture();
    const engine = this._getEngine();
    super.dispose();
    // NullEngine 9.14 releases refs but its _releaseTexture does not prune the cache.
    // Hardware engines have already released GPU storage and removed the entry here.
    if (internal && internal._references === 0 && engine) {
      const cache = engine.getLoadedTexturesCache();
      const index = cache.indexOf(internal);
      if (index !== -1) cache.splice(index, 1);
    }
  }
}

export interface CloudBackgroundLease { dispose(): void }

/** Successful texture callbacks precede scene shader readiness on a cold start. */
export function waitForCloudBackgroundReady(scene: Scene, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    let finished = false;
    const finish = (error?: Error): void => {
      if (finished) return;
      finished = true;
      signal.removeEventListener("abort", cancelled);
      scene.onDisposeObservable.removeCallback(cancelled);
      scene.onReadyObservable.removeCallback(ready);
      scene.onReadyTimeoutObservable.removeCallback(timedOut);
      if (error) reject(error);
      else resolve();
    };
    const cancelled = (): void => {
      const error = new Error("Cloud background scene preparation cancelled");
      error.name = "AbortError";
      finish(error);
    };
    const timedOut = (): void => finish(new Error("Cloud background scene preparation timed out"));
    const ready = (): void => {
      if (finished) return;
      try {
        if (signal.aborted || scene.isDisposed) { cancelled(); return; }
        if (scene.textures.some((texture) => texture.loadingError)) {
          throw new Error("Cloud background scene contains a failed texture");
        }
        scene.render();
        finish();
      } catch (error: unknown) {
        finish(error instanceof Error ? error : new Error(String(error)));
      }
    };
    if (signal.aborted || scene.isDisposed) { cancelled(); return; }
    signal.addEventListener("abort", cancelled, { once: true });
    scene.onDisposeObservable.addOnce(cancelled);
    scene.onReadyTimeoutObservable.addOnce(timedOut);
    try {
      scene.executeWhenReady(ready);
    } catch (error: unknown) {
      finish(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

/** Engine owns preparation refs; scene textures acquire matching refs before release. */
export function preloadCloudBackgroundAssets(
  engine: Engine,
  config: GameConfig,
  options: { signal: AbortSignal },
): Promise<CloudBackgroundLease> {
  const urls = [...new Set(Object.values(config.visual.scene.mapBackground.profiles)
    .flatMap((profile) => layerOrder.map((key) => assetUrls[profile.layers[key].assetKey])))];
  const textures: Texture[] = [];
  let released = false;
  const dispose = (): void => {
    if (released) return;
    released = true;
    textures.forEach((texture) => texture.dispose());
  };
  return new Promise((resolve, reject) => {
    let terminal = false;
    let remaining = urls.length;
    const finishError = (error: Error): void => {
      if (terminal) return;
      terminal = true;
      options.signal.removeEventListener("abort", abort);
      dispose();
      reject(error);
    };
    const abort = (): void => {
      const error = new Error("Cloud background preparation cancelled");
      error.name = "AbortError";
      finishError(error);
    };
    if (options.signal.aborted) { abort(); return; }
    if (urls.length === 0) { finishError(new Error("Cloud background assets missing")); return; }
    options.signal.addEventListener("abort", abort, { once: true });
    for (const url of urls) {
      if (terminal) break;
      let loaded = false;
      try {
        const texture = new CloudTexture(url, engine, {
          ...textureOptions,
          onLoad: () => {
            if (terminal || loaded) return;
            loaded = true;
            remaining -= 1;
            if (remaining === 0) {
              terminal = true;
              options.signal.removeEventListener("abort", abort);
              resolve({ dispose });
            }
          },
          // First failure is terminal even if the engine subsequently loads a fallback.
          onError: (message) => finishError(new Error(`Cloud background load failed: ${message ?? url}`)),
        });
        textures.push(texture);
        if (released) texture.dispose();
      } catch (error: unknown) {
        finishError(error instanceof Error ? error : new Error(String(error)));
      }
    }
  });
}

export function createCloudBackground(scene: Scene, config: GameConfig, visualSpec: ResolvedMapVisualSpec): void {
  const camera = scene.activeCamera;
  if (!(camera instanceof ArcRotateCamera)) throw new Error("Cloud background requires the battlefield camera");
  const paper = scene.getMeshByName("paper");
  if (paper?.material instanceof StandardMaterial) {
    paper.material.diffuseTexture = new CloudTexture(assetUrls[visualSpec.profile.layers.paper.assetKey], scene, textureOptions);
  }
  const meshes = layerOrder.map((key, index) => {
    const layer = visualSpec.profile.layers[key];
    const texture = new CloudTexture(assetUrls[layer.assetKey], scene, textureOptions);
    texture.hasAlpha = key !== "paper";
    texture.wrapU = key === "paper" ? Texture.WRAP_ADDRESSMODE : Texture.CLAMP_ADDRESSMODE;
    texture.wrapV = texture.wrapU;
    const material = new StandardMaterial(`cloud-background-${key}-material`, scene);
    material.disableLighting = true;
    material.emissiveColor = Color3.FromHexString(layer.tint);
    material.diffuseTexture = texture;
    material.useAlphaFromDiffuseTexture = key !== "paper";
    material.alpha = layer.opacity;
    material.backFaceCulling = false;
    const mesh = CreatePlane(`cloud-background-${key}`, { size: 1 }, scene);
    mesh.material = material;
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    mesh.alphaIndex = index;
    mesh.metadata = { gameplayEffect: false, mapFamilyId: visualSpec.mapFamilyId, backgroundLayer: key };
    if (index === 0) mesh.parent = camera;
    else {
      // Preserve the historical mountain roots with real textured child geometry.
      const root = new TransformNode(`ink-mountain-layer-${index - 1}`, scene);
      root.parent = camera;
      mesh.parent = root;
    }
    return { mesh, texture, key, index };
  });
  const update = (): void => {
    const engine = scene.getEngine();
    const width = engine.getRenderWidth();
    const height = engine.getRenderHeight();
    if (width <= 0 || height <= 0) return;
    const extent = (config.maps.canvas.widthUnits + config.maps.canvas.heightUnits) * config.visual.scene.worldUnitsPerCanvasUnit;
    for (const { mesh, texture, key, index } of meshes) {
      const layer = visualSpec.profile.layers[key];
      const distance = camera.radius + extent + layerOrder.length - index;
      const viewHeight = 2 * distance * Math.tan(camera.fov / 2);
      const viewWidth = viewHeight * width / height;
      const boxWidth = viewWidth * layer.sizeRatio.width;
      const boxHeight = viewHeight * layer.sizeRatio.height;
      const containedSide = Math.min(boxWidth, boxHeight);
      // Keep the portrait composition; wide screens crop the square art rather
      // than exposing its vertical bitmap boundaries inside the viewport.
      const coverWidth = viewWidth * (1 + 2 * Math.abs(layer.centerRatio.x - 0.5));
      const side = Math.max(containedSide, coverWidth);
      const edgeAnchorOffset = key === "paper" ? 0
        : Math.sign(layer.centerRatio.y - 0.5) * (side - containedSide) / 2;
      mesh.scaling.set(key === "paper" ? boxWidth : side, key === "paper" ? boxHeight : side, 1);
      mesh.position.set((layer.centerRatio.x - 0.5) * viewWidth,
        (0.5 - layer.centerRatio.y) * viewHeight + edgeAnchorOffset, distance);
      if (key === "paper") {
        texture.uScale = Math.max(1, width / height);
        texture.vScale = Math.max(1, height / width);
      }
    }
  };
  update();
  scene.onBeforeRenderObservable.add(update);
}
