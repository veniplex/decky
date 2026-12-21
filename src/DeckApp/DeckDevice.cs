using HidSharp;

namespace DeckApp;

/// <summary>A Stream Deck over USB HID. The bytes are in DeckReports, what the models have in DeckModel.</summary>
sealed class DeckDevice : IDisposable
{
    const int Elgato = 0x0FD9;
    readonly HidStream _stream;
    readonly DeckReports _reports;
    readonly int _featureLength;
    readonly Lock _writeLock = new();
    volatile bool _closed;

    /// <summary>What the user did on the deck, from the thread that reads it.</summary>
    public event Action<DeckInput>? Input;
    public bool Closed => _closed;
    public DeckModel Model { get; }
    public string Serial { get; }
    public string Firmware { get; }

    DeckDevice(HidStream stream, DeckModel model, string serial)
    {
        (_stream, Model, Serial, _reports) = (stream, model, serial, new DeckReports(model));
        _featureLength = stream.Device.GetMaxFeatureReportLength();
        Firmware = ReadFirmware();
        new Thread(ReadLoop) { IsBackground = true, Name = "deck-read", Priority = ThreadPriority.Highest }.Start();
    }

    public sealed record Found(string Serial, int ProductId, DeckModel Model, string Path);

    /// <summary>All Stream Decks that are plugged in.</summary>
    public static List<Found> Connected()
    {
        var list = new List<Found>();
        foreach (var device in DeviceList.Local.GetHidDevices(Elgato))
        {
            if (!DeckModel.All.TryGetValue(device.ProductID, out var model) || list.Exists(f => f.Path == device.DevicePath)) continue;
            string serial;
            try { serial = device.GetSerialNumber(); } catch (Exception) { serial = ""; }
            if (string.IsNullOrWhiteSpace(serial)) serial = $"{device.ProductID:x4}-{(uint)device.DevicePath.GetHashCode():x8}";
            if (!list.Exists(f => f.Serial == serial)) list.Add(new(serial.Trim(), device.ProductID, model, device.DevicePath));
        }
        return list;
    }

    /// <summary>Opens the deck with this serial number.</summary>
    public static DeckDevice? TryOpen(string serial)
    {
        var found = Connected().Find(f => f.Serial == serial);
        var device = found == null ? null : DeviceList.Local.GetHidDevices(Elgato).FirstOrDefault(d => d.DevicePath == found.Path);
        return device != null && device.TryOpen(out var stream) ? new DeckDevice(stream, found!.Model, serial) : null;
    }

    string ReadFirmware()
    {
        try
        {
            var (id, text) = _reports.Firmware;
            var report = new byte[Math.Max(32, _featureLength)];
            report[0] = id;
            _stream.GetFeature(report);
            return System.Text.Encoding.ASCII.GetString(report, text, report.Length - text).Split('\0')[0].Trim();
        }
        catch (Exception) { return ""; }
    }

    /// <summary>Shows a picture made by Renderer.ForDeck.</summary>
    public void SetKeyImage(int key, byte[] image)
    {
        lock (_writeLock) foreach (var report in _reports.KeyImage(key, image)) _stream.Write(report);
    }

    /// <summary>Shows a picture on the part of the touch strip that belongs to a dial, or on the info bar.</summary>
    public void SetField(int number, byte[] image)
    {
        var size = DeckModel.FieldOf(number);
        var reports = number == DeckModel.Bar ? DeckReports.BarImage(image) : DeckReports.StripImage((number - DeckModel.FirstDial) * size.Width, size.Width, size.Height, image);
        lock (_writeLock) foreach (var report in reports) _stream.Write(report);
    }

    public void SetTouchColor(int index, Color color) => SendFeature(_reports.TouchColor(index, color));

    public void ShowLogo() { if (Model.Shows) SendFeature(_reports.Logo()); }

    public void SetBrightness(int percent) { if (Model.Shows) SendFeature(_reports.Brightness(percent)); }

    void SendFeature(byte[] content)
    {
        var report = new byte[_featureLength];
        content.CopyTo(report, 0);
        lock (_writeLock) _stream.SetFeature(report);
    }

    void ReadLoop()
    {
        var buffer = new byte[_stream.Device.GetMaxInputReportLength()];
        _stream.ReadTimeout = 60_000; // every time it runs out the read is cancelled, and a press in that moment would be lost. Dispose ends it at once
        while (!_closed)
        {
            try
            {
                int read = _stream.Read(buffer, 0, buffer.Length);
                foreach (var input in _reports.Read(buffer.AsSpan(0, read))) Input?.Invoke(input);
            }
            catch (TimeoutException) { }
            catch (Exception e)
            {
                if (!_closed) Log.Write($"Deck read stopped: {e.Message}");
                _closed = true;
            }
        }
    }

    public void Dispose()
    {
        _closed = true;
        _stream.Dispose();
    }
}
