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
Be sure not to put the models on top, but respect the project and module structure. This can be found in the `README.md` .
