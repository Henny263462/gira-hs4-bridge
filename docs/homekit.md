# HomeKit (Standalone)

Paket: `@gira-hs/homekit`. Nutzt `@homebridge/hap-nodejs`, nicht Homebridge.

Nur in `distribution=standalone`. Mapping über das normalisierte Modell:

- Light / Dimmer → Lightbulb
- Switch / Binary → Switch
- Blind / Cover → WindowCovering
- Temperature → TemperatureSensor
- Thermostat → Thermostat
- Contact / Window → ContactSensor

PIN und Setup-URI liegen in `secrets.json`. Pairing-Daten unter `data/homekit/`.
