# So ist eine Taste aufgebaut

Jede Taste ist ein Stück JavaScript, das einmal `key({ … })` aufruft. Darin steht, was die Taste zeigt, was man auf jeder Taste einstellen kann und was beim Drücken passiert. Nur `name` ist Pflicht, alles andere lässt du weg, wenn du es nicht brauchst.

```js
key({
  name: 'CPU-Last',
  options: {
    label: text('Beschriftung', 'CPU'),
    color: color('Farbe', '#FF6B5E'),
    max: number('Skala bis', 100),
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

Die Teile im Überblick:

- `name`: so heißt die Taste im Katalog.
- `options`: Werte, die du auf jeder Taste einzeln setzen kannst. Im Code heißen sie `o`.
- `data`: woher der Wert kommt und wie oft er neu gelesen wird. Im Code heißt er `value`.
- `draw`: wie die Taste aussieht.
- `press`, `hold`, `double`: was beim Drücken, Halten und Doppeldrücken passiert.
- `size` oder `shape`: macht aus der Taste eine Tastengruppe über mehrere Plätze.

Schreib ein Mitglied pro Zeile mit zwei Leerzeichen Einzug, dann kann der Designer die Teile lesen und verschieben. Eigene Funktionen, Konstanten und Variablen stehen über oder unter `key({ … })`. Variablen behalten ihren Wert, solange die Taste läuft.

# Optionen

Optionen sind alles, was auf jeder Taste anders sein darf. Das erste Argument ist der Name im Editor, das letzte der Wert, mit dem eine neue Taste startet.

- `text('Beschriftung', 'CPU')`: ein Text.
- `number('Skala bis', 100)`: eine Zahl. `null` heißt leer.
- `color('Farbe', '#FF6B5E')`: eine Farbe.
- `check('Ton an', true)`: ein Häkchen.
- `choice('Richtung', ['links', 'rechts'], 'links')`: eine Auswahl.
- `range('Schritt', 2, 2, 20, 2, ' %')`: ein Schieber mit Wert, Minimum, Maximum, Schrittweite und Einheit.
- `measure('Messwert', 'cpu.load')`: ein Sensor zum Aussuchen.
- `place('Ort', '')`: ein Ort, den man beim Tippen findet, für `weather(o.place)`. Das Wetter kommt von Open-Meteo.com.
- `limits('Messwerte', 'cpu.temp 90')`: beliebig viele Messwerte mit je einer Grenze. `exceeded(o.limits)` gibt die zurück, die darüber liegen, jeden mit `id`, `name`, `value`, `unit` und `limit`.
- Beginnt der Name einer Option mit dem eines Schalters und `_`, zum Beispiel `days_xmas` bei `days`, zeigt die Taste sie nur, wenn der Schalter an ist.
- `picture('Bild', 'discord')`: ein Bild aus deiner Bildersammlung.
- `variant('Look', ['Rosa', 'Blau'], 0)`: einer von mehreren Looks, als Bilder zur Auswahl. Als `design: variant('Design', ['Schlicht', 'Rund'], 0)` an erster Stelle hat deine Taste mehrere Designs wie die eingebauten.

Ein paar Namen haben eine feste Bedeutung: `label` ist die kleine Beschriftung (bis etwa 10 Zeichen sieht gut aus), `color` die Farbe, `unit` die Einheit, `decimals` die Nachkommastellen, `min` und `max` die Enden von Verlauf und Balken, `warn` lässt die Taste über diesem Wert rot blinken und `text` ist der große Text einer Taste ohne Daten. Optionen mit dem Namen `min` oder `max` bekommen auf jeder Taste einen Schalter „Automatisch“.

# Daten lesen

```js
data: { every: 5, read: o => sensor('gpu.temp') },
```

`read(o)` läuft alle `every` Sekunden (mindestens 0,5) und gibt eine Zahl, einen Text oder ein Objekt wie `{ value, unit }` zurück. Den Wert bekommst du in `draw` als `value`. `every` darf auch direkt in `key({ … })` stehen, dann werden auch Sensoren in `draw` nur so oft gelesen. Das schont den PC.

Was du in `read` benutzen kannst:

- `sensor('cpu.load')`: ein Messwert deines PCs, oder `null`, wenn es ihn nicht gibt. Die Namen findest du, wenn du eine Option `measure(…)` anlegst oder im Katalog unter Messwerte.
- `sensor('ping:heise.de')`: wie lange eine Antwort von dieser Adresse braucht, in ms. Nach `ping:` steht eine Webseite oder IP-Adresse. Antwortet sie nicht, kommt `null`.
- `web('https://…')`: liest eine Adresse. JSON kommt als Objekt zurück, `web.text(…)` gibt reinen Text.
- `file('C:\\Pfad\\datei.json')`: liest eine Datei. `*` und `?` sind im Dateinamen erlaubt, die neueste passende zählt. `file.text(…)` gibt reinen Text.
- `program('befehl')`: startet ein Programm und liest, was es ausgibt. Für Shell-Befehle `cmd /c …` oder `powershell -NoProfile -Command …` davor schreiben. `program.text(…)` gibt reinen Text.
- `time()`: die Uhrzeit jetzt, so geschrieben wie in den Einstellungen. `time('seconds')` hat auch Sekunden, `time('date')` ist das Datum und `time('day')` das Datum ohne Jahr. .NET-Formate wie `dddd` gehen auch.
- `user`: `name` und `birthday` aus den Einstellungen, beides kann leer sein.
- `pc`: was dein PC gerade macht, siehe weiter unten.

Du brauchst kein `await`. Frag das Web höchstens einmal pro Minute ab, wenn es nicht schneller sein muss.

# Zeichnen

```js
draw(g, o, value) {
  g.rect(0, 0, 72, 72, '#15173A');
  g.text(o.label, 36, 11, 10, '#FFFFFF', 'center', 64, 'narrow');
},
```

Eine Taste ist 72 mal 72 Einheiten groß, (0, 0) ist oben links. Schreib nur die Parameter, die du brauchst: `draw(g, o, value, t, dt, pc)`. Hat die Funktion `t`, wird sie etwa zehnmal pro Sekunde aufgerufen (für Bewegung), sonst nur, wenn sich etwas ändert.

Diese Aufrufe kann der Designer lesen und verschieben, wenn jeder auf einer eigenen Zeile mit einfachen Zahlen steht:

- `g.text(text, x, y, size, color, align, width, font, edge)`: Text, mittig auf `y`. `align` ist center, left oder right. Er wird kleiner, wenn er breiter als `width` ist (0 heißt egal). `font` ist round, narrow oder tech, `edge` ein schwarzer Rand.
- `g.value(value, unit, x, y, size, color, align, font, edge)`: eine Zahl mit Einheit. Ohne Wert steht `--` da.
- `g.graph(value, x, y, w, h, color, fill, max, min)`: der Verlauf des Werts. `fill` geht von 0 bis 1.
- `g.bar(value, x, y, w, h, color, max, way, min)`: ein Balken, `way` ist right oder up.
- `g.ring(value, x, y, r, color, width, max, min)`: ein Tacho.
- `g.rect(x, y, w, h, color, round)`, `g.ellipse(x, y, rx, ry, color)`, `g.image(name, x, y, w, h)`.

Ein `g.rect(0, 0, 72, 72, …)` ganz am Anfang ist der Hintergrund. Was weiter unten im Code steht, liegt oben. Bei `max` und `min` darfst du `'auto'` schreiben, dann lernt die Taste ihre Grenzen selbst.

Für alles andere hat `g` noch:

- `line(points, color, width)` und `curve(points, color, width)`: Linien, gerade oder rund. `points` ist `[x1, y1, x2, y2, …]`.
- `shape(points, color)` und `blob(points, color)`: gefüllte Formen, eckig oder rund.
- `arc(x, y, rx, ry, from, to, color, width)`: ein Bogen in Grad, im Uhrzeigersinn von rechts.
- `fade(x, y, w, h, top, bottom)`: ein Farbverlauf von oben nach unten.
- `push(x, y, turn, sx, sy)` verschiebt, dreht und skaliert alles bis `pop()`. `clip(x, y, w, h)` begrenzt das Malen bis zum nächsten `pop()`.

Farben sind `#RRGGBB` oder mit Durchsicht `#RRGGBBAA`. Dazu gibt es:

