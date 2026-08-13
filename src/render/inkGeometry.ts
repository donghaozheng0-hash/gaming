import {
  Color3,
  CreateSphere,
  CreateTube,
  Mesh,
  Scene,
  StandardMaterial,
  TransformNode,
  Vector3,
} from "../app/babylon";

interface MaterialSpec {
  color: string;
  alpha?: number;
}

const sceneMaterials = new WeakMap<Scene, Map<string, StandardMaterial>>();

export function inkMaterial(scene: Scene, name: string, spec: MaterialSpec): StandardMaterial {
  let cache = sceneMaterials.get(scene);
  if (cache === undefined) {
    cache = new Map<string, StandardMaterial>();
    sceneMaterials.set(scene, cache);
    scene.onDisposeObservable.addOnce(() => sceneMaterials.delete(scene));
  }
  const key = `${name}:${spec.color}:${spec.alpha ?? 1}`;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;

  const color = Color3.FromHexString(spec.color);
  const material = new StandardMaterial(name, scene);
  material.diffuseColor = color;
  material.emissiveColor = color;
  material.alpha = spec.alpha ?? 1;
  material.disableLighting = true;
  material.backFaceCulling = false;
  cache.set(key, material);
  return material;
}

export function createBrushStroke(
  scene: Scene,
  name: string,
  points: readonly Vector3[],
  radius: number,
  material: StandardMaterial,
  parent?: TransformNode,
): Mesh {
  if (points.length < 2) throw new Error(`${name} requires at least two points`);
  const brushPath = densifyBrushPath(points);
  const stroke = CreateTube(
    name,
    {
      path: brushPath,
      radiusFunction: (index) => {
        const progress = index / Math.max(1, brushPath.length - 1);
        const envelope = 0.38 + Math.pow(Math.sin(Math.PI * progress), 0.72) * 0.7;
        const bristle = index % 3 === 1 ? 0.86 : 1;
        return radius * envelope * bristle;
      },
      tessellation: 7,
      cap: Mesh.CAP_ALL,
    },
    scene,
  );
  stroke.material = material;
  if (parent !== undefined) stroke.parent = parent;
  return stroke;
}

function densifyBrushPath(points: readonly Vector3[]): Vector3[] {
  const dense: Vector3[] = [points[0].clone()];
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1];
    const to = points[index];
    dense.push(Vector3.Lerp(from, to, 0.36), Vector3.Lerp(from, to, 0.74), to.clone());
  }
  return dense;
}

export function createInkBody(
  scene: Scene,
  name: string,
  size: Vector3,
  material: StandardMaterial,
  parent: TransformNode,
): Mesh {
  const body = CreateSphere(name, { diameter: 1, segments: 10 }, scene);
  body.scaling.copyFrom(size);
  body.material = material;
  body.parent = parent;
  return body;
}

export function setNodeEnabled(root: TransformNode, enabled: boolean): void {
  root.setEnabled(enabled);
  for (const descendant of root.getDescendants()) descendant.setEnabled(enabled);
}
