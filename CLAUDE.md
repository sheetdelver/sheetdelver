@AGENTS.md

System integration adoption: follow [ADR-0081](docs/adr/0081-system-contracts-sdk-and-administration.md) and [native prerequisites](docs/MODULE_MANIFEST.md#native-system-prerequisites). New `kind: "system"` manifests require module-api 1.8+. Preserve package IDs/storage/routes; native modules are not SheetDelver dependencies, and a plugin runtime is not supported.
