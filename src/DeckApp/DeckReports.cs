using System.Buffers.Binary;

namespace DeckApp;

/// <summary>Something the user did on a deck. Keys, dials and touch points are counted from 0.</summary>
abstract record DeckInput
{
    public sealed record Key(int Index, bool Down) : DeckInput;
    public sealed record Dial(int Index, bool Down) : DeckInput;
    /// <param name="Steps">Above 0 clockwise.</param>
    public sealed record Turn(int Index, int Steps) : DeckInput;
    public sealed record Tap(int X, int Y, bool Long) : DeckInput;
    public sealed record Swipe(int FromX, int ToX) : DeckInput;
}

/// <summary>The HID reports of a model as bytes, apart from the device so that they can be checked without one.</summary>
sealed class DeckReports(DeckModel model)
{
    readonly bool[] _keys = new bool[model.Keys + model.TouchKeys], _dials = new bool[model.Dials];

    // The first Stream Deck counts the keys of a row from the right.
    int Place(int key) => model.Protocol == DeckProtocol.First ? key - key % model.Columns + model.Columns - 1 - key % model.Columns : key;

    /// <summary>A picture in parts, already in the format of the deck.</summary>
    public IEnumerable<byte[]> KeyImage(int key, byte[] image)
    {
        var (length, header) = model.Protocol switch { DeckProtocol.First => (8191, 16), DeckProtocol.Mini => (1024, 16), _ => (1024, 8) };
        // The first Stream Deck wants exactly two halves.
        int most = model.Protocol == DeckProtocol.First ? (image.Length + 1) / 2 : length - header;
        for (int offset = 0, part = 0; offset < image.Length; offset += most, part++)
        {
            int size = Math.Min(most, image.Length - offset);
            var last = (byte)(offset + size == image.Length ? 1 : 0);
            var report = new byte[length];
            report[0] = 0x02;
            if (model.Protocol == DeckProtocol.Current)
            {
                (report[1], report[2], report[3]) = (0x07, (byte)key, last);
                BinaryPrimitives.WriteUInt16LittleEndian(report.AsSpan(4), (ushort)size);
                BinaryPrimitives.WriteUInt16LittleEndian(report.AsSpan(6), (ushort)part);
            }
            else (report[1], report[2], report[4], report[5]) = (0x01, (byte)(model.Protocol == DeckProtocol.First ? part + 1 : part), last, (byte)(Place(key) + 1));
            image.AsSpan(offset, size).CopyTo(report.AsSpan(header));
            yield return report;
        }
    }

    /// <summary>A part of the touch strip. Its place counts as the user sees it, also on the + XL, where only the picture is turned.</summary>
    public static IEnumerable<byte[]> StripImage(int x, int width, int height, byte[] image)
    {
        const int header = 16, most = 1024 - header;
        for (int offset = 0, part = 0; offset < image.Length; offset += most, part++)
        {
            int size = Math.Min(most, image.Length - offset);
            var report = new byte[1024];
            (report[0], report[1], report[10]) = (0x02, 0x0C, (byte)(offset + size == image.Length ? 1 : 0));
            BinaryPrimitives.WriteUInt16LittleEndian(report.AsSpan(2), (ushort)x);
            BinaryPrimitives.WriteUInt16LittleEndian(report.AsSpan(6), (ushort)width);
            BinaryPrimitives.WriteUInt16LittleEndian(report.AsSpan(8), (ushort)height);
            BinaryPrimitives.WriteUInt16LittleEndian(report.AsSpan(11), (ushort)part);
            BinaryPrimitives.WriteUInt16LittleEndian(report.AsSpan(13), (ushort)size);
            image.AsSpan(offset, size).CopyTo(report.AsSpan(header));
            yield return report;
        }
    }

    /// <summary>The whole info bar.</summary>
    public static IEnumerable<byte[]> BarImage(byte[] image)
    {
        const int header = 8, most = 1024 - header;
        for (int offset = 0, part = 0; offset < image.Length; offset += most, part++)
        {
            int size = Math.Min(most, image.Length - offset);
            var report = new byte[1024];
            (report[0], report[1], report[3]) = (0x02, 0x0B, (byte)(offset + size == image.Length ? 1 : 0));
            BinaryPrimitives.WriteUInt16LittleEndian(report.AsSpan(4), (ushort)size);
            BinaryPrimitives.WriteUInt16LittleEndian(report.AsSpan(6), (ushort)part);
            image.AsSpan(offset, size).CopyTo(report.AsSpan(header));
            yield return report;
        }
    }

    /// <summary>The color of a touch point. The deck counts it after the last key.</summary>
    public byte[] TouchColor(int index, Color color) => [0x03, 0x06, (byte)(model.Keys + index), color.R, color.G, color.B];

    public byte[] Brightness(int percent) => model.Protocol == DeckProtocol.Current ? [0x03, 0x08, (byte)percent] : [0x05, 0x55, 0xAA, 0xD1, 0x01, (byte)percent];
    public byte[] Logo() => model.Protocol == DeckProtocol.Current ? [0x03, 0x02] : [0x0B, 0x63];
    /// <summary>The report with the firmware version, and where its text begins.</summary>
    public (byte Report, int Text) Firmware => model.Protocol == DeckProtocol.Current ? ((byte)0x05, 6) : ((byte)0x04, 5);

    /// <summary>What is different from the report before.</summary>
    public List<DeckInput> Read(ReadOnlySpan<byte> report)
    {
        var list = new List<DeckInput>();
        if (report.Length < 2 || report[0] != 0x01) return list;
        if (model.Protocol != DeckProtocol.Current) Changes(report[1..], _keys, (i, down) => list.Add(new DeckInput.Key(Place(i), down)));
        else if (report[1] == 0x00) Changes(report[4..], _keys, (i, down) => list.Add(new DeckInput.Key(i, down)));
        else if (report[1] == 0x02 && report.Length >= 10)
        {
            if (report[4] == 0x03 && report.Length >= 14) list.Add(new DeckInput.Swipe(Number(report, 6), Number(report, 10)));
            else if (report[4] is 0x01 or 0x02) list.Add(new DeckInput.Tap(Number(report, 6), Number(report, 8), report[4] == 0x02));
        }
        else if (report[1] == 0x03 && report.Length >= 5 + model.Dials)
        {
            if (report[4] == 0x00) Changes(report[5..], _dials, (i, down) => list.Add(new DeckInput.Dial(i, down)));
            else if (report[4] == 0x01)
                for (int i = 0; i < model.Dials; i++)
                    if ((sbyte)report[5 + i] is not 0 and var steps) list.Add(new DeckInput.Turn(i, steps));
        }
        return list;
    }

    static int Number(ReadOnlySpan<byte> report, int at) => BinaryPrimitives.ReadUInt16LittleEndian(report[at..]);

    static void Changes(ReadOnlySpan<byte> states, bool[] before, Action<int, bool> tell)
    {
        if (states.Length < before.Length) return;
        for (int i = 0; i < before.Length; i++)
        {
            bool down = states[i] == 1;
            if (down != before[i]) tell(i, before[i] = down);
        }
    }
}
