# How it works

For people who want to look inside. Everybody else is happier with the [README](../README.md).

- `dotnet build -c Release src/DeckApp` builds the app with its sensor helper, `build.ps1` the setup in `dist`.
- The app you build yourself has the page "Developer" in the settings: it simulates every model of the deck and states such as an unplugged deck or an update. The setup is built with `-p:Developer=false`, which leaves it out (`Developer.cs`, `editor/developer.js`).
- Start `Decky.exe`. Double-click the tray icon, or start the exe again, to open the editor. `--quit` closes the running app.
- Every change in the editor is on the deck at once and saved by itself.
- `Decky.exe --preview out.png` renders the default page to an image without touching the device.

The app releases the deck while the Elgato software runs and takes it back when that software is closed.

## Files in `%USERPROFILE%\.deckapp`

- `config.yaml`: everything that can be set. Text edits are loaded without a restart. The editor removes comments.
  If its format changes, add a step to `Steps` in `Config.cs`. An older file goes through all steps it is missing, backups too.
- `config.yaml.bak`: the version from before the editor was opened.
- `images`: own key images.
- `secrets`: API keys and the MCP access key, encrypted by Windows for this user.
- `deck.log`: connections, page changes and errors.

`src/DeckApp/config.default.yaml` is copied there on the first start. Its first page is empty.

## Config

- `settings`: `theme` of the editor (`system`, `light`, `dark`), `icon` in the taskbar (`system`, `white`, `black`, `color`), `language` (`de`, `en` and nine more), the `style` of new keys, `brightness` and what the deck
  shows while the PC is `locked` (`page`, `dark` or `same`). `ai`, `aiProvider`, `aiAddress`, `aiModel` and `mcp` are described below.
- `blocks`: own blocks, an `id` that starts with `own`, the `code` and `from`, the name of the block it was copied from.
- `actions`: own actions, an `id` that starts with `act` and the `code`. A step `do: run` with the id and `options` uses one.
- `pages`: the keys by number (`block`, the `options` that differ from it, and own steps for `press`, `hold`, `double`, `left`, `right` and `tap`), `strip` (an image over the whole touch strip) and `when` the page appears. The first match wins: `locked`, `idle: minutes` (screensaver), `focused: [app.exe]`,
  `running: [app.exe]`, then the page `default`. `off` pauses a page. A page opened with a key stays until the automatic choice changes.
  `scene` is JavaScript that draws the whole page (`Scene.cs`), or the name of a built-in one from `editor/scenes`, which is put together with `common.js` there. Such a page stays while the PC is locked or idle and shows that itself.
- `by` and `at` say which AI program made something and when.

Keys do nothing while the PC is locked, and the first press during the screensaver only wakes the deck. The screensaver does not
start over a fullscreen app. A key flashes red when an action fails.

## Blocks

Everything about a block is in its code: JavaScript with one call of `key({ name, options, data, design, draw, press, hold, double, touch, hear })`.
A key on the deck only refers to a block. `ai-guide.md` describes all of it, `editor/keys` has the four buddies as large examples.

- `Library.cs` writes the built-in blocks in the language of the user and the look of the standard design. They never change:
  editing one in the app makes an own copy.
- `KeyScript.cs` runs the code, `KeyRunner.cs` keeps the key alive: reading, drawing, the last working version after a mistake.
  `Canvas.cs` is what keys and scenes share. Code has one second per call and reaches nothing but the functions in the guide.
- `editor/code.js` reads the code without running it and replaces single values. `editor/parts.js` does the same with the drawing
  lines, so the designer (`editor/designer.js`) can move them. Lines it does not know stay as they are.
- `editor/workshop.js` has the open block with its live preview and the sliders that simulate sensors and the PC.

## Block groups: blocks over several keys

A block can cover neighbouring keys in any form, for example two side by side, a square of four or an L. In the designer, + next to the block adds a key and − on a key takes it away, up to the size of the deck. In the code write `size: [2, 1]` or `shape: ['##', '#.']`. The block is drawn on one canvas of 72 units per key and cut into its keys, a press on any of them counts, and keys that were in its way are removed (Ctrl+Z brings them back).

