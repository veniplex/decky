using System.Drawing;

namespace DeckApp;

enum DeckProtocol
{
    /// <summary>The very first Stream Deck. Not documented by Elgato, taken from the open libraries.</summary>
    First,
    /// <summary>https://docs.elgato.com/streamdeck/hid/mini</summary>
    Mini,
    /// <summary>https://docs.elgato.com/streamdeck/hid/general</summary>
    Current,
}

/// <summary>What a kind of Stream Deck has and how it wants its pictures.</summary>
/// <param name="KeySize">Pixels of a key on each side, 0 for keys without a display.</param>
/// <param name="Turn">How a picture has to be turned, because the displays are built in differently.</param>
/// <param name="Strip">Pixels of the display that is not a key: the touch strip or the info bar.</param>
/// <param name="TouchKeys">Touch points that only have a color. They are reported like keys after the last one.</param>
/// <param name="Fps">Pictures a second for moving keys, on the deck and in the editor alike.</param>
sealed record DeckModel(string Name, int Columns, int Rows, int KeySize = 72, DeckProtocol Protocol = DeckProtocol.Current, RotateFlipType Turn = RotateFlipType.Rotate180FlipNone,
    int Dials = 0, Size Strip = default, int TouchKeys = 0, int Fps = 10)
{
    public int Keys => Columns * Rows;
    public bool Shows => KeySize > 0;

    // Everything a page can hold has a number: the keys from 1 on, the dials with their part of the touch strip, the info bar and the touch points.
    public const int FirstDial = 101, Bar = 201, FirstTouch = 211;
    public static bool IsPlace(int number) => number is >= 1 and <= 36 or >= FirstDial and < FirstDial + 6 or Bar or FirstTouch or FirstTouch + 1;
    public static bool IsDial(int number) => number is >= FirstDial and < Bar;
    public bool HasBar => Dials == 0 && Strip.Width > 0;
    /// <summary>The places with a picture of their own.</summary>
    public IEnumerable<int> Pictures => [.. Enumerable.Range(1, Keys), .. Enumerable.Range(FirstDial, Dials), .. HasBar ? [Bar] : Array.Empty<int>()];
    /// <summary>The highest number of a picture, for lists of them.</summary>
    public int Last => HasBar ? Bar : Dials > 0 ? FirstDial + Dials - 1 : Keys;
    public bool Has(int number) => number >= 1 && number <= Keys || IsDial(number) && number < FirstDial + Dials || number == Bar && HasBar || number >= FirstTouch && number < FirstTouch + TouchKeys;
    /// <summary>The size of a place that is wider than a key, in pixels of the deck, which are also the units its code draws in.</summary>
    public static Size FieldOf(int number) => number == Bar ? new(248, 58) : new(200, 100);

    /// <summary>The deck in words, for an AI.</summary>
    public string Describe()
    {
        var text = $"a {Name} with {Keys} {(Shows ? "keys" : "pedals without a display")} ({Columns} columns, {Rows} {(Rows == 1 ? "row" : "rows")}, numbered 1 to {Keys} from the top left, row by row)";
        if (Dials > 0) text += $" and {Dials} dials, numbered {FirstDial} to {FirstDial + Dials - 1}, each with its own field on the touch strip above it";
        if (HasBar) text += $", an info bar with the number {Bar} and two touch points, numbered {FirstTouch} (left) and {FirstTouch + 1} (right), which have a color and an action";
        return text;
    }
    /// <summary>What the app works with until it has seen a deck.</summary>
    public static DeckModel Usual => Mk2;

    static readonly DeckModel
        Classic = new("Stream Deck", 5, 3), Mk2 = new("Stream Deck MK.2", 5, 3),
        Mini = new("Stream Deck Mini", 3, 2, 80, DeckProtocol.Mini, RotateFlipType.Rotate90FlipX),
        Xl = new("Stream Deck XL", 8, 4, 96);

    /// <summary>The known models by their USB product id.</summary>
    public static readonly Dictionary<int, DeckModel> All = new()
    {
        [0x0060] = Classic with { Protocol = DeckProtocol.First }, [0x006d] = Classic,
        [0x0080] = Mk2, [0x00a5] = Mk2, [0x00b9] = Mk2 with { Name = "Stream Deck Module 15" }, [0x00e4] = Mk2 with { Name = "Stream Deck Module 15" },
        [0x0063] = Mini, [0x0090] = Mini, [0x00b3] = Mini, [0x00b8] = Mini with { Name = "Stream Deck Module 6" },
        [0x006c] = Xl, [0x008f] = Xl, [0x00ba] = Xl with { Name = "Stream Deck Module 32" },
        [0x009a] = new("Stream Deck Neo", 4, 2, 96, Strip: new(248, 58), TouchKeys: 2),
        [0x0084] = new("Stream Deck +", 4, 2, 120, Turn: RotateFlipType.RotateNoneFlipNone, Dials: 4, Strip: new(800, 100)),
        [0x00c6] = new("Stream Deck + XL", 9, 4, 112, Turn: RotateFlipType.Rotate270FlipNone, Dials: 6, Strip: new(1200, 100)),
        [0x0086] = new("Stream Deck Pedal", 3, 1, 0),
    };
}
