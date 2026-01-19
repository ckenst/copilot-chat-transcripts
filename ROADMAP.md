# Roadmap

## 1. Configurable export directory
- [ ] Add a `--output-dir` CLI flag and matching environment variable fallback (e.g., `COPILOT_EXPORT_DIR`).
- [ ] Update `export-copilot-chats.js` to resolve the configured path, create it if missing, and validate write permissions.
- [ ] Document the new option in README.md with examples for custom locations.
- [ ] Export should also generate an html index of all chats

## 2. Publish as npm package / CLI
- [ ] Convert the script into an npm package with a `bin` entry so it can be installed globally (`npx copilot-chat-export`).
- [ ] Add a lightweight command wrapper that parses arguments, surfaces errors with friendly messages, and exits with proper codes.
- [ ] Provide installation and usage guidance in README.md, including versioning and release steps.

## 3. Automated tests and PR enforcement
- [ ] Add unit tests for the core logic in `export-copilot-chats.js` (directory handling, file parsing, and export formatting) using a minimal test runner like Vitest or Jest.
- [ ] Configure CI (GitHub Actions) to run `npm test` on every pull request, caching dependencies for speed.
- [ ] Include coverage thresholds or lint/test checks in package scripts to keep contributions consistent.

