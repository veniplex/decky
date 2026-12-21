# How a key is built

Every key is a piece of JavaScript that calls `key({ … })` once. It says what the key shows, what can be set on every key and what happens on a press. Only `name` is required; leave out everything you don't need.

```js
key({
  name: 'CPU load',
  options: {
    label: text('Label', 'CPU'),
    color: color('Color', '#FF6B5E'),
    max: number('Scale up to', 100),
  },
  data: { every: 1, read: o => sensor('cpu.load') },
  draw(g, o, value) {
    g.rect(0, 0, 72, 72, '#15173A');
    g.graph(value, 0, 20, 72, 52, o.color, 0.42, o.max);
    g.text(o.label, 36, 11, 10, '#FFFFFF', 'center', 64, 'narrow');
    g.value(value, '%', 36, 37, 31, '#FFFFFF', 'center', 'narrow', 1.5);
  },
  press: open('taskmgr.exe'),
});
```

The parts at a glance:

- `name`: what the key is called in the catalog.
- `options`: values you can set on every key on its own. In the code they are `o`.
- `data`: where the value comes from and how often it is read again. In the code it is `value`.
- `draw`: what the key looks like.
- `press`, `hold`, `double`: what happens on a press, a hold and a double press.
- `size` or `shape`: turns the key into a key group over several places.

Write one member per line with two spaces of indent, so the designer can read and move the parts. Your own functions, constants and variables go above or below `key({ … })`. Variables keep their value while the key runs.

# Options

Options are everything that may differ from key to key. The first argument is the name in the editor, the last one the value a new key starts with.

- `text('Label', 'CPU')`: a text.
- `number('Scale up to', 100)`: a number. `null` means empty.
- `color('Color', '#FF6B5E')`: a color.
- `check('Sound on', true)`: a checkbox.
- `choice('Direction', ['left', 'right'], 'left')`: a choice.
- `range('Step', 2, 2, 20, 2, ' %')`: a slider with value, minimum, maximum, step and unit.
- `measure('Reading', 'cpu.load')`: a sensor to pick.
- `place('Place', '')`: a place that is found while typing, for `weather(o.place)`. The weather comes from Open-Meteo.com.
- `limits('Sensors', 'cpu.temp 90')`: any number of sensors, each with a limit. `exceeded(o.limits)` returns those above it, each with `id`, `name`, `value`, `unit` and `limit`.
- When the name of an option starts with that of a switch and `_`, such as `days_xmas` with `days`, the key only shows it while the switch is on.
- `picture('Picture', 'discord')`: a picture from your pictures.
- `variant('Look', ['Pink', 'Blue'], 0)`: one of several looks, picked as pictures. As `design: variant('Design', ['Plain', 'Round'], 0)` in first place your key has several designs like the built-in ones.

Some names have a fixed meaning: `label` is the small caption (up to about 10 characters looks good), `color` the color, `unit` the unit, `decimals` the decimal places, `min` and `max` the ends of graphs and bars, `warn` makes the key blink red above this value and `text` is the big text of a key without data. Options named `min` or `max` get an "Automatic" switch on every key.

# Reading data

```js
data: { every: 5, read: o => sensor('gpu.temp') },
```

`read(o)` runs every `every` seconds (at least 0.5) and returns a number, a text or an object like `{ value, unit }`. You get the value in `draw` as `value`. `every` may also stand directly in `key({ … })`; then sensors in `draw` are only read that often too, which spares the PC.

What you can use in `read`:

