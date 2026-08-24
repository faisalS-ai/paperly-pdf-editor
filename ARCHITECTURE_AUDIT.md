# Paperly Architecture Audit and Roadmap

## 1. Current architecture

Paperly is currently a static, browser-only application with no build system. `index.html` owns the application structure, `style.css` and `editor.css` own presentation, and `app.js` contains rendering, editing, state, history, input handling, and export logic in one global module.

PDF.js 3.11.174 renders pages and extracts text. pdf-lib manipulates and exports PDFs. Both are loaded from public CDNs. Files remain in browser memory and are not uploaded. There is no backend, API, database, authentication, persistent storage, worker orchestration, automated testing, or dependency lockfile.

## 2. Existing feature inventory

- Local PDF open and drag/drop
- Canvas page rendering and thumbnails
- Page navigation and zoom
- Existing-text detection and replacement overlay
- Added text, highlight, freehand drawing, rectangles, and whiteout
- Color, size, and opacity controls
- Page rotation and deletion
- Snapshot-based undo/redo
- PDF export through pdf-lib
- Keyboard tool shortcuts

Page duplication is currently only a visible placeholder. Existing-text replacement is destructive visual substitution, not content-stream editing. Font reuse is best-effort. Whiteout is not secure redaction.

## 3. Missing professional capabilities

The requested OCR, secure redaction, encryption, conversion, cryptographic signatures, sanitization, comparison, optimization, collaboration, version storage, accounts, audit logs, form authoring, and cloud adapters require backend services and specialized PDF engines. They cannot be made production-safe with the two current browser libraries alone.

The current UI also lacks document tabs, search, command routing, a status model, menu/tool grouping, progress management, panel persistence, accessibility coverage, error boundaries, and responsive desktop panel controls.

## 4. Recommended architecture

- Frontend: TypeScript with React or Vue, a central document store, componentized shell, command registry, and Web Workers for rendering/indexing.
- PDF core: keep PDF.js for viewing; introduce a server-side engine such as PDFium, MuPDF, or Apryse/PDFTron for reliable content editing. Keep pdf-lib for safe lightweight operations.
- Backend: typed REST API split into document, page, annotation, form, OCR, conversion, security, signature, version, export, and storage services.
- Jobs: durable queue for OCR, conversions, optimization, comparison, and large merges.
- Storage: object storage for binaries; relational metadata for users, documents, versions, permissions, jobs, comments, and audit events.
- Safety: immutable originals, versioned working copies, output validation, atomic saves, and recovery manifests.

## 5. Dependency recommendations

- Frontend: TypeScript, Vite, React, Zustand/Redux Toolkit, TanStack Query, Vitest, Playwright, axe-core.
- PDF: PDF.js plus a licensed SDK or server-side PDFium/MuPDF for true content editing; qpdf for validation/linearization; Ghostscript where licensing permits.
- OCR: Tesseract for local/basic use or a provider adapter for managed OCR.
- Backend: Node/NestJS or Fastify, PostgreSQL, Redis/BullMQ, S3-compatible object storage.
- Security: audited encryption/signature libraries; never implement PDF cryptography manually.

## 6. Implementation phases

1. Professional shell, command registry, navigation/search, status bar, shortcuts, panel behavior, centralized state facade.
2. Command-based edit model, annotations, image insertion, reliable page operations, regression tests.
3. text/image object editing via a capable PDF engine, forms, signatures, watermarks, headers/footers.
4. OCR, permanent redaction, sanitization, optimization, encryption, comparison, background jobs.
5. conversion, insights provider interfaces, table extraction, versioning, storage adapters.
6. accounts, sharing, comments, permissions, audit trail, collaboration.

## 7. Files and components

Phase 1 keeps the stable core and introduces `professional-shell.css`, `workspace.js`, and the corresponding shell markup in `index.html`. The next migration should split `app.js` into `DocumentStore`, `CommandHistory`, `PDFRenderService`, `PDFEditService`, `PageService`, and `ExportService`, followed by framework components for toolbar, thumbnails, canvas, properties, search, commands, and status.
