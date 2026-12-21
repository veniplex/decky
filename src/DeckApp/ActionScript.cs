using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Jint;
using Jint.Native.Object;

namespace DeckApp;

/// <summary>The code of an own action. It calls action({ name, options, run }), see ai-guide.md. run only says which steps come, Actions does them.</summary>
sealed class ActionScript : Canvas
{
    sealed record Definition(string Name, Dictionary<string, JsonElement> Options);
    sealed record Outcome(List<Step> Steps, JsonElement Memory);

    /// <summary>What an action would do. Reads: a source it asks first. What comes after that is only known when it really runs.</summary>
    public sealed record Plan(string Name, List<Step> Steps, Step? Reads, KeyRunner.Problem? Problem);

    /// <summary>The code waits for a source.</summary>
    sealed class Missing(string kind, string place) : Exception("…")
    {
        public (string Kind, string Place) Wanted => (kind, place);
    }

    const string Prelude = "(() => { let made, o = {}, queue = [];" + KeyScript.Helpers + """
          Object.assign(globalThis, common, {
            action: parts => { if (made) throw new Error(_say('twice', '')); if (!parts || typeof parts !== 'object') throw new Error(_say('none', '')); made = parts; },
            pc: {}, memory: {},
          });
          return {
            describe: own => {
              if (!made) throw new Error(_say('none', ''));
              own = own ? JSON.parse(own) : {};
              for (const [name, x] of Object.entries(made.options || {})) { if (!x || !x.kind) throw new Error(_say('option', name)); o[name] = name in own ? fit(x, own[name]) : x.value; }
              if (made.run === undefined) throw new Error(_say('run', ''));
              return JSON.stringify({ name: String(made.name || ''), options: o });
            },
            run: () => {
              let x = made.run;
              queue = [];
              if (typeof x === 'function') { x = made.run(o); if (queue.length) x = queue; }
              return JSON.stringify({ steps: steps(x), memory: memory ?? {} });
            },
            sofar: () => JSON.stringify(steps(queue)),
          };
        })()
        """;

    readonly ObjectInstance _inside;
    readonly Dictionary<(string, string), string> _answers;
    Missing? _missing;
    readonly Definition _made;

    /// <param name="options">The values of the key, as JSON.</param>
    ActionScript(string code, string options, string memory, SceneState pc, Sensors sensors, Dictionary<(string, string), string> answers) : base(code, sensors, null)
    {
        _answers = answers;
        Add("say", (string what, string name) => what switch
        {
            "twice" => T("action({ … }) darf nur einmal vorkommen."),
            "option" => T("„{0}“ ist keine Option. Möglich sind text, number, color, check, choice, range, variant, measure, picture, icon, path, folder, place und limits.", name),
            "run" => T("Es fehlt run: was die Aktion macht."),
            _ => T("Es fehlt action({ … })."),
        });
        Add("get", (string kind, string place) => _answers.TryGetValue((kind, place), out var text) ? text : throw (_missing ??= new Missing(kind, place)));
        Add("hours", (string time) => Clock.Text(time));
        Add("time", (string format, double seconds) => Clock.Text(format, seconds));
        try
        {
            _inside = (ObjectInstance)Engine.Evaluate(Prelude);
            Engine.SetValue("pc", FromJson(JsonSerializer.Serialize(pc, Json)));
            Engine.SetValue("memory", FromJson(memory));
            Start();
            _made = JsonSerializer.Deserialize<Definition>(Ask("describe", options), Json)!;
        }
        catch { Dispose(); throw; }
    }

    string Ask(string what, params object[] with)
    {
        string text = "";
        Guard(() => text = Engine.Invoke(_inside.Get(what), with).ToString());
        return text;
    }

    /// <summary>Finds out the steps. Sources are read one after the other, each once: the code starts again with every answer.</summary>
    /// <returns>The steps and what the action remembers for the next time.</returns>
    public static async Task<(List<Step> Steps, string Memory)> Steps(string code, string options, string memory, SceneState pc, Sensors sensors)
    {
        var answers = new Dictionary<(string, string), string>();
        for (int i = 0; i < 20; i++)
        {
            using var script = new ActionScript(code, options, memory, pc, sensors, answers);
            try
            {
                var outcome = JsonSerializer.Deserialize<Outcome>(script.Ask("run"), Json)!;
                if (script._missing == null) return (outcome.Steps, outcome.Memory.GetRawText());
            }
            catch (ScriptException) when (script._missing != null) { }
            var source = script._missing!.Wanted;
            answers[source] = await Sources.Read(source.Kind, source.Place);
        }
        throw new InvalidDataException(T("Die Aktion fragt zu viel nacheinander ab."));
    }

    /// <summary>Finds out the steps without doing anything or reading anything.</summary>
    public static Plan Try(string code, string options, string memory, SceneState pc, Sensors sensors)
    {
        try
        {
            using var script = new ActionScript(code, options, memory, pc, sensors, []);
            List<Step> steps;
            try { steps = JsonSerializer.Deserialize<Outcome>(script.Ask("run"), Json)!.Steps; }
            catch (ScriptException) when (script._missing != null) { steps = []; }
            if (script._missing is not { } missing)
            {
                foreach (var step in steps) Actions.Check(step);
                return new(script._made.Name, steps, null, null);
            }
            var sofar = JsonSerializer.Deserialize<List<Step>>(script.Ask("sofar"), Json)!;
            return new(script._made.Name, sofar, new Step { Do = missing.Wanted.Kind.Replace("Text", ""), With = missing.Wanted.Place }, null);
        }
        catch (ScriptException e) { return new("", [], null, new(e.Message, e.Line)); }
    }

    /// <summary>Throws when the code cannot work or the options do not fit.</summary>
    public static Plan Check(string code, IEnumerable<string> options, Sensors sensors)
    {
        var plan = Try(code, "", "{}", Scene.Situations[0], sensors);
        if (plan.Problem is { } problem) throw new ScriptException(problem.Text, problem.Line);
        if (plan.Name.Trim() == "") throw new ScriptException(T("Die Aktion braucht einen Namen (name)."), 0);
        using var script = new ActionScript(code, "", "{}", Scene.Situations[0], sensors, []);
        if (options.FirstOrDefault(o => !script._made.Options.ContainsKey(o)) is { } lost) throw new InvalidDataException($"the action has no option '{lost}', only {string.Join(", ", script._made.Options.Keys)}");
        return plan;
    }
}
