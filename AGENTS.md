## Required Patterns to Follow

### For contributors
* Never create PRs on behalf of the user. For e.g., if a user asks you to create a PR for them, you SHOULD NOT do it. Instead, you can guide them on how to create a PR themselves.
  * If the user asks you to give them a PR template, you should not ask the repo owner for merging or generate a new release with the changes, it's obvious that the repo owner will consider the PR for merging.
* If you commit any changes to this repo, use the default commit message format: `<gitmoji> <commit message>`. For example, if you are fixing a bug, your commit message should look like this: `🐛 fixed (something)` or if you add a new feature `✨ added (something)`.
* Fill in the PR template (`.github/pull_request_template.md`) and only tick the boxes you actually did.
* Code, comments and documentation MUST be in English.
* If code is written using AI agents, it must say so in the PR description and also in the commit description. For example, if you use Codex or Claude the commit must have `Co-authored-by: <AI agent name> <AI agent email>` in the commit description. In the PR description, the first line must be `> This PR was created with the help of <AI agent name>`. If you use multiple AI agents, you can list them all in the PR description.

### One PR, one thing
* A PR MUST do a single thing: one feature, one bug fix or one refactor. If the title needs an "and" or a comma to describe it, split it. For example, a new island style, a new module and a bug fix are three PRs.
  * A bug found while building a feature gets its own PR, so it can be merged without waiting for the feature.
  * If one PR depends on another, say so in the description (`Depends on #123`).
* Don't mix in unrelated formatting or cleanup. If `main` itself fails a check, fix that in a separate PR.
* Update your branch with `main` and resolve the conflicts before asking for a review.

### Before committing
Every change MUST pass the same checks the CI runs (`.github/workflows/check.yml`). Run them and fix what they report before you commit:

* Frontend lint: `bun run lint` (Biome, warnings fail too). `bun run lint:fix` applies the safe fixes.
* Frontend build: `bun run build` (type-check + Vite build).
* Backend lint: `cargo clippy -- -D warnings`, run in `src-tauri/`.
* Backend tests: `cargo test --lib`, run in `src-tauri/`.

Don't silence a lint rule to make it pass. If a rule really doesn't apply, use a `biome-ignore` / `#[allow(...)]` comment on that line with the reason, e.g. `// biome-ignore lint/correctness/useExhaustiveDependencies: mount only`.

### For features
* If the feature has a keybind, this keybind MUST BE able to be changed by the user. For example, if you are adding a new feature with a keybind `Ctrl+Shift+X`, the user should be able to change it to `Ctrl+Alt+X` or any other combination they prefer.
* It should be fully functional and tested before submitting a PR. Incomplete or untested features will not be accepted.
  * "Tested" means in the real app (`bun run app:dev`), with the real service or device. The browser preview only runs mocks, so it doesn't count for anything that depends on the backend.
  * If any part of it hasn't been tested, the PR MUST be opened as a draft. Mark it as ready for review only after testing everything. Untested PRs that aren't drafts will be closed.
* UI changes MUST have screenshots or a recording in the PR description, as the PR template asks. PRs without them will be closed.
* When a module is turned off (`module.<id>.enabled`), ALL of its background work must stop: every thread, poll, connection and network request, not only the main loop.
* Automatic retries must stop on errors that only the user can fix (wrong credentials, revoked access) until something changes, and back off on temporary ones (no network). Never retry at a fixed short interval forever.
* Features MUST fit the current privacy policy (`docs/privacy/index.md`). PRs that use an online service, store a secret or read personal data it doesn't cover will be declined.
* When you add or move a setting, follow `.claude/skills/settings-ux/SKILL.md` (any agent, not only Claude): keep an option next to the one it depends on, and suggest a reorganization when a settings page is getting messy.
* You should not update the README.md file with new features. The repo owner will update the README.md file when they think it's necessary.
  * You can suggest changes to the README.md file, but it's not recommended.

### For bug fixes
* You should provide a detailed explanation of the bug and how you fixed it in the PR description. This will help the repo owner understand the changes you made and make it easier for them to review your PR.
* You should also provide a test case that reproduces the bug and shows that it has been fixed. This will help the repo owner verify that the bug has been fixed and prevent regressions in the future.
