namespace Helix.Application.Features.AiPractice.Common;

/// <summary>
/// Static drill bank for sounds Vietnamese learners commonly find hard (no LLM, no cost).
/// Keys are the espeak IPA symbols pronunciation-service reports (θ, ð, ʃ, iː, ɛ, ɹ ...).
/// <para>
/// Each entry has: words that contain the sound (said aloud and scored by GOP), minimal pairs
/// (target word vs. the word it is often confused with, for listening) and a short Vietnamese
/// articulation tip.
/// </para>
/// </summary>
public static class MinimalPairBank
{
    public sealed record Entry(string Phone, string TipVi, IReadOnlyList<string> PracticeWords, IReadOnlyList<(string Target, string Contrast)> Pairs);

    private static readonly Dictionary<string, Entry> Entries = new Entry[]
    {
        new("θ", "Đặt đầu lưỡi giữa hai hàm răng rồi thổi hơi nhẹ. Đừng đọc thành /t/ hay /s/.",
            ["think", "three", "thank", "mouth"],
            [("think", "sink"), ("three", "tree"), ("thank", "tank"), ("mouth", "mouse")]),
        new("ð", "Lưỡi giữa hai răng như /θ/ nhưng rung cổ họng. Đừng đọc thành /d/ hay /z/.",
            ["they", "then", "those", "other"],
            [("they", "day"), ("then", "den"), ("those", "doze"), ("breathe", "breeze")]),
        new("ʃ", "Tròn môi, lưỡi lùi về sau một chút và đẩy hơi \"sh\". Âm /s/ thì lưỡi sát răng hơn.",
            ["ship", "she", "shoe", "sheet"],
            [("ship", "sip"), ("she", "see"), ("shoe", "sue"), ("sheet", "seat")]),
        new("s", "Giữ rõ tiếng xì /s/ ở cuối từ, đừng nuốt âm: \"cats\" khác \"cat\".",
            ["cats", "books", "likes", "rice"],
            [("cats", "cat"), ("books", "book"), ("likes", "like"), ("rice", "rye")]),
        new("z", "Âm /z/ rung như tiếng ong \"zzz\", nhất là ở cuối từ như \"dogs\", \"please\".",
            ["zoo", "please", "dogs", "rise"],
            [("zoo", "sue"), ("rise", "rice"), ("dogs", "docks"), ("buzz", "bus")]),
        new("t", "Chạm đầu lưỡi vào lợi trên rồi bật nhẹ /t/ ở cuối từ: \"white\" khác \"why\".",
            ["eight", "white", "seat", "boat"],
            [("white", "why"), ("seat", "sea"), ("boat", "bow"), ("height", "high")]),
        new("d", "Âm /d/ cuối từ cần chặn lưỡi và rung nhẹ: \"played\" khác \"play\".",
            ["played", "need", "road", "bed"],
            [("played", "play"), ("need", "knee"), ("road", "row"), ("bed", "bet")]),
        new("k", "Chặn gốc lưỡi ở cuối từ rồi bật nhẹ hơi /k/: \"bike\" khác \"buy\".",
            ["like", "book", "make", "bike"],
            [("bike", "buy"), ("make", "may"), ("like", "lie"), ("book", "boo")]),
        new("ɪ", "/ɪ/ ngắn và thả lỏng, miệng hơi mở. Âm /iː/ thì dài và kéo môi như cười.",
            ["ship", "sit", "live", "fill"],
            [("ship", "sheep"), ("sit", "seat"), ("live", "leave"), ("fill", "feel")]),
        new("iː", "/iː/ dài, kéo môi sang hai bên như đang cười. Đừng đọc ngắn thành /ɪ/.",
            ["sheep", "seat", "leave", "feel"],
            [("sheep", "ship"), ("seat", "sit"), ("leave", "live"), ("feel", "fill")]),
        new("æ", "Mở miệng rộng, hạ hàm dưới xuống: \"bad\" mở rộng hơn \"bed\".",
            ["bad", "man", "cat", "apple"],
            [("bad", "bed"), ("man", "men"), ("sat", "set"), ("pan", "pen")]),
        new("ɛ", "/e/ mở miệng vừa phải, không rộng như /æ/: \"bed\", \"pen\".",
            ["bed", "men", "pen", "red"],
            [("bed", "bad"), ("men", "man"), ("pen", "pan"), ("set", "sat")]),
        new("ɹ", "Cong lưỡi lên nhưng không chạm vòm miệng, môi hơi tròn. Không rung lưỡi như \"r\" tiếng Việt.",
            ["right", "road", "rice", "red"],
            [("right", "light"), ("road", "load"), ("rice", "lice"), ("pray", "play")]),
        new("l", "Ở cuối từ, đầu lưỡi vẫn chạm lợi trên: \"feel\", \"school\". Đừng bỏ âm /l/.",
            ["feel", "school", "mile", "tell"],
            [("feel", "fee"), ("mile", "my"), ("bowl", "bow"), ("light", "right")]),
        new("tʃ", "\"ch\" tiếng Anh bật hơi mạnh, môi hơi tròn, khác \"ch\" tiếng Việt.",
            ["chip", "cheap", "watch", "chair"],
            [("chip", "ship"), ("cheap", "sheep"), ("watch", "wash"), ("chair", "share")]),
        new("dʒ", "Giống \"ch\" nhưng rung cổ họng: \"job\", \"June\". Không đọc thành \"d\" hay \"z\".",
            ["job", "June", "juice", "large"],
            [("jet", "yet"), ("joke", "yolk"), ("jam", "yam"), ("large", "lard")]),
        new("v", "Răng trên chạm nhẹ môi dưới và rung. Âm /w/ thì tròn môi, không chạm răng.",
            ["very", "five", "love", "vest"],
            [("vest", "west"), ("vine", "wine"), ("very", "wary"), ("five", "fife")]),
        new("ʊ", "/ʊ/ ngắn, môi hơi tròn và thả lỏng: \"full\" ngắn hơn \"fool\".",
            ["full", "book", "look", "good"],
            [("full", "fool"), ("pull", "pool"), ("look", "Luke"), ("could", "cooed")]),
        new("uː", "/uː/ dài, tròn môi và đẩy môi ra trước: \"fool\", \"school\".",
            ["fool", "school", "food", "blue"],
            [("fool", "full"), ("pool", "pull"), ("Luke", "look"), ("food", "foot")]),
    }.ToDictionary(e => e.Phone, StringComparer.Ordinal);

    public static Entry? Find(string? phone) =>
        phone is not null && Entries.TryGetValue(phone.Trim(), out var entry) ? entry : null;

    /// <summary>The phone of a weak-sound mistake, from its tag "pronunciation:/θ/".</summary>
    public static string? PhoneFromTag(string? ruleTag)
    {
        if (string.IsNullOrWhiteSpace(ruleTag) || !ruleTag.StartsWith("pronunciation:/", StringComparison.Ordinal))
            return null;
        var phone = ruleTag["pronunciation:/".Length..].TrimEnd('/');
        return phone.Length > 0 ? phone : null;
    }
}
