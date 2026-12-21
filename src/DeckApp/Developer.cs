namespace DeckApp;

/// <summary>What only builds from the code have: the settings show a page on which every model of a deck can be chosen without having it. The setup is built without it, see build.ps1.</summary>
static class Developer
{
#if DEVELOPER
    /// <summary>The models to choose from, each name once.</summary>
    public static readonly object? Models = DeckModel.All.DistinctBy(m => m.Value.Name).Select(m => new { id = $"{m.Key:x4}", name = m.Value.Name, m.Value.Columns, m.Value.Rows, m.Value.Dials }).ToArray();

    /// <summary>Adds a deck that is not there, with the pages of the first start until it has its own. Returns its serial number.</summary>
    public static string Simulate(string id, ConfigStore store)
    {
        int product = Convert.ToInt32(id, 16);
        var serial = DeckRegistry.Simulate(product);
        if (store.Current.Decks.ContainsKey(serial)) return serial;
        var start = ConfigStore.Shipped(store.Current.Settings.Language);
        start.FitTo(DeckModel.All[product]);
        var config = Config.Parse(store.Current.ToYaml());
        config.Decks[serial] = new DeckPages { Pages = start.Pages, Asleep = start.Settings.Asleep, Off = start.Settings.Off, Quit = start.Settings.Quit };
        store.Save(config);
        return serial;
    }
#else
    public static readonly object? Models = null;
#endif
}
