# Home Assistant — Coming Soon

Es gibt **keine** produktive Home-Assistant-Integration in diesem Repository.

Geplanter Pfad:

1. Custom Integration, die denselben Product-Host-Vertrag spricht (`/api/v1`, Sessions oder später Service-Tokens).
2. Dieselbe Device-API und Web-UI; kein zweites Gira-Core.
3. Geräte nur mappen, wenn Capabilities existieren (wie Homebridge).
4. TLS-Pinning statt `verify_ssl: false`.
5. Keine Gira Plugin-DLLs, keine Secrets in HA-Traces.

Bis dahin: Homebridge (eingebetteter Product Host) oder `gira-hs-server`.
