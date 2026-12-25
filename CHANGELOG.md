# Changelog

## Unreleased

Word counts, vocabulary size, and percentages can differ from 0.2.0 for the
texts described below. The API, CLI, MCP server, and web tools share these rules.

- detect Russian and Ukrainian by counting their distinctive letters, so one
  Ukrainian place name no longer applies the Ukrainian stop-word list to a
  Russian text, and Latin terms no longer turn a Cyrillic text into English
- keep Latin and Cyrillic words with any diacritics whole (“naïve”, “São”)
- read the apostrophes U+2019 and U+02BC as one character and ignore soft hyphens
- add “её”, “ещё”, and “неё” to the default Russian stop-word list

## 0.2.0 — 2026-08-02

- add localized runnable examples and JSON copy actions to all eight web tools
- add desktop and mobile browser interaction coverage
- add typed MCP outputs, structured errors, and three agent workflows
- add `textanalysis check` with a versioned configuration schema and GitHub Action
- publish the analysis core as an importable ESM TypeScript API
- add shared Hostinger filesystem rate limiting, dynamic quotas, and API pagination
- add tag-driven npm trusted publishing and exact-tarball release verification
- move large text-only browser calculations into a cancellable Web Worker with
  progress, input caps, bounded result rows, and visible partial-result notices
- add request IDs, privacy-safe structured logs, a storage-aware health probe,
  an English privacy page, and revision-aware post-deployment verification
- bound CLI and MCP vocabulary and IDF outputs with explicit truncation metadata
- add aggregate MCP corpus safeguards and paginated comparison and IDF results
- audit production dependencies from the exact packed npm consumer artifact

## 0.1.2 — 2026-07-31

- add Spanish language detection, stop words, CLI options, and documentation
- add a local stdio MCP server with eight read-only text analysis tools
- add structured MCP results and copy-ready agent integration documentation
- fix exact focus-phrase counting when a phrase contains filtered stop words
- document the Web, API, CLI, and MCP interfaces across all four site languages

## 0.1.1 — 2026-07-26

- publish the MIT-licensed npm CLI

## 0.1.0 — 2026-07-26

- publish the first eight-command local text analysis CLI
