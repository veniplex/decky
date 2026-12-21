# Security

## Report a problem

Please don't open a public issue. Use [**Report a vulnerability**](https://github.com/veniplex/decky/security/advisories/new), only the maintainer can read it. Tell us the version, what happens and how to repeat it.

You get an answer within 7 days. We fix it, release the fix, and then publish what it was, with your name if you like. Please give us up to 90 days before you write about it yourself. There is no bounty, only gratitude.

## Supported versions

Only the latest release gets fixes.

## How the app protects you

- The app runs without administrator rights. Only the setup and the small sensor helper have them, and the helper only sends values out, over a pipe nobody can write to.
- The code of keys runs in a sandbox with a time limit. It reaches nothing but the functions in the [guide](src/DeckApp/ai-guide.md).
- API keys and the access key for MCP are encrypted by Windows for your user, and each API key is only sent to its own provider.
- MCP is off until you turn it on. It only listens on your own PC and needs the access key.
- The setup only runs downloads that carry a valid signature of Microsoft.
- Releases are built by GitHub from the public code, with checksums and an attestation. The app checks both before it installs an update, and refuses one that does not pass.

## What you should know

- **A backup is like a program.** Keys can start programs when you press them. Only load backups, keys and actions from people you trust.
- **MCP is powerful.** An AI program with the access key can change your pages and run programs on your PC. Only give it to programs you trust.
- **AI sees what you send.** If you use the AI, your setup and what you let it read go to the provider you chose.

Not a vulnerability: things that need an attacker who can already run programs as you, or a key that you made to do exactly that.
