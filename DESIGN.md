# Design

How Decky looks and talks. New parts reuse what is here instead of their own sizes, colors or rounds. If something new is really needed, it gets a token or class first and is added to this page. Files are named from `src/DeckApp`.

## Tokens (top of `editor/editor.css`)

| Token | Value | Used for |
|---|---|---|
| `--control` | 40px | Height of every button in a bar: `.pill`, `.round`, `.pages`, `.savegroup`, `.wide` |
| `--control-s` | 34px | Small round buttons inside panels and groups: `.x`, `.saveit` |
| `--field` | 36px | Text fields, selects and search: `.field input`, `.find` |
| `--r-panel` / `--r-menu` / `--r-field` / `--r-row` | 18 / 16 / 10 / 10px | Rounds of panels, pop-up menus, fields and list rows. Buttons are always fully round (height / 2). |
| `--t-xs` … `--t-xl` | 12.5 / 13.5 / 14.5 / 16.5 / 18px | The only text sizes. Body is `--t-m`, hints and second lines `--t-xs` or `--t-s`. |
| `--pop` | shadow | Everything that floats: menus, dialogs |
| `--pages` | 240px | The page button and its menu share this width |

Colors come only from the theme variables (`--violet`, `--ink`, `--quiet`, `--card`, `--soft`, `--hover`, `--danger`…), so light and dark mode both work.

## Components

- **Main action**: `.main` (violet). One per area at most.
- **Secondary**: `.soft` or `.pill` on `--card`. **Delete** is always red: `.del` or `.danger`.
- **Icon buttons**: `.round` in bars, `.x` in panels. Every icon button has a hover text (`data-tip`), no extra label.
- **Segments and tabs**: `.tabs`, `.seg`, `.tabs3` (28px items in a `--soft` track).
- **Filters**: `.chip`, the active one inverted (`.chip.on`).
- **Switches**: `.per` (small, next to text) and `.switch` (settings).
- **Menus**: `.menu` with `.row` items and `h4` group titles, right under the button that opens them, as wide as it.
- **Dialogs**: `.scrim` + `.askbox` with `.askrow` buttons: cancel, the risky choice (`.del`), the main choice (`.main`). Work that takes a while lists its steps in `.steps`, done or now.
- **Editor sheet** (actions and situations, `sheet.js`): one column of rows (`.sheet > .col`), no side panel. The bar holds back, name, undo, test and save, the tabs are centered at the top of the sheet. There is no cancel button, back asks when something is not saved.
- **Rows**: `.steprow` with `.rowgrip`, `.ic`, `.rowbody` and the red bin. More fields go below in `.rowmore`, notes in `.rownote`. `.addrow` adds one and opens `.pickmenu` in its place.
- **True or not**: `pill()` in `sheet.js` (`.holds`), green when it holds. Conditions in one `.cway.both` box must hold at the same time.
- **Settings**: the round gear in the title bar, right of Decky, opens them in the panel on the right and closes them again. The catalog is what the panel shows otherwise, so it has no heading.
- **Decky** (`decky.js`): the `.knob` in the title bar (face and name), left of the window buttons, opens and closes the chat where it was last: as `.chatfloat` over the app or in its own window (`chat.html`), which `ChatWindow.cs` docks right of the app at the same height until the user moves it. While Decky works, the floating chat folds into the button (`.folded`), which then shows its mood and words. It unfolds for questions, proposals and answers to read. A dot means there is something new. No chat anywhere else. When Decky uses the app or shows a change, its own `.pointer` (`pilot.js`) clicks the real controls, found by `data-at`, and the floating chat steps aside (`.left`).
- **Hover texts**: `data-tip` on any element. They appear at once.
- **Save**: `.savegroup` holds the Auto-Sync switch and the round save button. The button pulses while something is not saved.

## Texts

- Short and friendly, in the words of the user and not of the code. A button says what it does.
- An explanation only where something would go wrong without it, one or two sentences below the control. It never repeats the label.
- No exclamation marks, except when a buddy talks.
- Nothing is cut off: no text, no button and no ring around what has the focus, in every language and in the smallest window (900 × 600). A box that scrolls or hides what is outside of it leaves 4 pixels of room for the ring.

## Keys on the deck

There are three designs (`Looks.cs`), chosen for each key as its first option, the setting is only for the catalog and new keys: **Standard** as described below, **Pur** (black, only icons and values in color, the name small below) and **Pop** (the whole key in one strong color, thick font, icons upright with a soft shadow). Pur and Pop keep text away from the lower edge.

Every built-in key in the standard design has the same build: the dark background `#15173A`, its name on top (size 10, narrow) and one thing below it.

- **Readings** show the number, a gauge or a bar, chosen with the option "Darstellung". The number is the largest thing on the key, never below size 29. The gauge fills the key from the top and carries its name in its opening, because the lower edge of a key is hard to see on the tilted deck.
- **Keys that do something** show one white icon (`g.icon`, size 36, width 2.2) on the color of their category: navigation violet, media blue, start green, Windows slate. Never a word instead of an icon.
- **Switches** (sound, microphone) turn red with a crossed icon while they are off.
- **Weather** stands on the colors of the sky, with a colored picture only for the weather itself.
- The name of a key in the catalog is what stands on it. What a button does is named by the action, such as "Ton stumm".
- Icons come from `editor/icons.txt` (name, words to find it, layers on 24 units, all drawn for this app so that no license applies). They are solid with cut-out details, like the microphone and the headphones of the Discord keys. Keys and the editor draw the same file. Pick one with `icons()` from `icons.js`.

## Buddies

Decky (violet, a rounded square), Mochi (white), Glibber (green) and Tinte (black, without an outline) share everything in `editor/keys/common.js`. The file of a buddy only has its body, its colors and what it does when it is pressed.

- They are drawn with simple shapes on 72 units. The outline is `INK`, only the body of Decky and Tinte has none.
- What a buddy holds is held: the paws lie on it and move with it. What it wears sits on the head without a gap.
- Every situation has three or four variants, the same for all four. Check a new one with all of them.
- A new mood waits three seconds and always changes with a transition.
- A buddy stays on its own key. Only the pages for a resting deck in `editor/scenes` are pictures over all keys, with all four together and Decky in the middle. Faces and the clock have to be on keys, never in the gaps, on every model and at every time of day.
