# Pishani fork — repository instructions

## Versioning and distribution

- Treat each functional PR as one update; increase the application version at most once per PR, relative to its base. PR #2 is 0.7.1 → 0.8.0.
- Additional features, fixes, and review iterations in an already-open PR retain its chosen target version. Documentation-only and test-only changes do not increase the version.
- Keep `package.json` and the root package entries in `package-lock.json` aligned. Do not change dependency versions or storage/schema versions just to align application version numbers.
- Publish only the web/PWA via GitHub Pages. Do not create release tags, GitHub Releases, or distributed APKs. Inherited Android tooling is not a distribution channel.
- Do not merge or publish without the maintainer's explicit authorization.
