# Research environment

Android-Emulation ist **nicht** erforderlich, solange QC-WebSocket und QuadClient-Projektdateien die Discovery tragen. OBSERVED: für Standard-QC-Geräte des untersuchten Projekts reicht dieser Pfad.

Weiterhin nützlich:

- eigener Labor-Benutzer, Least Privilege
- Captures und reale Projektdateien niemals committen
- QuadConfig-Differenztests nur lokal
- synthetische Fixtures unter `fixtures/projects/synthetic/`

hsvisu (`/hsvisu/api/hsinfo` u. a.) nur untersuchen, wenn QC plus REST eine konkrete Lücke lassen. OBSERVED: hsinfo ist auf HS 4.13 erreichbar und gehört zur klassischen Visualisierung.
