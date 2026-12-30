# Domain models are separate from database models

EverShop has no models: services, resolvers and plugins pass database rows around, and most of them run their own queries. A column name therefore shows up everywhere, and types mix both worlds, such as a `ParticipantData` that declares `firstName` while the code reads `first_name`. evercamps keeps two models instead. A domain model in a module's `domain/` uses the glossary's terms and camelCase fields. A database model in `database/` matches the table row, and only the mapper and repository next to it know about it. The rules are in the README, "Module Structure".

Existing code moves gradually, one model at a time, so both styles exist side by side for a long time. That is expected.

## Considered Options

- **One `models/` folder with both kinds of types.** Rejected: it separates the types but not the queries, so services would still handle rows and the two would mix again.
- **Domain models as classes with methods.** Rejected: plain types with functions fit the existing code and can be used in React components.
- **Moving everything at once.** Rejected: queries are spread over more than 200 files, and too few of them are covered by tests.

## Consequences

- Every model needs a mapper, also when the row and the domain model look almost the same.
- Existing hooks and events keep passing snake_case data, because plugins depend on it. Services convert at the hook, and changing a hook's data is a separate decision that includes updating the plugins.