- `sensor('cpu.load')`: a reading of your PC, or `null` if there is none. You find the names when you add a `measure(…)` option, or in the catalog under Sensors.
- `sensor('ping:example.com')`: how long an answer from this address takes, in ms. After `ping:` comes a website or an IP address. It is `null` when there is no answer.
- `web('https://…')`: reads an address. JSON comes back as an object, `web.text(…)` gives plain text.
- `file('C:\\path\\file.json')`: reads a file. `*` and `?` are allowed in the file name, the newest match counts. `file.text(…)` gives plain text.
- `program('command')`: runs a program and reads what it prints. For shell commands put `cmd /c …` or `powershell -NoProfile -Command …` in front. `program.text(…)` gives plain text.
- `time()`: the time now, written as in the settings. `time('seconds')` also has seconds, `time('date')` is the date and `time('day')` the date without the year. .NET formats such as `dddd` work too.
- `user`: `name` and `birthday` from the settings, both can be empty.
- `pc`: what your PC is doing right now, see below.

You don't need `await`. Ask the web at most once a minute unless it has to be faster.

# Drawing

```js
draw(g, o, value) {
  g.rect(0, 0, 72, 72, '#15173A');
  g.text(o.label, 36, 11, 10, '#FFFFFF', 'center', 64, 'narrow');
},
```

A key is 72 by 72 units, (0, 0) is the top left. Write only the parameters you need: `draw(g, o, value, t, dt, pc)`. If the function has `t`, it is called about ten times a second (for movement), otherwise only when something changes.

The designer can read and move these calls when each stands on its own line with plain numbers:

- `g.text(text, x, y, size, color, align, width, font, edge)`: text, centered on `y`. `align` is center, left or right. It gets smaller when it is wider than `width` (0 means any). `font` is round, narrow or tech, `edge` a black outline.
- `g.value(value, unit, x, y, size, color, align, font, edge)`: a number with its unit. Without a value it shows `--`.
- `g.graph(value, x, y, w, h, color, fill, max, min)`: the history of the value. `fill` goes from 0 to 1.
- `g.bar(value, x, y, w, h, color, max, way, min)`: a bar, `way` is right or up.
- `g.ring(value, x, y, r, color, width, max, min)`: a gauge.
- `g.rect(x, y, w, h, color, round)`, `g.ellipse(x, y, rx, ry, color)`, `g.image(name, x, y, w, h)`.

A `g.rect(0, 0, 72, 72, …)` at the very start is the background. What comes later in the code lies on top. For `max` and `min` you may write `'auto'`; the key then learns its limits by itself.

For everything else `g` also has:

- `line(points, color, width)` and `curve(points, color, width)`: lines, straight or round. `points` is `[x1, y1, x2, y2, …]`.
- `shape(points, color)` and `blob(points, color)`: filled shapes, with corners or round.
- `arc(x, y, rx, ry, from, to, color, width)`: an arc in degrees, clockwise from the right.
- `fade(x, y, w, h, top, bottom)`: a gradient from top to bottom.
- `push(x, y, turn, sx, sy)` moves, turns and scales everything until `pop()`. `clip(x, y, w, h)` limits painting until the next `pop()`.

Colors are `#RRGGBB`, or with see-through `#RRGGBBAA`. There is also:

- `ink(color)`: black or white, whichever is readable on the color.
- `soft(color)` and `dim(color)`: a friendlier and a darker version.
- `over(value, 80, '#FF6B5E', '#FFFFFF')`: the first color above the limit, else the second. Nest them for several steps, the highest outside.

Text smaller than 9 cannot be read on the deck.

# Key groups

```js
size: [2, 1],
```

`size: [w, h]` makes the key as wide and high as several places, for example `[2, 1]` for two side by side. For other forms write `shape` with one line per row: `#` is a place, `.` none, such as `shape: ['##', '#.']` for an L.

The area is then `w * 72` by `h * 72`, also as `g.width` and `g.height`. Between the keys there is a gap that is not shown: text at x = 72 of a 2 x 1 group would be cut in two. Graphs and bars may run across the gap.

# Press, hold, double press

```js
press: open('spotify:'),
hold: [page('default'), wait(0.5), volume('mute')],
double(o, value) { if (value > 50) open('taskmgr.exe'); },
```

One action, a list that runs one after the other, or a function that decides. Use a plain list when it is enough; then the steps can also be changed without code.

