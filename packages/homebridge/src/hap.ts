import type { API } from "homebridge";

export function hapService(hap: API["hap"], name: string) {
  switch (name) {
    case "Lightbulb":
      return hap.Service.Lightbulb;
    case "WindowCovering":
      return hap.Service.WindowCovering;
    case "Thermostat":
      return hap.Service.Thermostat;
    case "ContactSensor":
      return hap.Service.ContactSensor;
    case "TemperatureSensor":
      return hap.Service.TemperatureSensor;
    default:
      return hap.Service.Switch;
  }
}

export function hapCharacteristic(hap: API["hap"], name: string) {
  switch (name) {
    case "Brightness":
      return hap.Characteristic.Brightness;
    case "CurrentPosition":
      return hap.Characteristic.CurrentPosition;
    case "TargetPosition":
      return hap.Characteristic.TargetPosition;
    case "PositionState":
      return hap.Characteristic.PositionState;
    case "CurrentHorizontalTiltAngle":
      return hap.Characteristic.CurrentHorizontalTiltAngle;
    case "TargetHorizontalTiltAngle":
      return hap.Characteristic.TargetHorizontalTiltAngle;
    case "CurrentTemperature":
      return hap.Characteristic.CurrentTemperature;
    case "TargetTemperature":
      return hap.Characteristic.TargetTemperature;
    case "ContactSensorState":
      return hap.Characteristic.ContactSensorState;
    default:
      return hap.Characteristic.On;
  }
}
