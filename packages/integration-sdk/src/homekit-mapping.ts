export interface MappableDevice {
  semanticType: string;
  capabilities: Array<{ kind: string; ko?: string }>;
}

export interface HomeKitCharacteristicBind {
  kind?: string;
  characteristic: string;
  fromKo: (value: string | number | undefined) => boolean | number;
  toKo: (value: boolean | number | string) => string | number;
  staticValue?: boolean | number;
}

export interface HomeKitMapping {
  service: string;
  characteristics: HomeKitCharacteristicBind[];
}

function resolved(device: MappableDevice, kind: string): boolean {
  return device.capabilities.some((item) => item.kind === kind && Boolean(item.ko));
}

export function mapHomeKitDevice(device: MappableDevice): HomeKitMapping | undefined {
  if (
    device.semanticType === "dimmer" &&
    resolved(device, "on") &&
    resolved(device, "brightness")
  ) {
    return {
      service: "Lightbulb",
      characteristics: [
        { kind: "on", characteristic: "On", fromKo: truthy, toKo: numeric },
        { kind: "brightness", characteristic: "Brightness", fromKo: numberish, toKo: numeric },
      ],
    };
  }
  if (device.semanticType === "light" && resolved(device, "on")) {
    return {
      service: "Lightbulb",
      characteristics: [{ kind: "on", characteristic: "On", fromKo: truthy, toKo: numeric }],
    };
  }
  if (device.semanticType === "switch" && resolved(device, "on")) {
    return {
      service: "Switch",
      characteristics: [{ kind: "on", characteristic: "On", fromKo: truthy, toKo: numeric }],
    };
  }
  if (
    (device.semanticType === "cover" || device.semanticType === "blind") &&
    resolved(device, "position")
  ) {
    const characteristics: HomeKitMapping["characteristics"] = [
      { kind: "position", characteristic: "CurrentPosition", fromKo: numberish, toKo: numeric },
      { kind: "position", characteristic: "TargetPosition", fromKo: numberish, toKo: numeric },
      {
        characteristic: "PositionState",
        fromKo: () => 2,
        toKo: numeric,
        staticValue: 2,
      },
    ];
    if (resolved(device, "tilt")) {
      characteristics.push(
        {
          kind: "tilt",
          characteristic: "CurrentHorizontalTiltAngle",
          fromKo: numberish,
          toKo: numeric,
        },
        {
          kind: "tilt",
          characteristic: "TargetHorizontalTiltAngle",
          fromKo: numberish,
          toKo: numeric,
        },
      );
    }
    return { service: "WindowCovering", characteristics };
  }
  if (
    device.semanticType === "thermostat" &&
    (resolved(device, "target_temperature") || resolved(device, "current_temperature"))
  ) {
    const characteristics: HomeKitMapping["characteristics"] = [];
    if (resolved(device, "current_temperature")) {
      characteristics.push({
        kind: "current_temperature",
        characteristic: "CurrentTemperature",
        fromKo: numberish,
        toKo: numeric,
      });
    }
    if (resolved(device, "target_temperature")) {
      characteristics.push({
        kind: "target_temperature",
        characteristic: "TargetTemperature",
        fromKo: numberish,
        toKo: numeric,
      });
    }
    return { service: "Thermostat", characteristics };
  }
  if (
    (device.semanticType === "window" || device.semanticType === "contact") &&
    resolved(device, "contact")
  ) {
    return {
      service: "ContactSensor",
      characteristics: [
        { kind: "contact", characteristic: "ContactSensorState", fromKo: truthy, toKo: numeric },
      ],
    };
  }
  if (device.semanticType === "sensor" && resolved(device, "current_temperature")) {
    return {
      service: "TemperatureSensor",
      characteristics: [
        {
          kind: "current_temperature",
          characteristic: "CurrentTemperature",
          fromKo: numberish,
          toKo: numeric,
        },
      ],
    };
  }
  if (device.semanticType === "binary" && resolved(device, "binary")) {
    return {
      service: "Switch",
      characteristics: [{ kind: "binary", characteristic: "On", fromKo: truthy, toKo: numeric }],
    };
  }
  return undefined;
}

function truthy(value: string | number | undefined): boolean {
  return value === 1 || value === "1" || value === "true";
}

function numberish(value: string | number | undefined): number {
  const numeric = Number(value ?? 0);
  return Number.isFinite(numeric) ? numeric : 0;
}

function numeric(value: boolean | number | string): number {
  return typeof value === "number" ? value : value ? 1 : 0;
}
