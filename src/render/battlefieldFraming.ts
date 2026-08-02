export interface BattlefieldFramingInput {
  baseRadiusWorldUnits: number;
  paperWidthWorldUnits: number;
  paperHeightWorldUnits: number;
  cameraAlphaRadians: number;
  cameraBetaRadians: number;
  verticalFovRadians: number;
  renderWidthPx: number;
  renderHeightPx: number;
}

export interface BattlefieldFramingResult {
  radiusWorldUnits: number;
}

const EDGE_INSET_PX = 8;
const CONTENT_RADIUS_SCALE = 1.02;

export function calculateBattlefieldFraming(
  input: Readonly<BattlefieldFramingInput>,
): BattlefieldFramingResult {
  assertPositiveFinite(input.baseRadiusWorldUnits, "baseRadiusWorldUnits");
  assertPositiveFinite(input.paperWidthWorldUnits, "paperWidthWorldUnits");
  assertPositiveFinite(input.paperHeightWorldUnits, "paperHeightWorldUnits");
  assertFinite(input.cameraAlphaRadians, "cameraAlphaRadians");
  assertAngle(input.cameraBetaRadians, "cameraBetaRadians");
  assertAngle(input.verticalFovRadians, "verticalFovRadians");
  assertRenderableDimension(input.renderWidthPx, "renderWidthPx");
  assertRenderableDimension(input.renderHeightPx, "renderHeightPx");

  const verticalTangent = Math.tan(input.verticalFovRadians / 2);
  const safeHalfVerticalFov = Math.atan(
    verticalTangent * (input.renderHeightPx - EDGE_INSET_PX * 2) / input.renderHeightPx,
  );
  const safeHalfHorizontalFov = Math.atan(
    verticalTangent * (input.renderWidthPx - EDGE_INSET_PX * 2) / input.renderHeightPx,
  );
  const limitingHalfFov = Math.min(safeHalfVerticalFov, safeHalfHorizontalFov);
  const contentRadius = Math.hypot(
    input.paperWidthWorldUnits / 2,
    input.paperHeightWorldUnits / 2,
  ) * CONTENT_RADIUS_SCALE;
  const fittedRadius = contentRadius / Math.sin(limitingHalfFov);
  const radiusWorldUnits = Math.max(input.baseRadiusWorldUnits, fittedRadius);

  if (!Number.isFinite(radiusWorldUnits)) {
    throw new RangeError("radiusWorldUnits must be finite");
  }

  return { radiusWorldUnits };
}

function assertFinite(value: number, name: string): void {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be finite`);
}

function assertPositiveFinite(value: number, name: string): void {
  assertFinite(value, name);
  if (value <= 0) throw new RangeError(`${name} must be greater than zero`);
}

function assertAngle(value: number, name: string): void {
  assertFinite(value, name);
  if (value <= 0 || value >= Math.PI) throw new RangeError(`${name} must be between zero and pi`);
}

function assertRenderableDimension(value: number, name: string): void {
  assertPositiveFinite(value, name);
  if (value <= EDGE_INSET_PX * 2) throw new RangeError(`${name} must contain the framing inset`);
}
