namespace DeckApp;

/// <summary>Tells short, long and double presses apart. A key without long and double press reacts at once. Each key counts for itself, so several can be down at once.</summary>
/// <param name="run">Gets the number of the key and "press", "hold" or "double".</param>
sealed class Gestures(Action<int, string> run)
{
    const int HoldMs = 500, DoubleMs = 280;
    readonly Lock _lock = new();
    readonly Dictionary<int, (bool Doubles, CancellationTokenSource Timer)> _down = [];
    readonly Dictionary<int, CancellationTokenSource> _waiting = [];

    public void Press(int number, bool holds, bool doubles)
    {
        if (!holds && !doubles) { run(number, "press"); return; }
        lock (_lock)
        {
            if (_down.Remove(number, out var old)) old.Timer.Cancel();
            var timer = new CancellationTokenSource();
            _down[number] = (doubles, timer);
            if (holds) After(HoldMs, timer, () => { _down.Remove(number); run(number, "hold"); });
        }
    }

    public void Release(int number)
    {
        lock (_lock)
        {
            if (!_down.Remove(number, out var down)) return; // ran at once or as a long press
            down.Timer.Cancel();
            if (_waiting.Remove(number, out var first))
            {
                first.Cancel();
                run(number, "double");
            }
            else if (!down.Doubles) run(number, "press");
            else
            {
                var timer = _waiting[number] = new CancellationTokenSource();
                After(DoubleMs, timer, () => { _waiting.Remove(number); run(number, "press"); });
            }
        }
    }

    void After(int ms, CancellationTokenSource timer, Action action) => Task.Delay(ms, timer.Token).ContinueWith(_ =>
    {
        lock (_lock) if (!timer.IsCancellationRequested) action();
    }, TaskContinuationOptions.OnlyOnRanToCompletion);
}
