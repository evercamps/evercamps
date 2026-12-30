# EverCamps

<p>
  <a href="https://opensource.org/licenses/GPL-3.0">
    <img src="https://img.shields.io/badge/License-GPLv3-blue.svg" alt="License">
  </a>
</p>

## Introduction

EverCamps is an open-source project that aims to provide an easy-to-use and customizable platform for sports camp registrations. Built upon the robust e-commerce solution of [EverShop](https://evershop.io), EverCamps will empower sports organizations, schools, and camps to manage sign-ups, payments, and participant data, all while leveraging the flexibility of an open-source community-driven development approach.

## Why EverCamps?

The primary goal of EverCamps is to fill a gap in the sports registration space by creating a solution that is:

* **Flexible**: Easily customizable to meet the needs of different types of sports camps.
* **User-friendly**: Providing a seamless experience for camp organizers and participants alike.
* **Open-Source**: Freely available to use, modify, and distribute, EverCamps fosters collaboration and innovation within the open-source community.


## Goals for EverCamps

1. **Simplify Registration**
   Provide an intuitive interface for parents and participants to easily sign up for camps, select sessions, and complete payments.

2. **Payment Integration**
   Implement secure payment gateways that support multiple payment methods, including credit cards and PayPal.

3. **Admin Panel**
   A powerful, user-friendly admin dashboard that allows camp organizers to track registrations, manage schedules, and generate reports.

4. **Participant & Registration Management**
   Enable camp organizers to easily view, modify, and contact registered participants.

5. **Customizability**
   Allow customization of camp-specific settings (dates, locations, prices, etc.) with minimal technical know-how. Be able to add plugin to be able to adapt to regional specifications and needs. 

## Target Audience

* **Sports Camp Organizers**: Schools, independent coaches, and sports facilities who need a reliable way to manage camp sign-ups and payments.
* **Digital Agencies**: Agencies looking for an easy solution to registration to offer for their customers.
* **Sport Federations or umbrella organisations**: Be able to export data to those organisations.
* **Open-Source Contributors**: Developers who are interested in contributing to the project, whether through code, bug fixes, or documentation.

## Core Features - TBC

* **Registration Forms**: Customize fields based on camp-specific needs (e.g., skill level, preferences).
* **Automated Confirmation Emails**: After registration, participants automatically receive confirmation with relevant details.
* **Multi-Language Support**: Future enhancements will allow the platform to support multiple languages to cater to diverse audiences.

## Contributing to EverCamps**

Being an open-source project, **EverCamps** thrives on collaboration and community contributions. Whether you're a developer, designer, or user, you can contribute by:

* **Submitting bug reports** and feature requests
* **Contributing code** to enhance the platform
* **Improving documentation** to make it easier for others to get started
* **Testing** the platform and providing valuable feedback

Please refer to our [Contribution Guidelines](./CONTRIBUTING.md) and [Code of Conduct](./CODE_OF_CONDUCT.md).

## Roadmap

TBA

## Project Structure

EverCamps is a fork of [EverShop](https://evershop.io) (Node.js/Express/React/PostgreSQL/GraphQL). The repository is organized as a single app, split into a framework layer and an application/content layer:

```
evercamps/
├── core/                # Application modules: business logic, admin & storefront pages, GraphQL, migrations
│   ├── modules/            # One folder per domain (auth, camp, catalog, checkout, cms, customer,
│   │                        #   mollie, oms, paypal, promotion, setting, stripe, tax, ...)
│   ├── components/         # Shared React components used across core admin/front-store pages
├── includes/              # Framework internals — the engine core/ and plugins run on
│   ├── bin/                  # CLI entry points: dev, build, start, install, user mgmt, extension loading
│   ├── lib/                   # Routing, middleware, hooks/registry, widgets, cron, events, webpack, DB connection
│   ├── components/          # Shared low-level React building blocks (Area, form, grid, list, modal, ...)
│   └── types/                 # Shared TypeScript types
├── content/                # Site-specific, non-framework content (the "wp-content" equivalent)
│   ├── plugins/               # Installable plugins — see content/plugins/README.md
│   ├── themes/                 # Storefront themes, one folder each (cloned in, gitignored) — see "Themes" below
│   ├── translations/            # Locale files
│   └── media/                   # Uploaded media (generated, gitignored)
├── config/                 # default.json / local.json — shop settings + registered plugins (generated, gitignored)
├── dist/                    # Compiled output of core/ + includes/ (generated by `npm run compile`, gitignored)
├── public/                   # Built static assets served by the app (generated, gitignored)
└── .env                       # Database connection info (generated by `npm run setup`, gitignored)
```

A few things worth knowing before you dig in:

- **`core/` and `includes/` are compiled together into one `dist/` folder.** `npm run compile` runs swc over both and merges the output, so anything at runtime (including plugins) reaches framework code via `dist/...`, not the TypeScript sources directly.
- **Plugins never live inside `core/` or `includes/`.** They live in `content/plugins/<name>` and are registered in `config/default.json` under `system.extensions`. See [`content/plugins/README.md`](./content/plugins/README.md) for the full plugin architecture and a guide to writing one.
- **`config/`, `dist/`, `public/`, `.env` and `content/media/` are all generated**, not committed. `npm run setup` creates `.env`; `config/default.json` is created from `includes/bin/install/templates/config.json` (or hand-edited) and holds the `system.extensions` list plugins are registered in.

## Module Structure

Every folder in `core/modules/` is one module, and plugins use the same structure inside their `src/`. A module only has the folders it needs:

```
core/modules/<module>/
├── bootstrap.ts               # Runs once at boot: registers hooks, value processors, cart fields, jobs
├── api/<routeId>/             # Endpoints: validate the request, call a service, send the response
├── pages/                     # React pages and their middleware, in admin/, frontStore/ and global/
├── graphql/types/<Type>/      # GraphQL schema and resolvers
├── services/                  # Use cases: transactions, hooks and events
├── domain/                    # Domain models and the rules about them
│   └── participant.ts            # Participant, NewParticipant, ParticipantChanges
├── database/                  # Everything that knows tables and columns
│   └── participant/
│       ├── participantRow.ts         # ParticipantRow: the database model
│       ├── participantMapper.ts      # Converts between the database and domain model
│       └── participantRepository.ts  # Queries; takes and returns domain models
├── subscribers/<event>/       # React to events
├── jobs/                      # Scheduled jobs
├── migration/                 # Version-x.y.z.ts: schema changes
└── tests/                     # unit/ and db/
```

The framework finds `bootstrap.ts`, `api/`, `pages/`, `graphql/types/`, `subscribers/` and `migration/` by name, so those can't be renamed.

### Domain models and database models

A **domain model** describes something from the [glossary](./GLOSSARY.md) the way the code works with it. A **database model** describes one table row exactly as it is stored. They are separate types, and only a mapper converts between them. See [ADR-0018](./docs/adr/0018-domain-models-are-separate-from-database-models.md) for why.

| | Domain model | Database model |
| --- | --- | --- |
| Folder | `domain/` | `database/<model>/` |
| Name | The glossary term: `Participant` | The table name plus `Row`: `ParticipantRow` |
| Fields | camelCase: `firstName` | The column names: `first_name` |
| Used by | Every layer | Only `database/` |

```ts
// domain/participant.ts
export interface Participant {
  id: number;
  firstName: string;
  lastName: string;
}

export type NewParticipant = Omit<Participant, 'id'>;

export function fullName(participant: Participant): string {
  return `${participant.firstName} ${participant.lastName}`;
}

// database/participant/participantRow.ts
export interface ParticipantRow {
  participant_id: number;
  first_name: string;
  last_name: string;
}

// database/participant/participantMapper.ts
export function toParticipant(row: ParticipantRow): Participant {
  return {
    id: row.participant_id,
    firstName: row.first_name,
    lastName: row.last_name
  };
}
```

- **Domain models are plain types with pure functions next to them**, not classes. `domain/` has no SQL and imports nothing from the framework, so React components can use it too.
- **Input for creating or updating gets its own type** (`NewParticipant`, `ParticipantChanges`) next to the domain model, when it differs from the model.
- **A model has its own file.** Don't declare it at the top of a service, resolver or page. Component props and other types that only one file uses can stay in that file. `includes/types/` is for framework types only.

### Which layer may use which

`api`, `pages`, `graphql`, `subscribers` and `jobs` → `services` → `database` → `domain`. A layer may use any layer to its right, with one exception: only `services` uses `database`, plus resolvers that just read.

- **Queries live in repositories.** Migrations are the exception. The `*Collection` classes behind the admin grids stay in `services/` for now.
- **A repository function takes the connection as a parameter**, so the service decides what is in one transaction.
- **Resolvers return domain models.** They only add a field when the GraphQL schema differs from the model.
- **Other modules may use a module's `domain/` and `services/`, never its `database/`.** Only the module that owns a table writes to it. A repository may join another module's table in a query that only reads. The order tables belong to `oms`, even though migrations in `checkout` created them.
- **Existing hooks and events keep their snake_case data**, because plugins depend on it: the service converts at the hook. New hooks and events use domain models.

### Existing code

Most modules don't follow this yet. Move code gradually: when you change how a model is read, saved or defined, move that model to `domain/` and `database/`. A small fix elsewhere in a file doesn't require it. New models follow the structure from the start.

Some modules still have a `types/` folder or a `types.ts` file. Their models move to `domain/` and `database/` over time; don't add new models there.

## Getting Started (Developer Setup)

Prerequisites:

- Node.js 22.x
- npm
- PostgreSQL 13 or higher

Steps:

1. **Install dependencies** (this also installs any plugin workspaces under `content/plugins/*`):
   ```sh
   npm install
   ```
2. **Compile the TypeScript source to `dist/`.** This is required before the next steps — `setup`, `dev`, `build` and `start` all run compiled JS out of `dist/bin/...`:
   ```sh
   npm run compile
   ```
3. **Run the interactive setup wizard.** It asks for your Postgres connection details and an admin user, writes `.env`, and creates the initial database schema + admin user:
   ```sh
   npm run setup
   ```
   > If you're running Postgres via the provided `docker-compose.yml`, set the DB environment variables there instead and skip straight to `npm run start`.
4. **Start the dev server** (webpack dev middleware with hot reload; watches and recompiles `core/`, `includes/` and enabled plugins on change):
   ```sh
   npm run dev
   ```
5. Open the storefront at `http://localhost:3000` and the admin panel at `http://localhost:3000/admin`.

Other useful scripts:

| Script | Purpose |
| --- | --- |
| `npm run build` | Production build (webpack) |
| `npm run start` | Run the production build |
| `npm run start:debug` | Run the production build with `--debug` |
| `npm run test` | Run the Jest unit test suite |
| `npm run lint` | Run ESLint (`--fix`) across the codebase |
| `npm run user:create` | Create an admin user |
| `npm run user:changePassword` | Change an admin user's password |

### Emails

Emails (order confirmation, order canceled, welcome, reset password, registration confirmation, admin new-order notice) are sent by the core `email` module. The texts are code templates in `core/modules/email/templates/` (nl, fr, en; the shop language is used, falling back to en).

- Configure sending in **Admin > Setting > Email Setting**: turn sending on, set the sender and the SMTP server, then use "Send test email". Every email is logged in **Sale > Email log**.
- The SMTP server can also be set in the config file, which wins over the admin settings and keeps the password out of the database:
  ```json
  { "system": { "email": { "smtp": { "host": "smtp.example.com", "port": 587, "security": "starttls", "username": "user", "password": "secret" } } } }
  ```
- Set `shop.homeUrl` in the config of each environment; links in emails are built from it (otherwise they point to `http://localhost:<port>`).
- For local testing, run [Mailpit](https://mailpit.axllent.org/) (`docker run -p 8025:8025 -p 1025:1025 axllent/mailpit`) and use SMTP host `localhost`, port `1025`, security `None`. The mails show up at `http://localhost:8025`.
- The email log body is removed after 30 days and log rows after 90 days (configurable). Failed sends are retried every 15 minutes, up to 3 attempts within 24 hours.

### Themes

A theme changes the look of the storefront for one deployment. Admin pages can't be themed. See [ADR-0005](./docs/adr/0005-themes-are-per-deployment-and-token-first.md) for why themes work this way.

- **Location:** each theme is a folder in `content/themes/<name>`. Client themes live in their own (usually private) repository and are cloned into that folder. Everything in `content/themes/` except `.gitkeep` is gitignored, so the theme's repo and this repo don't see each other. Don't add a theme as a git submodule, because that would publish its URL.
- **Selecting a theme:** set `system.theme` in the config of the deployment, not in `config/default.json`:
  ```json
  { "system": { "theme": "<name>" } }
  ```
  Leave it unset to use the core storefront components. Switching themes means changing this value and rebuilding.
- **Folder layout:** the theme repository contains `src/` (`.js`, `.jsx`, `.ts`, `.tsx`, plus `.scss` and other files, which are copied as is) and `public/` (static files such as images and fonts, served from the site root). Inside `src/`, page components go in `pages/<routeId | all>/` and overrides of shared components go in `components/`.
- **Compiling:** you never compile a theme by hand. `npm run dev` compiles the active theme's `src/` into `dist/` and recompiles on change, and `npm run build` compiles it before the webpack build. `npm run start` uses the `dist/` that the build produced. Don't commit `dist/`: add it to the theme repository's `.gitignore`.
- **Deploying:** clone the theme into `content/themes/<name>` and set `system.theme` *before* `npm run build`, including when building the Docker image.

#### Styling a theme with design tokens

Start with tokens, and override components only when tokens aren't enough. The storefront's colours, fonts, corner radius and button style are CSS variables, defined in [`core/modules/cms/pages/frontStore/all/tokens.scss`](./core/modules/cms/pages/frontStore/all/tokens.scss). Core components and the storefront Tailwind colours (`text-interactive`, `border-divider`, `bg-primary`, …) use these variables.

- **`src/theme.scss`** is the theme's global stylesheet. It loads after the core styles, so any variable you redefine there wins. Use it for `@font-face` rules and any global CSS:
  ```scss
  @import url('https://fonts.googleapis.com/css2?family=Kalam:wght@700&display=swap');

  :root {
    --primary: #222222;
    --interactive: #02b9df;
    --font-heading: 'Kalam', cursive;
    --button-bg-hover: var(--interactive);
    --button-text-transform: uppercase;
  }
  ```
  Font files in the theme's `public/` folder are served from the site root, for example `url('/fonts/raleway.woff2')`.
- **`src/tailwind.config.js`** (optional) is deep-merged into the storefront Tailwind config. It extends the defaults and only replaces the keys you set. Use it to add your own utilities, for example `theme.extend.colors.brand`.
- If a theme overrides `pages/all/Layout`, its own Layout has to import the core tokens (`@default-theme/cms/frontStore/all/tokens.scss`) first and `@theme-styles` last.
- A theme overrides a widget's storefront component by putting a file at the same path under its `src/components/`, e.g. `src/components/frontStore/widgets/CollectionProducts.tsx` replaces core's *Collection products* widget. The override is the whole widget: it needs its own `query` (and `variables`, `fragments`) if the widget uses data. Widget setting forms in the admin can't be themed.
- `theme.scss` loads after Tailwind, so a theme class that sets `display` beats a visibility utility on the same element (`md:hidden`). Use Tailwind's important modifier there: `md:!hidden`, `max-md:!hidden`.

For contribution workflow (branching, PRs, code of conduct), see [CONTRIBUTING.md](./CONTRIBUTING.md).

**Join Us!**
By contributing to EverCamps, you help create a community-driven, adaptable solution that meets the unique needs of sports camps worldwide. Together, we can make sports camp registration easier, more efficient, and accessible for all.

## License

This project is based on [EverShop](https://github.com/evershopcommerce/evershop), originally licensed under the GNU General Public License v3.0.

Modifications have been made to the original source code. All changes are documented in the [CHANGELOG.md](./changelog.md).

This adapted version is also licensed under the GNU General Public License v3.0. You may redistribute and/or modify it under the terms of the GPLv3.

For full license details, see [LICENSE](./LICENSE).
