# Déjàlà

Free, offline web app to photograph a rental car at pickup and return, and send a PDF report to the agency.
No server, no account, no tracking. Photos are stored on the phone (IndexedDB).

- Run locally: `python3 -m http.server 8000`, then open http://localhost:8000
- Publish: upload this folder to any static HTTPS host (GitHub Pages works). The camera and offline mode need HTTPS.
- After changing any file, bump `VERSION` in `sw.js`, or installed phones keep the old version.
- Texts and the list of guided shots are in `i18n.js`.

`vendor/jspdf.umd.min.js` is jsPDF (MIT licence).

Car outlines by body type, and the model lists that select them, are in `cars.js`.
