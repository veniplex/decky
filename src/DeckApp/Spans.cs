namespace DeckApp;

/// <summary>The pictures of the keys of a page in one round. A block over several keys is painted once and cut into its keys.</summary>
sealed class Spans(KeyRunner keys, Renderer renderer, Config config, Page page, SceneState pc, double? step = null) : IDisposable
{
    public readonly Dictionary<int, (int Anchor, int X, int Y)> Cover = keys.CoverOf(page);
    readonly Dictionary<int, Face> _faces = [];
    readonly Dictionary<(int, int, bool), Bitmap> _whole = [];

    /// <summary>The key that a press on this key belongs to.</summary>
    public int AnchorOf(int number) => Cover.TryGetValue(number, out var cover) ? cover.Anchor : number;
    /// <summary>A key shows something: its own block or a part of a larger one.</summary>
    public bool Full(int number) => Cover.ContainsKey(number) || page.Keys.ContainsKey(number);
    public bool Moves(int number) => Full(number) && keys.Moves(page, AnchorOf(number));

    /// <summary>The face of a key, painted only once per round.</summary>
    public Face FaceOf(int number)
    {
        number = AnchorOf(number);
        if (!_faces.TryGetValue(number, out var face)) _faces[number] = face = keys.FaceOf(config, page, number, pc, step);
        return face;
    }

    /// <summary>The field of a dial or the info bar.</summary>
    /// <summary>Whether a dial was just used. Then its field shows the value, even where an image lies over the whole strip.</summary>
    public Func<int, bool>? Used;
    public Bitmap DrawField(int number, bool alert, float scale) => page.Strip is { Length: > 0 } image && DeckModel.IsDial(number) && !(Full(number) && Used?.Invoke(number) == true)
        ? renderer.DrawStrip(image, number - DeckModel.FirstDial, Math.Max(1, keys.Model.Dials), scale)
        : renderer.DrawField(FaceOf(number), alert, DeckModel.FieldOf(number), scale);

    public Bitmap Draw(int number, bool alert, int size)
    {
        if (!Cover.TryGetValue(number, out var cover)) return renderer.Draw(FaceOf(number), alert, size);
        var key = (cover.Anchor, size, alert);
        if (!_whole.TryGetValue(key, out var whole)) _whole[key] = whole = renderer.Draw(FaceOf(cover.Anchor), alert, size);
        return Renderer.Cut(whole, cover.X, cover.Y, size);
    }

    public void Dispose()
    {
        foreach (var whole in _whole.Values) whole.Dispose();
        _whole.Clear();
    }
}