- `ink(farbe)`: Schwarz oder Weiß, je nachdem was auf der Farbe lesbar ist.
- `soft(farbe)` und `dim(farbe)`: eine freundlichere und eine dunklere Fassung.
- `over(value, 80, '#FF6B5E', '#FFFFFF')`: die erste Farbe über der Grenze, sonst die zweite. Für mehrere Stufen ineinander schachteln, die höchste außen.

Text kleiner als 9 kann man auf dem Deck nicht mehr lesen.

# Tastengruppen

```js
size: [2, 1],
```

`size: [w, h]` macht die Taste so breit und hoch wie mehrere Plätze, zum Beispiel `[2, 1]` für zwei nebeneinander. Für andere Formen schreibst du `shape` mit einer Zeile pro Reihe: `#` ist ein Platz, `.` keiner, etwa `shape: ['##', '#.']` für ein L.

Die Fläche ist dann `w * 72` mal `h * 72` groß, auch als `g.width` und `g.height`. Zwischen den Tasten ist eine Lücke, die nicht gezeigt wird: Text bei x = 72 einer 2 x 1 Gruppe wäre zerschnitten. Verläufe und Balken dürfen über die Lücke laufen.

# Drücken, Halten, Doppeldrücken

```js
press: open('spotify:'),
hold: [page('default'), wait(0.5), volume('mute')],
double(o, value) { if (value > 50) open('taskmgr.exe'); },
```

Eine Aktion, eine Liste, die nacheinander läuft, oder eine Funktion, die entscheidet. Nimm eine einfache Liste, wenn es reicht, dann kann man die Schritte auch ohne Code ändern.

