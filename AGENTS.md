# evercamps

## Building and running

The app runs from `dist`: after changing `core/` or `includes/`, run `npm run compile` and restart `npm run dev`. Tailwind only generates classes it finds in compiled `dist/**/[A-Z]*.js` files, so a class used for the first time has no CSS until you compile.

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues for `evercamps/evercamps`, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Admin UI

Admin screens and shared components use the shared form components; plain radios, checkboxes and `number` inputs render invisible. See `docs/agents/ui.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Technical conventions

This repo is being moved from Javascript to Typescript. When you touch a .jsx-file or a .js-file, it should be converted to typescript. 
Before adding or moving a file in a module, or defining a model or query, read "Module Structure" in `README.md`. Domain models go in the module's `domain/`, database models and queries in its `database/`.
