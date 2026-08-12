export function mapJoystickPointer(
  rect,
  pointer,
  knobRect,
  { deadZone = 0.08, activeRadiusRatio = 0.42, edgeInset = 2 } = {},
) {
  const diameter = Math.max(1, Math.min(rect.width, rect.height));
  const radius = diameter * activeRadiusRatio;
  const dx = pointer.clientX - rect.left - rect.width / 2;
  const dy = pointer.clientY - rect.top - rect.height / 2;
  const distance = Math.hypot(dx, dy);
  const normalized = Math.min(1, distance / radius);

  if (normalized <= deadZone || distance === 0) {
    return { x: 0, y: 0, translateX: 0, translateY: 0 };
  }

  const magnitude = (normalized - deadZone) / (1 - deadZone);
  const directionX = dx / distance;
  const directionY = dy / distance;
  const x = directionX * magnitude;
  const y = directionY * magnitude;
  const knobDiameter = Math.max(knobRect?.width || 0, knobRect?.height || 0);
  const travel = Math.max(0, (diameter - knobDiameter) / 2 - edgeInset);

  return {
    x,
    y,
    translateX: directionX * magnitude * travel,
    translateY: directionY * magnitude * travel,
  };
}
