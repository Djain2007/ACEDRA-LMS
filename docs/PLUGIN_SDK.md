# Acedra Plugin Developer SDK & Sandbox Specification

Acedra provides a manifest-driven, permission-gated, sandboxed plugin architecture so institutions and open-source contributors can extend learning workflows safely without modifying core source code or jeopardizing multi-tenant security.

---

## 1. Architecture Overview

1. **Package Validation Layer (`src/server/plugins/package-validator.ts`)**: Inspects uploaded `.zip` archives using a pure-JS ZIP decoder (`zlib`), enforcing archive bounds, path safety, symlink prohibition, strict `manifest.json` schema validation, SHA-256 checksum computation, and static code scanning.
2. **Approval & Registry Workflow (`plugin_packages`, `plugins`, `institution_plugins`, `plugin_install_history`)**: Every uploaded package starts in `pending_review`. An administrator must review permissions and approve installation before any code can run.
3. **Isolated VM Sandbox (`src/server/plugins/sandbox-runner.ts`)**: Executes approved extension hooks inside Node's `vm.createContext()` with `codeGeneration: { strings: false, wasm: false }`, execution timeouts (400ms default), frozen SDK interfaces (`acedra`), and zero access to `process`, `require`, `fs`, network sockets, or database credentials.

## 2. Package Structure

A valid Acedra plugin `.zip` archive must place `manifest.json` at the archive root:

```text
my-plugin-1.0.0.zip
├── manifest.json
├── index.js
└── README.md (optional)
```

## 3. `manifest.json` Reference

| Field | Required | Format / Rule | Description |
|---|---|---|---|
| `id` | Yes | `^[a-z0-9][a-z0-9-]*$` (2–50 chars) | Unique plugin identifier slug |
| `name` | Yes | String (2–100 chars) | Display name in Admin Plugins |
| `version` | Yes | Strict semver `MAJOR.MINOR.PATCH` | Package release version |
| `description` | Yes | String (4–500 chars) | Functional summary |
| `author` | Yes | String (2–120 chars) | Publisher or maintainer |
| `license` | No | SPDX string (`Apache-2.0` default) | Software license |
| `minAcedraVersion` | No | Semver (`1.0.0` default) | Minimum compatible Acedra version |
| `category` | No | String (`Extension` default) | Category grouping |
| `entry` | Yes | Relative `.js` path (`index.js`) | Entry module inside the ZIP |
| `permissions` | No | Subset of Permission Allowlist | Explicit runtime capabilities |
| `hooks` | No | Subset of Hook Allowlist | Exported lifecycle handlers |
| `dependencies` | No | Array of plugin IDs | Required active plugins |
| `settingsSchema` | No | Array of `{ key, label, type, default? }` | Dynamic admin configuration fields |

## 4. Permission Allowlist

Only the following declared permission keys are permitted in `manifest.json`:

- `logger` — Structured logging (`acedra.logger.info/warn/error`)
- `config.read` — Read frozen institution plugin config (`acedra.config`)
- `courses.read` — Inspect course metadata passed in hook payloads
- `courses.write` — Return proposed course metadata mutations from hooks
- `users.read` — Inspect anonymized learner references in payloads
- `enrollments.read` — Inspect enrollment status in hook payloads
- `certificates.read` — Inspect credential verification payloads
- `analytics.write` — Call `acedra.emitEvent(...)` for analytics pipelines
- `webhooks.outbound` — Emit structured webhook envelope events
- `activity.render` — Return custom learning activity descriptor payloads
- `ui.widget` — Return structured widget configuration metadata

## 5. Lifecycle Hooks & Sandbox Contract

Permitted hooks (`module.exports = { ... }`):

- `onInstall(acedra, payload)`
- `onEnable(acedra, payload)`
- `onDisable(acedra, payload)`
- `onEvent(acedra, payload)`
- `renderActivity(acedra, payload)`
- `onCertificateIssued(acedra, payload)`

### The `acedra` SDK Object

Inside every hook:

- `acedra.plugin`: `{ id, version, institutionId }`
- `acedra.config`: Frozen object populated only when `config.read` is declared
- `acedra.logger`: `{ info(msg), warn(msg), error(msg) }` (bounded to 50 messages per invocation)
- `acedra.emitEvent(eventName, data)`: Available only when `analytics.write` or `webhooks.outbound` is declared

## 6. Security Constraints & Static Scan Rules

Uploads are automatically rejected if any of the following are detected:

- Archive exceeds **5 MB** compressed, **20 MB** uncompressed, **100 files**, or **50x** compression ratio (ZIP-bomb guard).
- Path traversal (`..`), absolute paths (`/`, `C:\`), backslashes, or POSIX symlinks.
- Executable binaries (`.exe`, `.dll`, `.so`, `.dylib`, `.sh`, `.bat`, `.ps1`, `.cmd`, `.msi`, `.bin`).
- Dangerous runtime patterns in JavaScript sources: `child_process`, `require('fs')`, `require('net'|'http'|'https')`, `process.env`, `process.exit`, `eval()`, `new Function()`, `__dirname`, `__filename`.

## 7. Packaging, Uploading, Approval & Rollback

1. Zip your plugin directory from its root (`zip -r my-plugin-1.0.0.zip manifest.json index.js README.md`).
2. Upload via **Admin → Plugins** (`/admin/plugins`) or `POST /api/v1/plugins/upload`.
3. Inspect the manifest, permissions, and SHA-256 checksum under **Pending Review**, then click **Approve & Install**.
4. Test execution safely via **Run Sandbox Hook**.
5. Upload a higher semver `.zip` package to upgrade; `previousVersion` is retained so administrators can **Rollback** or **Uninstall** cleanly at any time.

## 8. Included Example Plugins

- [Custom Learning Activity](../plugins/examples/custom-learning-activity/README.md) — Reflection checkpoint activity plugin demonstrating `config.read`, `activity.render`, and `analytics.write`.
- [Certificate Webhook Integration](../plugins/examples/certificate-webhook-integration/README.md) — Credential event handler demonstrating `onCertificateIssued` and `webhooks.outbound`.
