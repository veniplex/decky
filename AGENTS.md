# Instructions for AI agents

Decky is a small Windows app for Stream Decks: C# on .NET 10 with WinForms, an editor in plain JavaScript inside WebView2, and keys that are JavaScript in a sandbox. Small, fast and easy to read matters more than the number of features.

Read before you change something:

- [CONTRIBUTING.md](CONTRIBUTING.md): the way from an issue to a pull request, and the rules for code
- [DESIGN.md](DESIGN.md): before any change people can see
- [docs/technical.md](docs/technical.md): how the parts work together
- [src/DeckApp/ai-guide.md](src/DeckApp/ai-guide.md): before you touch the config or the code of keys

## Commands

Run these in PowerShell from the root of the repository.

```powershell
dotnet build src/DeckApp -c Release                                                            # has to pass without new warnings
$env:DECKAPP_HOME = "$HOME\decky-test"; dotnet run --project src/DeckApp -c Release            # start it with its own settings
python -X utf8 tools/check_texts.py                                                           # finds missing translations
.\build.ps1                                                                                   # the setup, in dist\
```

There is no test project. Try the change in the running app, and say in the pull request what you tried. `DECKAPP_TEST=1` starts the app without deck and tray, Settings → Developer simulates every model.

Never use the real settings in `%USERPROFILE%\.deckapp` for a test, and don't quit a running Decky without asking.

## Code

- Change only what the issue needs. No refactoring on the side, no code for cases that cannot happen, no options nobody asked for.
- Look for something that already does it before you write it. Write it like the code around it, with the same names and the same density.
- Prefer deleting to adding. One clear function is better than an abstraction with a single user.
- Code and comments are in English. A comment gives a reason the code cannot show. No comments that retell the code or the history of a change.
- No new dependency, no build step and no framework for the editor. If there is no other way, ask in the issue first.
- Don't add test files, documents or examples nobody asked for.
- Keep the line endings of a file. Leave formatting you did not have to touch.

## Texts

- Texts in the app are German in the code, `t('…')` in JavaScript and `T("…")` in C#. Every one needs a translation in all files in `src/DeckApp/editor/languages`.
- Say it once and briefly. No sentence that repeats the label, the one before it or what everybody can see.
- Everything else is English: README, docs, issues, commits.

## Security

- Never write secrets, real names, addresses or your own settings into code, tests, pictures or commits.
- Everything from outside is untrusted: config files, backups, answers of an AI, web pages, window titles, MCP. Check it where it comes in.
- The code of keys stays in its sandbox. A new function for it must not reach files, programs or the network unless the guide describes it.
- The app runs without administrator rights. Only the setup and `src/SensorHelper` have them, so keep those two as small as possible.
- API keys are stored with `Secrets.cs`, never in `config.yaml` or the log. The log contains no spoken text and no content of messages.
- GitHub Actions are pinned to a commit and get only the permissions they need.

## Before you are done

1. The app builds, starts, and you have tried the change.
2. `check_texts.py` reports no problems.
3. `git diff` contains nothing but the change. Every line has a reason you can explain.
4. The docs that describe what you changed are still true: `ai-guide.md` for config and keys, `docs/technical.md` for the structure, `DESIGN.md` for new components.
5. One pull request solves one issue and says `Fixes #` with its number. A person has read and understood all of it.

Never push to `main`, change the version or publish a release. The maintainer does that.