## Own actions

What a press does can be an own action as well: code with one call of `action({ name, options, run })`, offered in the list of actions of every key. `ActionScript.cs` runs the code, which only
returns steps, and `Actions.cs` does them. `editor/actions.js` is the editor: a list of steps to click together for a plain `run: o => [ … ]`, the code and the AI. It shows what would happen, and
only the button there really does it.

## AI

An AI writes the same code as the user, in one of two ways. Both are off until they are turned on in the settings.

- **In the editor:** the user enters a provider, an API key and a model. `Assistant.cs` leads the conversation and
  `Chat.cs` speaks the three formats: Anthropic Messages, OpenAI Responses and Chat Completions for Google and any other
  service. With `aiAsk` it only offers a change and waits for a yes (a button, or the tool `accept_change` when the user says it), otherwise it makes the change at once, as one step to undo. Both show a preview in the chat (`editor/previews.js`). Reading a file, address or program needs the user's permission each time,
  and the setup and everything read goes to the provider. Keys belong to their provider or address and are never sent
  elsewhere. What was said at every place is kept in `talks.json`. After a restart, or when the user picks another model for this chat, the AI gets it as text with the next wish. The setup goes along whole only once, after that `Proposal.Changes` says what is different, and very long code comes in parts. Anthropic remembers the conversation for an hour, so a pause does not make it cost the full price again. The tokens and the estimated dollars of the conversation are kept in `tokens.json`, and what every model used on each of the last 30 days in `usage.json`; `Prices.cs` takes the prices from the list of LiteLLM and keeps them in `prices.json` for a week.
- **Talking:** `editor/speech.js` records with the microphone button, or in voice mode until the user pauses. `Speech.cs` has the recording written down by a second provider
  (OpenAI, Groq, Google or any service with `audio/transcriptions`). Dictation sends every piece after a pause. Voice mode with OpenAI uses a live line (`Live.cs`), which is faster and costs more. The answer is read by a voice of Windows or OpenAI. Nothing is recorded outside of that, and recordings are not kept.
- **Over MCP:** other AI programs connect to `http://localhost:47615/mcp` with the access key as bearer token
  (`McpServer.cs`, protocol 2026-07-28 and the older ones back to 2025-03-26). They can read sources, run programs, change pages, keys, blocks, actions and designs without asking, but not the settings, and get a picture of a page. Changes can be undone while
  the editor is open.

`ai-guide.md` explains the config to both, so update it together with the config. `Proposal.cs` checks every change.

## Code

Texts are German in the code. The files in `editor/languages` hold the other languages, `en.json` is American English. They are for the app and the editor page. The languages are listed in `Texts.cs` and `editor/texts.js`.
A missing entry shows the German text.

The app draws every key itself (`Renderer.cs`), for the deck and for the editor, so both always look the same.
`Engine.cs` ties pages, blocks, sensors and the device together, `EditorWindow.cs` is the bridge to the web page in
`editor`. For tests, `DECKAPP_TEST=1` runs without deck and tray, and `DECKAPP_HOME` sets another config folder. A file `plugged` in that folder with product ids such as `0063,0084` plugs decks in and out while it runs.

## Decks

