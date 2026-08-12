const NEUTRAL_FRAME = Object.freeze({
  connected: false,
  id: "",
  mapping: "",
  index: -1,
  x: 0,
  y: 0,
  aimX: 0,
  aimY: 0,
  fire: false,
  missile: false,
  boost: false,
  dashHeld: false,
  dashPressed: false,
  pausePressed: false,
  confirmPressed: false,
});

function buttonPressed(buttons, index) {
  const button = buttons?.[index];
  return Boolean(button && (button.pressed || button.value > 0.5));
}

function axisValue(axes, index, deadZone = 0.15) {
  const value = Number.isFinite(axes?.[index]) ? axes[index] : 0;
  return Math.abs(value) >= deadZone ? value : 0;
}

function padHasActivity(pad) {
  return (
    Array.from(pad?.buttons || []).some(
      (button) => button && (button.pressed || button.value > 0.5),
    ) ||
    Array.from(pad?.axes || []).some((value, index) => {
      if (!Number.isFinite(value)) return false;
      if (index === 9 && pad?.mapping !== "standard") return false;
      return Math.abs(value) >= 0.15;
    })
  );
}

const HAT_DIRECTIONS = [
  [-1, 0, -1],
  [-0.714286, 1, -1],
  [-0.428571, 1, 0],
  [-0.142857, 1, 1],
  [0.142857, 0, 1],
  [0.428571, -1, 1],
  [0.714286, -1, 0],
  [1, -1, -1],
];

function hatDirection(pad) {
  if (pad?.mapping === "standard" || !Number.isFinite(pad?.axes?.[9])) return [0, 0];
  const value = pad.axes[9];
  let nearest = null;
  for (const direction of HAT_DIRECTIONS) {
    if (!nearest || Math.abs(value - direction[0]) < Math.abs(value - nearest[0])) {
      nearest = direction;
    }
  }
  return nearest && Math.abs(value - nearest[0]) <= 0.08
    ? [nearest[1], nearest[2]]
    : [0, 0];
}

export function readGamepadFrame(gamepads = [], preferredIndex = -1) {
  const connected = Array.from(gamepads)
    .map((pad, sourceIndex) => ({ pad, sourceIndex }))
    .filter(({ pad }) => pad && pad.connected !== false);
  if (!connected.length) return { ...NEUTRAL_FRAME };

  const active = connected.filter(({ pad }) => padHasActivity(pad));
  const candidates = active.length ? active : connected;
  const selected =
    candidates.find(
      ({ pad, sourceIndex }) =>
        (Number.isInteger(pad.index) ? pad.index : sourceIndex) === preferredIndex,
    ) || candidates[0];
  const { pad, sourceIndex: index } = selected;

  const buttons = pad.buttons || [];
  const [hatX, hatY] = hatDirection(pad);
  const buttonDpadX = Number(buttonPressed(buttons, 15)) - Number(buttonPressed(buttons, 14));
  const buttonDpadY = Number(buttonPressed(buttons, 13)) - Number(buttonPressed(buttons, 12));
  const dpadX = buttonDpadX || hatX;
  const dpadY = buttonDpadY || hatY;
  return {
    connected: true,
    id: String(pad.id || "Gamepad"),
    mapping: String(pad.mapping || ""),
    index: Number.isInteger(pad.index) ? pad.index : index,
    x: dpadX || axisValue(pad.axes, 0),
    y: dpadY || axisValue(pad.axes, 1),
    aimX: axisValue(pad.axes, 2, 0.2),
    aimY: axisValue(pad.axes, 3, 0.2),
    fire: buttonPressed(buttons, 0) || buttonPressed(buttons, 7),
    missile: buttonPressed(buttons, 2) || buttonPressed(buttons, 5),
    boost: buttonPressed(buttons, 1) || buttonPressed(buttons, 4),
    dashHeld: buttonPressed(buttons, 3),
    dashPressed: false,
    pausePressed: buttonPressed(buttons, 9) || buttonPressed(buttons, 8),
    confirmPressed: buttonPressed(buttons, 0) || buttonPressed(buttons, 9),
  };
}

export function combineGameInput(existing = {}, gamepad = {}) {
  return {
    x: Number(existing.x || 0) + Number(gamepad.x || 0),
    y: Number(existing.y || 0) + Number(gamepad.y || 0),
    fire: Boolean(existing.fire || gamepad.fire),
    missile: Boolean(existing.missile || gamepad.missile),
    boost: Boolean(existing.boost || gamepad.boost),
  };
}

export function createGamepadInput(getGamepads = () => []) {
  let previousPause = false;
  let previousConfirm = false;
  let previousDash = false;
  let preferredIndex = -1;

  return {
    poll() {
      let gamepads = [];
      try {
        gamepads = getGamepads?.() || [];
      } catch {
        gamepads = [];
      }
      const frame = readGamepadFrame(gamepads, preferredIndex);
      const pauseHeld = frame.pausePressed;
      const confirmHeld = frame.confirmPressed;
      const dashHeld = frame.dashHeld;
      frame.pausePressed = pauseHeld && !previousPause;
      frame.confirmPressed = confirmHeld && !previousConfirm;
      frame.dashPressed = dashHeld && !previousDash;
      previousPause = frame.connected && pauseHeld;
      previousConfirm = frame.connected && confirmHeld;
      previousDash = frame.connected && dashHeld;
      preferredIndex = frame.connected ? frame.index : -1;
      return frame;
    },
  };
}
