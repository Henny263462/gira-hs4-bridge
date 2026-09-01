# Home Assistant — Coming Soon

Es gibt **keine** produktive Home-Assistant-Integration in diesem Repository.

Geplanter Pfad, sobald die Runtime stabil gegen mehrere reale Projekte gelaufen ist:

1. Custom Integration oder HACS-Plugin, das `@gira-hs/runtime` bzw. das Integration SDK nutzt.
2. Geräte nur mappen, wenn Capabilities existieren (wie Homebridge).
3. Unbekannte Templates als generische Entitäten oder ignorieren — nicht falsch klassifizieren.
4. TLS-Pinning statt `verify_ssl: false`.
5. Keine Gira Plugin-DLLs, keine Secrets in HA-Traces.

Bis dahin: Homebridge (HomeKit) oder der Standalone-Server.