`DeckModel.cs` lists every model with its grid, the size of its pictures and what else it has. `DeckReports.cs` turns pictures and presses into the bytes of the USB reports and back, for all three protocols, and `DeckDevice.cs` is the open device.
Every place on a deck has a number: keys from 1, dials from 101, the info bar is 201, the touch points are 211 and 212. A block says with `field` that it belongs on a dial, the info bar or a touch point (`Fields.cs`). `DECKAPP_DECKS=0084,009a` together with `DECKAPP_TEST=1` pretends that these models are connected (USB product ids), so the editor can be tried without the device.
Only the MK.2 is tested on the real device. The protocols are [documented by Elgato](https://docs.elgato.com/streamdeck/hid/), except for the original Stream Deck and the Pedal.

## Discord

`discord: mute` and `discord: deafen` send F13 and F14, which must be set as global keybinds in Discord.
The app remembers the state itself, because Discord reports it only to apps with their own login. After muting inside
Discord the picture is wrong. Holding the key for a second toggles Discord but keeps the picture, so both match again.

## Sensor helper

`src/SensorHelper` reads CPU, GPU, mainboard and SSD sensors with LibreHardwareMonitorLib and the driver PawnIO.
CPU and fan values need administrator rights, so it runs as its own elevated task and only sends values out over a
read-only named pipe (`DeckSensors`). The app and the setup install it with `Decky.SensorHelper.exe --setup install <user>`,
as the task `Decky Sensor Helper`. It always runs from `Program Files\Decky\helper`, where only administrators can change it. Usually
that is the folder of the app itself. If the app is somewhere else, the helper is copied there. `--setup remove x` removes the task and the copy.
Until it runs, the app uses a running Libre Hardware Monitor (port 8085).

## Setup

`installer` is a small program for the .NET Framework that every Windows has. `build.ps1` puts the app into it. The same program
without the app inside is the uninstaller.

- The window runs as the user. `User.Do` starts `/work` with administrator rights, then sets the autostart of the user.
- The app goes to `Program Files\Decky`, or into a folder `Decky` in the place the user chooses. An update stays where the app is.
  What starts with administrator rights is unpacked into a new folder in Program Files first, because other programs may write to the chosen one.
- `build.ps1` packs the app and its libraries into `Decky.exe`, and the helper into one file too. `editor` has the window with its icons, `assets` what the
  app draws and reads, `licenses` the licenses. `WebView2Loader.dll` has to lie next to the app.
- The uninstaller leaves nothing of the app: files, shortcuts, task, autostart, what Windows noted about its icon and notifications, and its own log.
  Only the keys and settings in `.deckapp` stay if the user does not choose to delete them. .NET, WebView2 and PawnIO stay, because other programs use them too.
- `AppUpdate.cs` finds a new version and `UpdateProof.cs` checks the proof next to its setup: whether GitHub built it from `main` of this repository. The app only starts a setup whose checksum is the one in the proof.
- If the app is there already, `UpdateWindow.cs` is the window: from which version to which, the helper only if it is missing or older, then the steps. The setup speaks the language of the app, before its first start that of Windows.
- `Work.Install` prepares the new version next to the old one, swaps them and asks `Updater.cs` through a pipe whether the new one runs: it starts in the
  background and makes the event `DeckAppReady`. If it ends or takes more than a minute, the old version comes back with the settings from `.deckapp\before-update`, and the window shows a report for an issue.
  It gets .NET and WebView2 from Microsoft if they are missing and only runs them with a valid signature of Microsoft.
- `/silent` installs without a window, with `/nohelper`, `/noautostart` and `/desktop`. `/uninstall /silent` removes it.
- The app starts with its window. Windows starts it with `--background`, then it only sits in the taskbar.
- The app opens `Uninstall.exe` from the tray menu and the settings. There `Decky.exe --backup <file>` writes the backup, the same as in the settings.
- `/picture <file> <mood> <language>` draws the window into a file and fails if a text does not fit. A fourth value, `new`, `helper`, `steps`, `done` or `failed`, draws the one for an update. CI does that in every language.
- Exit codes: 0 done, 1 failed, 2 download failed, 3 a file is in use, 4 no administrator rights. The log is `C:\Windows\Temp\Decky-Setup.log`.

## Release

1. Until 1.0.0 all versions are betas, such as `1.0.0-beta.2`. The app finds a newer beta only if it is a beta itself. Set the version in `src/DeckApp/DeckApp.csproj`, and in `src/SensorHelper/SensorHelper.csproj` with its `changes.json` if the helper changed.
2. Write `docs/release/<version>.md` like the ones before it: an introduction, `## What's new` and `## Known limits`. The app shows the lines with `- ` below `## What's new`. Update `docs/compatibility.md`. `tools/release-notes.ps1 <version>` adds the rest and prints what the release will say.
3. On GitHub open Actions → Release → Run workflow. It builds the setup from `main` and prepares a draft.
4. Read the draft under Releases and publish it, which also creates the tag. The app finds it within six hours and tells about each version once.