- `open(x)`: Programm, Datei oder Webseite. `%APPDATA%` und Co. gehen.
- `request(adresse, { method, headers, body })`: ruft eine Adresse im Hintergrund auf. Ein Objekt als `body` geht als JSON raus.
- `keys('Ctrl+Shift+M')`: sendet eine Tastenkombination.
- `page('id')`: wechselt die Seite. Auch `'@back'`, `'@next'` und `'@previous'`.
- `discord('mute')` oder `'deafen'` (drückt nur einen Hotkey, F13 oder F14, oder den im zweiten Wert), `media('play')`, `'next'` oder `'previous'`.
- `volume('mute')`, `'+5'`, `'-5'` oder eine Zahl von 0 bis 100.
- `wait(sekunden)`: wartet.
- `run('actName', { … })`: eine eigene Aktion mit Werten für ihre Optionen.

# Eigene Aktionen

```js
action({
  name: 'Zocken',
  options: { level: number('Lautstärke', 60) },
  run: o => [
    open('discord:'),
    wait(2),
    volume(o.level),
  ],
});
```

Eine eigene Aktion kannst du auf jede Taste legen wie die eingebauten. `run` ist eine Liste oder eine Funktion. `memory` ist ein Objekt, das die Aktion behält, bis die App endet, zum Beispiel zum Umschalten: `memory.on = !memory.on;`. Alle Tasten mit dieser Aktion teilen es. Quellen wie `web()` oder `sensor()` gehen auch hier, die Aktion wartet auf die Antwort.

# Was der PC verrät

`pc` gibt es in `read`, in `draw` (als letzten Parameter) und in Aktionen:

- `locked`, `asleep`, `idle` (Sekunden ohne Eingabe), `uptime` (Sekunden seit dem Start).
- `app` (Programm im Vordergrund, klein und ohne .exe), `fullscreen`, `activity` (game, video, music, read, write, code, create, chat, web oder other), `open` (das für alle offenen Fenster).
- `playing`, `sound` (wie laut gerade, 0 bis 1), `volume` (Prozent), `silent`.
- `muted` und `deafened` (Discord), `talking` (ein Chatprogramm oder Browser benutzt das Mikrofon).
- `cpu`, `gpu`, `ram` (Prozent), `down`, `up` (Mbit), `ping` (ms).
- `hour`, `minute`, `day` (0 ist Sonntag).

# Tasten, die sich kennen

Jede Taste läuft für sich. So reden sie miteinander:

- `touch(o, value)`: die eigene Reaktion auf einen Druck, zum Beispiel ein Sprung.
- `leave(o, value, on)`: wird mit `on` true aufgerufen, wenn du die Taste im Editor vom Deck ziehst, und mit false, wenn sie zurückkommt.
- `me`: `key` (der Platz), `look` (die Nummer ihrer `variant`) und `friends`, die anderen Tasten der Seite mit `hear`, jede mit `key`, `name`, `look`, `dx` und `dy` (Plätze nach rechts und unten).
- `tell(was, key)`: schickt einen kurzen Text an alle Freunde, `key` ist optional.
- `hear(was, from, toMe)`: kommt bei den anderen kurz danach an. Ein Druck auf eine Taste ohne eigene Reaktion kommt zum Beispiel als `press discord mute` an.

Die Buddies verstehen unter anderem heart, giggle, spin, squash, boo, kiss, melt, dizzy, wake, wave, cheer, ola und `ball 1`.

# Muster, die oft vorkommen

Eine Uhr:

```js
key({
  name: 'Uhr',
  draw(g) {
    g.rect(0, 0, 72, 72, '#15173A');
    g.text(time(), 36, 38, 26, '#FFFFFF', 'center', 66, 'narrow');
  },
});
```

Ein Wert, der rot wird, wenn er zu hoch ist:

```js
g.value(value, '°C', 36, 40, 28, over(value, 80, '#FF6B5E', '#FFFFFF'), 'center');
```

Etwas aus dem Web, einmal pro Minute:

```js
data: { every: 60, read: () => web('https://api.example.com/wetter').temp },
```

Ein Schalter, der sich merkt, ob er an ist:

```js
let on = false;
key({
  name: 'Umschalter',
  press(o) { on = !on; volume(on ? 'mute' : 50); },
  draw(g) { g.rect(0, 0, 72, 72, on ? '#4FD08A' : '#48425E'); },
});
```

Eine Bewegung mit der Zeit `t`:

```js
draw(g, o, value, t) {
  g.ellipse(36 + Math.sin(t * 2) * 20, 36, 8, 8, '#FFD84D');
},
```

# Gut zu wissen

- Code, der etwas löscht oder ändert, läuft nur, wenn du ihn selbst so schreibst.
- Ein Fehler im Code bricht nichts: die Vorschau zeigt so lange die letzte Fassung, die ging, und die Zeile mit dem Fehler ist markiert.
- Halte `draw` klein, ein paar hundert Aufrufe pro Bild sind genug.
- Mitgelieferte Tasten kannst du nicht direkt ändern. Wenn du eine bearbeitest, entsteht deine eigene Kopie.
