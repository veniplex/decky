<p align="center"><img src="docs/images/social-preview.png" alt="Decky, your keys, your rules" width="860"></p>

<p align="center">
  <a href="https://github.com/veniplex/decky/releases"><img src="https://img.shields.io/github/v/release/veniplex/decky?include_prereleases&color=7a4ff0&label=download" alt="Download"></a>
  <img src="https://img.shields.io/badge/status-beta-ff9d2e" alt="Beta">
  <a href="https://github.com/veniplex/decky/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/veniplex/decky/ci.yml?label=build" alt="Build"></a>
  <img src="https://img.shields.io/badge/Windows-10%20%7C%2011-1c1a22" alt="Windows 10 and 11">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-1c1a22" alt="License"></a>
</p>

You bought fifteen very nice buttons. Then you met the software for them.

This is the other software. It puts things on your Stream Deck, it does things when you press them, and then it leaves you alone. Revolutionary, we know.

> [!IMPORTANT]
> **Decky is a beta.** It is only tested with the Elgato Stream Deck MK.2. All other models are supported, but **untested** on the real thing. [Testers](https://github.com/veniplex/decky/issues/new?template=deck.yml) and [contributions](CONTRIBUTING.md) are very welcome.
>
> Version 1.0.0 comes when Decky also runs on macOS and Linux and more models are tested.

## Things we forgot to build

- **An account.** You want to mute your microphone, not start a relationship.
- **A store.** The keys are just there. All of them. The clock is free. Imagine.
- **A plugin for everything, each with its own little browser.** Fifteen buttons should not need more memory than the game you bought them for.
- **A setup the size of a movie.** Ours is 5 MB. Most of that is buddies.
- **Telemetry.** We have no idea what you do. Please don't tell us.

## Things we did build

<img src="docs/images/editor.png" alt="The editor with the deck on the left and the keys on the right">

- **An editor that shows your deck.** Drag a key onto it. It is on the real one before you can look down.
- **Sensors.** Load, temperatures, fans, memory, disks, network and ping. Without a second program.
- **Pages that switch themselves.** One for a game, one for work, one for the locked PC. You set it once and never press "next page" again.
- **Discord, media, volume, weather, timers, programs, websites, hotkeys.** The usual. It just works, which is less usual.
- **Press, double press and hold.** One key, three jobs. Fifteen keys, forty-five jobs. You're welcome.
- **Three designs.** Change one setting and the whole deck looks different.
- **Keys from code.** A key is a bit of JavaScript in a sandbox. You can open every one of them and see how it is made, or [let the AI write yours](#build-the-key-nobody-built).
- **[Eleven languages](#languages)**, light and dark, and an undo button that undoes.

<img src="docs/images/designs.png" alt="The designs Standard, Pur and Pop">

## Build the key nobody built

There is no plugin for what you want? Describe it. Turn on the AI in the settings, enter your own key for Anthropic, OpenAI, Google or any compatible service, and tell Decky what you want, typed or spoken:

> A key that shows my GPU temperature and turns red above 80.
>
> A page for streaming, with my scenes and a mute button.
>
> Make the clock look like an old cassette.

<img src="docs/images/ai.png" alt="Decky builds a key for the GPU temperature from one sentence">

Decky writes the key as code, shows you a preview and puts it on the deck. You don't like it? Say so, or press undo.

That is the whole trick. You don't wait for somebody to write a plugin, and you don't need to know how. If a key can do it, you can ask for it. Afterwards you can open the code and see how it works, and it runs in the same sandbox as every other key.

You already have an AI program you like? It can connect over MCP and build keys, pages and designs from there.

The AI is off until you turn it on. Your key is encrypted by Windows and only goes to its provider, and Decky asks before it reads a file, a web page or a program. If you leave it off, nobody will ask you about it every morning.

## The buddies

Nobody asked for them. They are the best part.

<p align="center"><img src="docs/images/buddies.webp" alt="Decky, Mochi, Glibber and Tinte react to a press" width="480"></p>

Decky, Mochi, Glibber and Tinte live on a key. They play when you play, dance to your music, work when you work (or at least look like it), fall asleep when you leave and go to jail when you lock the PC.

<p align="center"><img src="docs/images/moods.webp" alt="Decky while gaming, watching, playing the guitar, coding, sleeping and behind bars" width="400"></p>

You can poke them. They like that. Up to a point:

<p align="center"><img src="docs/images/rage.webp" alt="Decky is poked too often, gets angry, leaves and comes back later" width="140"></p>

Don't worry, they come back. They are more forgiving than you after a forced update.

## Get it

1. Download `Decky-Setup-….exe` from the [newest release](https://github.com/veniplex/decky/releases).
2. Start it, press the big button.
3. Close any other software that holds on to your deck. Only one can have it. Choose wisely.

Windows may say that it does not know the publisher. That is true, a certificate costs money and this app does not. Every release has checksums and a [signed proof](https://docs.github.com/actions/security-for-github-actions/using-artifact-attestations) that GitHub built it from this code:

```powershell
gh attestation verify Decky-Setup-1.0.0-beta.1.exe --repo veniplex/decky
```

Smart App Control in Windows 11 blocks programs without a certificate, this one included.

**What you need:** Windows 10 or 11 (64 bit) and a Stream Deck. The setup gets .NET 10 from Microsoft if it is missing.

| | Tested | Built in, not tested yet | In the works |
| --- | --- | --- | --- |
| **Elgato Stream Deck** | MK.2 | Original (before the MK.2), Mini, XL, Neo, +, + XL, Pedal, Module (6, 15 and 32 keys) | |
| **System** | Windows 11 | Windows 10, Windows on ARM | macOS, Linux |

You have one of the untested ones? [Tell us how it runs](https://github.com/veniplex/decky/issues/new?template=deck.yml), you are worth gold. Yours is missing, also from another manufacturer? [Request it](https://github.com/veniplex/decky/issues/new?template=device.yml).

## Languages

- <img src="docs/images/flags/en.svg" alt="" width="21"> English
- <img src="docs/images/flags/de.svg" alt="" width="21"> Deutsch
- <img src="docs/images/flags/fr.svg" alt="" width="21"> Français
- <img src="docs/images/flags/es.svg" alt="" width="21"> Español
- <img src="docs/images/flags/it.svg" alt="" width="21"> Italiano
- <img src="docs/images/flags/nl.svg" alt="" width="21"> Nederlands
- <img src="docs/images/flags/da.svg" alt="" width="21"> Dansk
- <img src="docs/images/flags/no.svg" alt="" width="21"> Norsk
- <img src="docs/images/flags/sv.svg" alt="" width="21"> Svenska
- <img src="docs/images/flags/fi.svg" alt="" width="21"> Suomi
- <img src="docs/images/flags/zh.svg" alt="" width="21"> 简体中文

Something sounds odd in yours? [Tell us](https://github.com/veniplex/decky/issues/new?template=translation.yml), a language is a single file.

## Good to know

<details>
<summary><b>Temperatures and fans</b></summary>

Windows gives these values only to programs with administrator rights. So a small sensor helper reads them and passes them on, and the app itself never runs as administrator. For most CPU values it also needs the driver [PawnIO](https://pawnio.eu/). The app tells you if it is missing.
</details>

<details>
<summary><b>Where is my stuff?</b></summary>

In `%USERPROFILE%\.deckapp`, as a readable text file. The settings can save and load all of it as one backup. API keys are encrypted by Windows.
</details>

<details>
<summary><b>What goes over the internet?</b></summary>

The weather for the place you entered ([Open-Meteo](https://open-meteo.com/), free for non-commercial use), a look at this page for a new version, while you use the AI once a week the [price list of LiteLLM](https://github.com/BerriAI/litellm) for the estimated costs, and whatever your own keys and your AI do.
</details>

<details>
<summary><b>Build it yourself</b></summary>

With the [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0):

```powershell
dotnet run --project src/DeckApp -c Release   # just the app
.\build.ps1                                   # the setup, in dist\
```

How it all works is in [docs/technical.md](docs/technical.md).
</details>

## Help, ideas, bugs

Something is broken, or you want something new? [Open an issue](https://github.com/veniplex/decky/issues/new/choose). Questions and keys to show off belong into the [discussions](https://github.com/veniplex/decky/discussions).

Want to help? [CONTRIBUTING.md](CONTRIBUTING.md) takes you by the hand. Found a security hole? Please [tell us quietly](SECURITY.md).

## AI disclosure

Decky was built with the help of AI, and so were its graphics, the buddies included. You may use AI too when you contribute. There is one condition: you understand the code you submit and can explain it. The rules for agents are in [AGENTS.md](AGENTS.md).

## License

Free and open source under the [AGPL-3.0](LICENSE). Use it, change it, share it. If you pass on a changed version, its code has to be open under the same license, and it [names Decky as its origin](NOTICE.md). Other people's work in here is listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

<sub>This is an independent project. It is not made, supported or approved by Elgato or Corsair. "Elgato" and "Stream Deck" are trademarks of their owner and are only used to say which hardware it works with.</sub>
