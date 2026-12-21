# Contributing to Decky

Nice that you are here! This page explains every step, from a typo to your first own change. You don't have to be a programmer.

## How we work

1. **First an issue.** Something is broken, or you want something new? [Open an issue](https://github.com/veniplex/decky/issues/new/choose) and fill in the form. Look first if there is one already.
2. **Then a short OK.** We talk about it in the issue, so nobody builds something for nothing. If you want to do it yourself, say so there.
3. **Then a pull request.** A pull request is your finished change. It solves an issue, so its text contains `Fixes #12` with the number of the issue. GitHub checks that.

One issue, one pull request. Small ones are read faster.

### How a change gets into Decky

Nobody but the maintainer, [@veniplex](https://github.com/veniplex), can write to this repository. You work in your own copy, a **fork**, and ask for your change to be taken over:

```text
your fork  →  a branch for the change  →  pull request  →  checks  →  review  →  main
```

- The checks build the app and the setup. For contributors from outside, the maintainer starts them after a look at the change.
- The maintainer reads every pull request, asks questions if there are any, and is the only one who approves and merges. New commits after an approval need a new one.
- All commits of a pull request become a single one in `main`.

## Write a good issue

Issues are for work to be done: bugs, feature requests, new devices, device tests and translations. Questions and everything else to talk about belong into the [discussions](https://github.com/veniplex/decky/discussions). The [forms](https://github.com/veniplex/decky/issues/new/choose) ask for what is needed. This helps the most:

- **One topic for each issue.** Two bugs are two issues.
- **A title that says what it is.** "Clock shows the wrong time after standby", not "Clock broken".
- **For a bug:** what you did step by step, what happened, what you expected, the version of Decky, your deck, and a picture if there is something to see.
- **For a feature request:** what you want to achieve. How it could look comes second.

Not in an issue: [security problems](SECURITY.md), API keys, private data and [advertising](CODE_OF_CONDUCT.md).

## Help without code

- **Report bugs.** The log in `%USERPROFILE%\.deckapp\deck.log` often has the answer. Look through it before you post it, it can contain names of your programs.
- **Test another deck.** We only own the MK.2. If you have another model, [tell us how it runs](https://github.com/veniplex/decky/issues/new?template=deck.yml).
- **Fix a translation.** This works in the browser alone: open the file of your language in [`src/DeckApp/editor/languages`](src/DeckApp/editor/languages), click the pen, change the text on the right of the colon and click **Commit changes**. GitHub makes the copy and the pull request for you. Leave `{0}` and the like as they are, the app puts something in there.

## Set up your PC

### What you need

| | What for | Where from |
| --- | --- | --- |
| Windows 10 or 11, 64 bit | Decky only runs there for now | |
| [Git](https://git-scm.com/downloads/win) | gets the code and keeps track of your changes | `winget install Git.Git` |
| [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0) | builds the app. Take the **SDK**, not the runtime | `winget install Microsoft.DotNet.SDK.10` |
| [Visual Studio Code](https://code.visualstudio.com/) | an editor, any other one is fine too | `winget install Microsoft.VisualStudioCode` |
| [Python 3](https://www.python.org/downloads/) | only to check the translations | `winget install Python.Python.3.13` |
| A [GitHub account](https://github.com/signup) | for issues and pull requests | |

A Stream Deck is not needed.

To install with `winget`, open the start menu, type `PowerShell`, press Enter and paste the command from the table. **Close PowerShell afterwards and open it again**, otherwise it does not know the new programs. Then check if everything is there:

```powershell
git --version
dotnet --version
```

The second one has to begin with `10.`.

### Set up Git once

Git writes a name and an email address into every change, and everybody can see them. If you want to keep your address private, take the one GitHub shows you under [Settings > Emails](https://github.com/settings/emails), it ends with `@users.noreply.github.com`.

```powershell
git config --global user.name "Your name"
git config --global user.email "your-address@users.noreply.github.com"
```

### Get the code

1. Click **Fork** at the top of the [project page](https://github.com/veniplex/decky). That makes your own copy on GitHub.
2. Bring this copy to your PC. Put your GitHub name where it says `YOUR-NAME`:

```powershell
git clone https://github.com/YOUR-NAME/decky.git
cd decky
git remote add upstream https://github.com/veniplex/decky.git
```

The last line remembers where the original is, so you can get news from it later.

### Start it

If Decky is already installed and running, quit it first: right click on its icon at the bottom right of the taskbar. Only one can run at a time. Then:

```powershell
$env:DECKAPP_HOME = "$HOME\decky-test"
dotnet run --project src/DeckApp -c Release
```

You don't need the deck you work on: under Settings → Developer you can switch between all models, unplug the deck and more. Only versions you build yourself have this page.

The first line above gives your test version its own folder, so your real setup stays as it is. It counts until you close this PowerShell window. The first start takes a minute, because the libraries are downloaded.

You changed something? Quit the app and run the second line again.

## Your first change

1. **Get the latest code** and make a branch, which is a place for this one change:

   ```powershell
   git switch main
   git pull upstream main
   git switch -c fix-clock
   ```

2. **Change something**, start the app and try it.
3. **Look at what you changed.** Nothing should be in there that you did not mean:

   ```powershell
   git status
   git diff
   ```

4. **Save it as a commit**, with a sentence that says what it does:

   ```powershell
   git add .
   git commit -m "Clock: show the seconds in the Pop design"
   ```

5. **Upload it.** The first time, a window asks you to sign in to GitHub:

   ```powershell
   git push -u origin fix-clock
   ```

6. **Open the pull request.** Go to your copy on GitHub and click **Compare & pull request**. Fill in the form and write `Fixes #` with the number of your issue.

Then GitHub builds your change and checks it. A red cross is no drama: click **Details**, and the last lines say what is wrong. Repair it, repeat steps 4 and 5, and the pull request updates by itself. Not sure what it wants from you? Ask in the pull request.

You don't like commands? [GitHub Desktop](https://desktop.github.com/) does steps 1 and 3 to 6 with buttons.

## Where is what?

| Folder | What is in it |
| --- | --- |
| `src/DeckApp` | the app, in C#: the deck, the keys, the sensors |
| `src/DeckApp/editor` | the editor window, in JavaScript, HTML and CSS without a framework |
| `src/DeckApp/editor/keys` | the four buddies |
| `src/DeckApp/editor/languages` | the translations, one file for each language |
| `src/SensorHelper` | the small program that reads temperatures and fans |
| `installer`, `build.ps1` | the setup |

[docs/technical.md](docs/technical.md) explains how it all works together.

## Rules for code

- **Keep it small and simple.** Change only what the issue needs, and write it like the code around it.
- **Code and comments are in English.** A comment says why something is the way it is, when the code cannot say it. It does not repeat what the next line does.
- **Texts in the app** are written in German in the code and translated in every file in `src/DeckApp/editor/languages`. `python tools/check_texts.py` finds what is missing. You don't speak all of them? A translator or an AI is fine, say so in the pull request.
- **New parts of the editor** follow [DESIGN.md](DESIGN.md).
- **No new dependency** without a good reason. Talk about it in the issue first.
- **No icons or pictures from others.** Everything here is drawn for this app.
- **No secrets.** No API keys, and nothing private from your PC.

### AI is welcome

You may write code with AI, a good part of Decky was made that way. [AGENTS.md](AGENTS.md) has the rules for agents. Claude Code reads it through `CLAUDE.md`, and Codex, Cursor and others read it directly, so you don't have to set up anything.

It is still your pull request: you have read every line, you understand it, and you can explain why it is there. Pull requests that nobody has thought about are closed.

## When something does not work

| Problem | Solution |
| --- | --- |
| `git` or `dotnet` is not recognized | Close PowerShell and open it again. Still not? Install it again. |
| `A compatible .NET SDK was not found` | You have another version. Install the .NET **10** SDK. |
| The app does not start, or another window appears | Decky is still running. Quit it with its icon in the taskbar. |
| The build says a file is in use | The same: quit the app and try again. |
| The deck stays as it is | Another program holds it. Quit the Elgato software. |
| `git push` is refused | You cloned the original instead of your copy. `git remote -v` shows where `origin` leads to. |

Still stuck? Ask in the [discussions](https://github.com/veniplex/decky/discussions). There are no stupid questions.

By contributing you agree that your work is published under the [license](LICENSE) of this project and the terms in [NOTICE.md](NOTICE.md).