- `open(x)`: a program, file or website. `%APPDATA%` and the like work.
- `request(address, { method, headers, body })`: calls an address in the background. An object as `body` goes out as JSON.
- `keys('Ctrl+Shift+M')`: sends a key combination.
- `page('id')`: changes the page. Also `'@back'`, `'@next'` and `'@previous'`.
- `discord('mute')` or `'deafen'` (only presses a hotkey, F13 or F14, or the one in the second value), `media('play')`, `'next'` or `'previous'`.
- `volume('mute')`, `'+5'`, `'-5'` or a number from 0 to 100.
- `wait(seconds)`: waits.
- `run('actName', { … })`: an own action with values for its options.

# Own actions

```js
action({
  name: 'Gaming',
  options: { level: number('Volume', 60) },
  run: o => [
    open('discord:'),
    wait(2),
    volume(o.level),
  ],
});
```

You can put an own action on any key like the built-in ones. `run` is a list or a function. `memory` is an object the action keeps until the app ends, for example to switch back and forth: `memory.on = !memory.on;`. All keys with this action share it. Sources like `web()` or `sensor()` work here too; the action waits for the answer.

# What the PC tells you

`pc` is there in `read`, in `draw` (as the last parameter) and in actions:

- `locked`, `asleep`, `idle` (seconds without input), `uptime` (seconds since start).
- `app` (program in front, lower case without .exe), `fullscreen`, `activity` (game, video, music, read, write, code, create, chat, web or other), `open` (that for all open windows).
- `playing`, `sound` (how loud right now, 0 to 1), `volume` (percent), `silent`.
- `muted` and `deafened` (Discord), `talking` (a chat program or browser uses the microphone).
- `cpu`, `gpu`, `ram` (percent), `down`, `up` (Mbit), `ping` (ms).
- `hour`, `minute`, `day` (0 is Sunday).

# Keys that know each other

Every key runs on its own. This is how they talk:

- `touch(o, value)`: the key's own reaction to a press, such as a jump.
- `leave(o, value, on)`: called with `on` true when you drag the key off the deck in the editor, and with false when it comes back.
- `me`: `key` (its place), `look` (the number of its `variant`) and `friends`, the other keys of the page with `hear`, each with `key`, `name`, `look`, `dx` and `dy` (places to the right and down).
- `tell(what, key)`: sends a short text to all friends, `key` is optional.
- `hear(what, from, toMe)`: arrives at the others a moment later. A press of a key without own reaction arrives as `press discord mute`, for example.

The buddies understand, among others, heart, giggle, spin, squash, boo, kiss, melt, dizzy, wake, wave, cheer, ola and `ball 1`.

# Patterns you use again and again

A clock:

```js
key({
  name: 'Clock',
  draw(g) {
    g.rect(0, 0, 72, 72, '#15173A');
    g.text(time(), 36, 38, 26, '#FFFFFF', 'center', 66, 'narrow');
  },
});
```

A value that turns red when it is too high:

```js
g.value(value, '°C', 36, 40, 28, over(value, 80, '#FF6B5E', '#FFFFFF'), 'center');
```

Something from the web, once a minute:

```js
data: { every: 60, read: () => web('https://api.example.com/weather').temp },
```

A switch that remembers whether it is on:

```js
let on = false;
key({
  name: 'Toggle',
  press(o) { on = !on; volume(on ? 'mute' : 50); },
  draw(g) { g.rect(0, 0, 72, 72, on ? '#4FD08A' : '#48425E'); },
});
```

Movement with the time `t`:

```js
draw(g, o, value, t) {
  g.ellipse(36 + Math.sin(t * 2) * 20, 36, 8, 8, '#FFD84D');
},
```

# Good to know

- Code that deletes or changes something only runs if you write it that way yourself.
- A mistake in the code breaks nothing: the preview keeps showing the last version that worked, and the line with the mistake is marked.
- Keep `draw` small; a few hundred calls per picture are plenty.
- Keys that come with the app can't be changed directly. When you edit one, you get your own copy.
