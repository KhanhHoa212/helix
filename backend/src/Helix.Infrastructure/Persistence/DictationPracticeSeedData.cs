using System.Text.Json;
using Helix.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Helix.Infrastructure.Persistence;

internal static class DictationPracticeSeedData
{
    private sealed record SeedFocusWord(string Word, string Ipa, string MeaningVi);

    private sealed record SeedSentence(
        string EnglishText,
        string VietnameseMeaning,
        string IpaTranscription,
        string GrammarNote,
        int DifficultyRank,
        string VoiceName,
        SeedFocusWord[] FocusWords);

    private sealed record SeedDeck(
        string Slug,
        string Title,
        string Description,
        string Category,
        string CefrLevel,
        string TopicTag,
        int EstimatedMinutes,
        int SortOrder,
        SeedSentence[] Sentences);

    private static readonly JsonSerializerOptions CamelCaseJson = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };

    public static async Task SeedAsync(ApplicationDbContext context, ILogger logger)
    {
        var existingSlugs = await context.PracticeDecks
            .AsNoTracking()
            .Where(d => d.Source == "System")
            .Select(d => d.Slug)
            .ToHashSetAsync();

        var decksToAdd = new List<PracticeDeck>();

        foreach (var seed in GetStarterDecks())
        {
            if (existingSlugs.Contains(seed.Slug)) continue;

            var deck = new PracticeDeck
            {
                Slug = seed.Slug,
                Title = seed.Title,
                Description = seed.Description,
                Category = seed.Category,
                CefrLevel = seed.CefrLevel,
                TopicTag = seed.TopicTag,
                EstimatedMinutes = seed.EstimatedMinutes,
                SortOrder = seed.SortOrder,
                Source = "System",
                OwnerStudentId = null,
                IsPublished = true,
                Items = seed.Sentences.Select((s, idx) => new PracticeItem
                {
                    OrderIndex = idx + 1,
                    EnglishText = s.EnglishText,
                    VietnameseMeaning = s.VietnameseMeaning,
                    IpaTranscription = s.IpaTranscription,
                    GrammarNote = s.GrammarNote,
                    DifficultyRank = s.DifficultyRank,
                    DefaultVoiceName = s.VoiceName,
                    FocusWordsJson = JsonSerializer.Serialize(s.FocusWords, CamelCaseJson),
                    HintsJson = JsonSerializer.Serialize(new
                    {
                        wordCount = s.EnglishText.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length
                    })
                }).ToList()
            };

            decksToAdd.Add(deck);
        }

        if (decksToAdd.Count == 0) return;

        context.PracticeDecks.AddRange(decksToAdd);
        await context.SaveChangesAsync();
        logger.LogInformation("Seeded {Count} dictation & meaning quest starter decks.", decksToAdd.Count);
    }

    private static IReadOnlyList<SeedDeck> GetStarterDecks() =>
    [
        new(
            Slug: "a1-morning-coffee-run",
            Title: "Morning Coffee & Cafe",
            Description: "Essential everyday expressions when ordering drinks, asking politely, and paying at a cafe.",
            Category: "DailyLife",
            CefrLevel: "A1",
            TopicTag: "Cafe & Food",
            EstimatedMinutes: 3,
            SortOrder: 1,
            Sentences:
            [
                new(
                    "I would like an iced coffee with milk, please.",
                    "Tôi muốn một ly cà phê sữa đá, làm ơn.",
                    "/aɪ wʊd laɪk æn aɪst ˈkɒfi wɪð mɪlk pliːz/",
                    "Use 'would like' instead of 'want' for polite cafe orders.",
                    1,
                    "en-US-JennyNeural",
                    [
                        new("iced", "/aɪst/", "có đá"),
                        new("coffee", "/ˈkɒfi/", "cà phê"),
                        new("milk", "/mɪlk/", "sữa")
                    ]),
                new(
                    "Can I pay by credit card here?",
                    "Tôi có thể thanh toán bằng thẻ tín dụng ở đây không?",
                    "/kæn aɪ peɪ baɪ ˈkredɪt kɑːrd hɪər/",
                    "Use 'pay by' before payment methods like card or cash.",
                    1,
                    "en-US-GuyNeural",
                    [
                        new("pay", "/peɪ/", "thanh toán"),
                        new("credit", "/ˈkredɪt/", "tín dụng"),
                        new("card", "/kɑːrd/", "thẻ")
                    ]),
                new(
                    "Could you heat this croissant up for me?",
                    "Bạn có thể hâm nóng chiếc bánh sừng bò này giúp tôi không?",
                    "/kʊd juː hiːt ðɪs krəˈsɑːnt ʌp fɔːr miː/",
                    "'Heat something up' is a separable phrasal verb.",
                    2,
                    "en-US-JennyNeural",
                    [
                        new("heat", "/hiːt/", "làm nóng"),
                        new("croissant", "/krəˈsɑːnt/", "bánh sừng bò")
                    ]),
                new(
                    "Keep the change, and have a lovely morning.",
                    "Cứ giữ tiền thừa nhé, chúc bạn buổi sáng tốt lành.",
                    "/kiːp ðə tʃeɪndʒ ænd hæv ə ˈlʌvli ˈmɔːrnɪŋ/",
                    "'Keep the change' is an everyday polite phrase when tipping.",
                    1,
                    "en-GB-SoniaNeural",
                    [
                        new("change", "/tʃeɪndʒ/", "tiền thừa"),
                        new("lovely", "/ˈlʌvli/", "tốt lành, dễ thương")
                    ]),
                new(
                    "Do you have any oat milk today?",
                    "Hôm nay quán bạn có sữa yến mạch không?",
                    "/duː juː hæv ˈeni oʊt mɪlk təˈdeɪ/",
                    "Use 'any' in yes/no questions with uncountable nouns.",
                    1,
                    "en-US-AriaNeural",
                    [
                        new("oat", "/oʊt/", "yến mạch"),
                        new("today", "/təˈdeɪ/", "hôm nay")
                    ]),
                new(
                    "I will take the sandwich to go, thank you.",
                    "Tôi sẽ mang phần bánh mì kẹp này đi, cảm ơn bạn.",
                    "/aɪ wɪl teɪk ðə ˈsænwɪtʃ tuː ɡoʊ θæŋk juː/",
                    "'To go' means takeaway in American English.",
                    1,
                    "en-US-GuyNeural",
                    [
                        new("sandwich", "/ˈsænwɪtʃ/", "bánh mì kẹp"),
                        new("take", "/teɪk/", "lấy, mang")
                    ])
            ]),

        new(
            Slug: "a1-daily-habits-routine",
            Title: "Daily Habits & Time",
            Description: "Build speed with present simple sentences about commuting, studying, and evening routines.",
            Category: "DailyLife",
            CefrLevel: "A1",
            TopicTag: "Routine",
            EstimatedMinutes: 3,
            SortOrder: 2,
            Sentences:
            [
                new(
                    "She usually wakes up at half past six.",
                    "Cô ấy thường thức dậy vào lúc sáu giờ rưỡi.",
                    "/ʃiː ˈjuːʒuəli weɪks ʌp æt hæf pæst sɪks/",
                    "Add '-s' to third-person singular verbs in present simple.",
                    1,
                    "en-US-JennyNeural",
                    [
                        new("usually", "/ˈjuːʒuəli/", "thường xuyên"),
                        new("wakes", "/weɪks/", "thức dậy"),
                        new("half", "/hæf/", "một nửa, rưỡi")
                    ]),
                new(
                    "We take the bus to school every weekday.",
                    "Chúng tôi đi xe buýt đến trường vào mỗi ngày trong tuần.",
                    "/wiː teɪk ðə bʌs tuː skuːl ˈevri ˈwiːkdeɪ/",
                    "'Every weekday' is singular without 's'.",
                    1,
                    "en-US-GuyNeural",
                    [
                        new("bus", "/bʌs/", "xe buýt"),
                        new("weekday", "/ˈwiːkdeɪ/", "ngày trong tuần")
                    ]),
                new(
                    "My brother always forgets his house keys.",
                    "Anh trai tôi luôn quên chìa khóa nhà.",
                    "/maɪ ˈbrʌðər ˈɔːlweɪz fərˈɡets hɪz haʊs kiːz/",
                    "Frequency adverbs like 'always' go before the main verb.",
                    1,
                    "en-GB-RyanNeural",
                    [
                        new("always", "/ˈɔːlweɪz/", "luôn luôn"),
                        new("forgets", "/fərˈɡets/", "quên"),
                        new("keys", "/kiːz/", "chìa khóa")
                    ]),
                new(
                    "I spend twenty minutes reading before sleep.",
                    "Tôi dành hai mươi phút đọc sách trước khi đi ngủ.",
                    "/aɪ spend ˈtwenti ˈmɪnɪts ˈriːdɪŋ bɪˈfɔːr sliːp/",
                    "'Spend + time + V-ing' expresses how you use time.",
                    2,
                    "en-US-AriaNeural",
                    [
                        new("spend", "/spend/", "dành ra"),
                        new("minutes", "/ˈmɪnɪts/", "phút"),
                        new("reading", "/ˈriːdɪŋ/", "việc đọc sách")
                    ]),
                new(
                    "They cook dinner together on Sunday evenings.",
                    "Họ nấu bữa tối cùng nhau vào các tối Chủ nhật.",
                    "/ðeɪ kʊk ˈdɪnər təˈɡeðər ɑːn ˈsʌndeɪ ˈiːvnɪŋz/",
                    "Use 'on' before specific days or parts of a named day.",
                    1,
                    "en-US-JennyNeural",
                    [
                        new("together", "/təˈɡeðər/", "cùng nhau"),
                        new("evenings", "/ˈiːvnɪŋz/", "các buổi tối")
                    ]),
                new(
                    "He never drinks coffee late at night.",
                    "Anh ấy không bao giờ uống cà phê vào đêm muộn.",
                    "/hiː ˈnevər drɪŋks ˈkɒfi leɪt æt naɪt/",
                    "'Never' already carries negative meaning, so avoid 'not'.",
                    1,
                    "en-US-GuyNeural",
                    [
                        new("never", "/ˈnevər/", "không bao giờ"),
                        new("late", "/leɪt/", "muộn")
                    ])
            ]),

        new(
            Slug: "a2-airport-hotel-checkin",
            Title: "Airport & Hotel Check-In",
            Description: "Master real travel dialogues for boarding gates, luggage, and hotel reservations.",
            Category: "Travel",
            CefrLevel: "A2",
            TopicTag: "Travel",
            EstimatedMinutes: 4,
            SortOrder: 3,
            Sentences:
            [
                new(
                    "Where is the boarding gate for flight seven?",
                    "Cổng lên máy bay cho chuyến bay số bảy ở đâu vậy?",
                    "/weər ɪz ðə ˈbɔːrdɪŋ ɡeɪt fɔːr flaɪt ˈsevən/",
                    "Use 'for' to specify which flight belongs to a gate.",
                    1,
                    "en-US-JennyNeural",
                    [
                        new("boarding", "/ˈbɔːrdɪŋ/", "lên máy bay"),
                        new("gate", "/ɡeɪt/", "cổng"),
                        new("flight", "/flaɪt/", "chuyến bay")
                    ]),
                new(
                    "We booked a quiet room with a balcony.",
                    "Chúng tôi đã đặt một phòng yên tĩnh có ban công.",
                    "/wiː bʊkt ə ˈkwaɪət ruːm wɪð ə ˈbælkəni/",
                    "Past simple '-ed' of 'book' is pronounced with a /t/ ending.",
                    2,
                    "en-GB-SoniaNeural",
                    [
                        new("booked", "/bʊkt/", "đã đặt trước"),
                        new("quiet", "/ˈkwaɪət/", "yên tĩnh"),
                        new("balcony", "/ˈbælkəni/", "ban công")
                    ]),
                new(
                    "My suitcase did not arrive on the belt.",
                    "Va-li của tôi đã không xuất hiện trên băng chuyền.",
                    "/maɪ ˈsuːtkeɪs dɪd nɑːt əˈraɪv ɑːn ðə belt/",
                    "Use base verb 'arrive' after 'did not'.",
                    2,
                    "en-US-GuyNeural",
                    [
                        new("suitcase", "/ˈsuːtkeɪs/", "va-li"),
                        new("arrive", "/əˈraɪv/", "tới nơi"),
                        new("belt", "/belt/", "băng chuyền")
                    ]),
                new(
                    "Could you extend our checkout until noon?",
                    "Bạn có thể gia hạn giờ trả phòng đến trưa được không?",
                    "/kʊd juː ɪkˈstend aʊər ˈtʃekaʊt ʌnˈtɪl nuːn/",
                    "'Noon' specifically refers to 12:00 PM midday.",
                    2,
                    "en-US-AriaNeural",
                    [
                        new("extend", "/ɪkˈstend/", "gia hạn"),
                        new("checkout", "/ˈtʃekaʊt/", "trả phòng"),
                        new("noon", "/nuːn/", "giữa trưa")
                    ]),
                new(
                    "Please show your passport at the customs counter.",
                    "Vui lòng xuất trình hộ chiếu của bạn tại quầy hải quan.",
                    "/pliːz ʃoʊ jʊər ˈpæspɔːrt æt ðə ˈkʌstəmz ˈkaʊntər/",
                    "'Customs' (plural form) always refers to border inspection.",
                    2,
                    "en-GB-RyanNeural",
                    [
                        new("passport", "/ˈpæspɔːrt/", "hộ chiếu"),
                        new("customs", "/ˈkʌstəmz/", "hải quan"),
                        new("counter", "/ˈkaʊntər/", "quầy")
                    ]),
                new(
                    "Is breakfast included in this hotel package?",
                    "Bữa sáng có bao gồm trong gói khách sạn này không?",
                    "/ɪz ˈbrekfəst ɪnˈkluːdɪd ɪn ðɪs hoʊˈtel ˈpækɪdʒ/",
                    "'Be included in' is a natural passive collocation.",
                    2,
                    "en-US-JennyNeural",
                    [
                        new("breakfast", "/ˈbrekfəst/", "bữa sáng"),
                        new("included", "/ɪnˈkluːdɪd/", "bao gồm"),
                        new("package", "/ˈpækɪdʒ/", "gói dịch vụ")
                    ])
            ]),

        new(
            Slug: "a2-sound-traps-ed-endings",
            Title: "Sound Traps: Linking & Endings",
            Description: "Sharpen your ear for tricky past-tense '-ed' endings, plural '-s', and fast linked speech.",
            Category: "Pronunciation",
            CefrLevel: "A2",
            TopicTag: "Pronunciation",
            EstimatedMinutes: 4,
            SortOrder: 4,
            Sentences:
            [
                new(
                    "She watched three movies and finished her report.",
                    "Cô ấy đã xem ba bộ phim và hoàn thành báo cáo của mình.",
                    "/ʃiː wɑːtʃt θriː ˈmuːviz ænd ˈfɪnɪʃt hɜːr rɪˈpɔːrt/",
                    "Notice '-ed' sounds like /t/ in both 'watched' and 'finished'.",
                    2,
                    "en-US-JennyNeural",
                    [
                        new("watched", "/wɑːtʃt/", "đã xem"),
                        new("finished", "/ˈfɪnɪʃt/", "đã hoàn thành"),
                        new("report", "/rɪˈpɔːrt/", "báo cáo")
                    ]),
                new(
                    "He decided to fix all three broken bikes.",
                    "Anh ấy quyết định sửa cả ba chiếc xe đạp bị hỏng.",
                    "/hiː dɪˈsaɪdɪd tuː fɪks ɔːl θriː ˈbroʊkən baɪks/",
                    "'Decided' adds an extra /ɪd/ syllable because it ends in /d/.",
                    2,
                    "en-US-GuyNeural",
                    [
                        new("decided", "/dɪˈsaɪdɪd/", "đã quyết định"),
                        new("broken", "/ˈbroʊkən/", "bị hỏng"),
                        new("bikes", "/baɪks/", "xe đạp")
                    ]),
                new(
                    "Turn off the lights when you leave.",
                    "Hãy tắt đèn khi bạn rời đi.",
                    "/tɜːrn ɒf ðə laɪts wen juː liːv/",
                    "'Turn off' links smoothly into /tɜːr.nɒf/ in natural speech.",
                    1,
                    "en-US-AriaNeural",
                    [
                        new("lights", "/laɪts/", "đèn"),
                        new("leave", "/liːv/", "rời đi")
                    ]),
                new(
                    "They laughed loudly at the funny story.",
                    "Họ cười lớn trước câu chuyện hài hước đó.",
                    "/ðeɪ læft ˈlaʊdli æt ðə ˈfʌni ˈstɔːri/",
                    "'Laughed' ends with an /ft/ consonant cluster.",
                    2,
                    "en-GB-SoniaNeural",
                    [
                        new("laughed", "/læft/", "đã cười"),
                        new("loudly", "/ˈlaʊdli/", "lớn tiếng"),
                        new("story", "/ˈstɔːri/", "câu chuyện")
                    ]),
                new(
                    "Pick up your umbrella before it rains.",
                    "Hãy cầm theo ô của bạn trước khi trời mưa.",
                    "/pɪk ʌp jʊər ʌmˈbrelə bɪˈfɔːr ɪt reɪnz/",
                    "'Pick up' links together cleanly before a vowel sound.",
                    2,
                    "en-US-GuyNeural",
                    [
                        new("umbrella", "/ʌmˈbrelə/", "cây dù, cái ô"),
                        new("rains", "/reɪnz/", "trời mưa")
                    ]),
                new(
                    "We waited outside the station for ten minutes.",
                    "Chúng tôi đã đợi bên ngoài nhà ga mười phút.",
                    "/wiː ˈweɪtɪd ˌaʊtˈsaɪd ðə ˈsteɪʃən fɔːr ten ˈmɪnɪts/",
                    "'For + duration' describes how long an action continued.",
                    1,
                    "en-US-JennyNeural",
                    [
                        new("waited", "/ˈweɪtɪd/", "đã đợi"),
                        new("station", "/ˈsteɪʃən/", "nhà ga")
                    ])
            ]),

        new(
            Slug: "b1-standup-workplace-updates",
            Title: "Workplace & Team Standup",
            Description: "Communicate deadlines, progress, and polite scheduling requests in modern team meetings.",
            Category: "Work",
            CefrLevel: "B1",
            TopicTag: "Workplace",
            EstimatedMinutes: 5,
            SortOrder: 5,
            Sentences:
            [
                new(
                    "We need to postpone the client call until Friday.",
                    "Chúng ta cần hoãn cuộc gọi với khách hàng đến thứ Sáu.",
                    "/wiː niːd tuː poʊstˈpoʊn ðə ˈklaɪənt kɔːl ʌnˈtɪl ˈfraɪdeɪ/",
                    "'Postpone' means reschedule something to a later time.",
                    2,
                    "en-US-GuyNeural",
                    [
                        new("postpone", "/poʊstˈpoʊn/", "hoãn lại"),
                        new("client", "/ˈklaɪənt/", "khách hàng")
                    ]),
                new(
                    "I have attached the updated budget spreadsheet below.",
                    "Tôi đã đính kèm bảng tính ngân sách cập nhật ở bên dưới.",
                    "/aɪ hæv əˈtætʃt ði ʌpˈdeɪtɪd ˈbʌdʒɪt ˈspredʃiːt bɪˈloʊ/",
                    "Present perfect connects a past action directly to the email now.",
                    2,
                    "en-US-JennyNeural",
                    [
                        new("attached", "/əˈtætʃt/", "đã đính kèm"),
                        new("budget", "/ˈbʌdʒɪt/", "ngân sách"),
                        new("spreadsheet", "/ˈspredʃiːt/", "bảng tính")
                    ]),
                new(
                    "Let us review the timeline before launching the feature.",
                    "Hãy xem lại tiến độ trước khi ra mắt tính năng mới.",
                    "/let ʌs rɪˈvjuː ðə ˈtaɪmlaɪn bɪˈfɔːr ˈlɔːntʃɪŋ ðə ˈfiːtʃər/",
                    "After prepositions like 'before', verbs take the '-ing' gerund form.",
                    2,
                    "en-GB-RyanNeural",
                    [
                        new("timeline", "/ˈtaɪmlaɪn/", "tiến độ"),
                        new("launching", "/ˈlɔːntʃɪŋ/", "ra mắt"),
                        new("feature", "/ˈfiːtʃər/", "tính năng")
                    ]),
                new(
                    "Could someone cover my shift tomorrow morning?",
                    "Có ai có thể làm thay ca sáng mai giúp tôi không?",
                    "/kʊd ˈsʌmwʌn ˈkʌvər maɪ ʃɪft təˈmɑːroʊ ˈmɔːrnɪŋ/",
                    "'Cover a shift' is the natural workplace phrase for swapping duty.",
                    2,
                    "en-US-AriaNeural",
                    [
                        new("cover", "/ˈkʌvər/", "làm thay, phụ trách"),
                        new("shift", "/ʃɪft/", "ca làm việc")
                    ]),
                new(
                    "Our feedback session helped clarify all remaining questions.",
                    "Buổi góp ý của chúng tôi đã giúp làm rõ mọi thắc mắc còn lại.",
                    "/aʊər ˈfiːdbæk ˈseʃən helpt ˈklærəfaɪ ɔːl rɪˈmeɪnɪŋ ˈkwestʃənz/",
                    "'Help' can be followed directly by a bare infinitive like 'clarify'.",
                    3,
                    "en-US-JennyNeural",
                    [
                        new("clarify", "/ˈklærəfaɪ/", "làm rõ"),
                        new("remaining", "/rɪˈmeɪnɪŋ/", "còn lại")
                    ]),
                new(
                    "Please keep me updated on any unexpected delays.",
                    "Vui lòng cập nhật cho tôi nếu có bất kỳ sự chậm trễ bất ngờ nào.",
                    "/pliːz kiːp miː ˈʌpdeɪtɪd ɑːn ˈeni ˌʌnɪkˈspektɪd dɪˈleɪz/",
                    "'Keep someone updated on' is a common professional collocation.",
                    2,
                    "en-US-GuyNeural",
                    [
                        new("updated", "/ˈʌpdeɪtɪd/", "được cập nhật"),
                        new("unexpected", "/ˌʌnɪkˈspektɪd/", "bất ngờ"),
                        new("delays", "/dɪˈleɪz/", "sự chậm trễ")
                    ])
            ]),

        new(
            Slug: "b1-storytelling-past-moments",
            Title: "Storytelling & Past Moments",
            Description: "Connect events naturally using past continuous, time clauses, and vivid adjectives.",
            Category: "DailyLife",
            CefrLevel: "B1",
            TopicTag: "Storytelling",
            EstimatedMinutes: 4,
            SortOrder: 6,
            Sentences:
            [
                new(
                    "While I was walking home, it suddenly started pouring.",
                    "Trong lúc tôi đang đi bộ về nhà thì trời bất ngờ đổ mưa lớn.",
                    "/waɪl aɪ wʌz ˈwɔːkɪŋ hoʊm ɪt ˈsʌdənli ˈstɑːrtɪd ˈpɔːrɪŋ/",
                    "Combine past continuous (background) with past simple (interruption).",
                    2,
                    "en-US-JennyNeural",
                    [
                        new("suddenly", "/ˈsʌdənli/", "bất ngờ"),
                        new("pouring", "/ˈpɔːrɪŋ/", "mưa như trút nước")
                    ]),
                new(
                    "I realized I had left my wallet on the train.",
                    "Tôi nhận ra mình đã để quên ví trên tàu hỏa.",
                    "/aɪ ˈriːəlaɪzd aɪ hæd left maɪ ˈwɑːlɪt ɑːn ðə treɪn/",
                    "Past perfect ('had left') shows an earlier past event.",
                    3,
                    "en-GB-SoniaNeural",
                    [
                        new("realized", "/ˈriːəlaɪzd/", "nhận ra"),
                        new("wallet", "/ˈwɑːlɪt/", "ví tiền")
                    ]),
                new(
                    "Fortunately, a kind passenger handed it to the driver.",
                    "May mắn thay, một hành khách tốt bụng đã đưa nó cho tài xế.",
                    "/ˈfɔːrtʃənətli ə kaɪnd ˈpæsɪndʒər ˈhændɪd ɪt tuː ðə ˈdraɪvər/",
                    "Sentence adverbs like 'fortunately' set the tone at the start.",
                    2,
                    "en-US-GuyNeural",
                    [
                        new("fortunately", "/ˈfɔːrtʃənətli/", "may mắn thay"),
                        new("passenger", "/ˈpæsɪndʒər/", "hành khách"),
                        new("handed", "/ˈhændɪd/", "trao tận tay")
                    ]),
                new(
                    "That experience taught me to check my pockets twice.",
                    "Trải nghiệm đó đã dạy tôi phải kiểm tra túi hai lần.",
                    "/ðæt ɪkˈspɪriəns tɔːt miː tuː tʃek maɪ ˈpɑːkɪts twaɪs/",
                    "'Taught' is the irregular past simple of 'teach'.",
                    2,
                    "en-US-AriaNeural",
                    [
                        new("experience", "/ɪkˈspɪriəns/", "trải nghiệm"),
                        new("taught", "/tɔːt/", "đã dạy"),
                        new("pockets", "/ˈpɑːkɪts/", "túi áo quần")
                    ]),
                new(
                    "We had never seen such a colorful sunset before.",
                    "Chúng tôi chưa từng thấy hoàng hôn rực rỡ như vậy trước đây.",
                    "/wiː hæd ˈnevər siːn sʌtʃ ə ˈkʌlərfəl ˈsʌnset bɪˈfɔːr/",
                    "'Such a + adjective + noun' emphasizes a strong impression.",
                    3,
                    "en-US-JennyNeural",
                    [
                        new("colorful", "/ˈkʌlərfəl/", "đầy màu sắc"),
                        new("sunset", "/ˈsʌnset/", "hoàng hôn")
                    ]),
                new(
                    "Everyone cheered loudly when the concert finally began.",
                    "Mọi người reo hò vang dội khi buổi hòa nhạc cuối cùng cũng bắt đầu.",
                    "/ˈevriwʌn tʃɪərd ˈlaʊdli wen ðə ˈkɑːnsɜːrt ˈfaɪnəli bɪˈɡæn/",
                    "Watch the irregular verb pair: begin -> began.",
                    2,
                    "en-US-GuyNeural",
                    [
                        new("cheered", "/tʃɪərd/", "reo hò, cổ vũ"),
                        new("concert", "/ˈkɑːnsɜːrt/", "buổi hòa nhạc")
                    ])
            ]),

        new(
            Slug: "b2-academic-critical-thinking",
            Title: "Academic Debate & Essays",
            Description: "Practice high-impact academic connectors, evidence verbs, and formal essay structures.",
            Category: "Academic",
            CefrLevel: "B2",
            TopicTag: "Academic",
            EstimatedMinutes: 5,
            SortOrder: 7,
            Sentences:
            [
                new(
                    "Recent studies suggest that consistent sleep boosts memory retention.",
                    "Các nghiên cứu gần đây cho thấy giấc ngủ đều đặn giúp tăng khả năng ghi nhớ.",
                    "/ˈriːsənt ˈstʌdiz səˈdʒest ðæt kənˈsɪstənt sliːp buːsts ˈmeməri rɪˈtenʃən/",
                    "Academic writing prefers hedged verbs like 'suggest' over 'prove'.",
                    3,
                    "en-GB-RyanNeural",
                    [
                        new("consistent", "/kənˈsɪstənt/", "đều đặn, nhất quán"),
                        new("boosts", "/buːsts/", "thúc đẩy, tăng cường"),
                        new("retention", "/rɪˈtenʃən/", "khả năng lưu giữ")
                    ]),
                new(
                    "Although renewable energy costs have fallen, storage remains challenging.",
                    "Mặc dù chi phí năng lượng tái tạo đã giảm, việc lưu trữ vẫn còn nhiều thách thức.",
                    "/ɔːlˈðoʊ rɪˈnuːəbəl ˈenərdʒi kɒsts hæv ˈfɔːlən ˈstɔːrɪdʒ rɪˈmeɪnz ˈtʃælɪndʒɪŋ/",
                    "Never pair 'although' with 'but' in the same sentence.",
                    3,
                    "en-US-JennyNeural",
                    [
                        new("renewable", "/rɪˈnuːəbəl/", "tái tạo"),
                        new("storage", "/ˈstɔːrɪdʒ/", "việc lưu trữ"),
                        new("remains", "/rɪˈmeɪnz/", "vẫn còn")
                    ]),
                new(
                    "Public transit investments yield substantial long-term environmental benefits.",
                    "Đầu tư vào giao thông công cộng mang lại lợi ích môi trường dài hạn đáng kể.",
                    "/ˈpʌblɪk ˈtrænzɪt ɪnˈvestmənts jiːld səbˈstænʃəl lɔːŋ tɜːrm ɪnˌvaɪrənˈmentəl ˈbenɪfɪts/",
                    "'Yield benefits' is a strong formal collocation meaning produce results.",
                    3,
                    "en-US-GuyNeural",
                    [
                        new("transit", "/ˈtrænzɪt/", "giao thông công cộng"),
                        new("yield", "/jiːld/", "mang lại, sinh ra"),
                        new("substantial", "/səbˈstænʃəl/", "đáng kể")
                    ]),
                new(
                    "Critical literacy enables students to evaluate online sources reliably.",
                    "Năng lực đọc hiểu phản biện giúp học sinh đánh giá nguồn tin trực tuyến đáng tin cậy.",
                    "/ˈkrɪtɪkəl ˈlɪtərəsi ɪˈneɪbəlz ˈstuːdənts tuː ɪˈvæljueɪt ˈɑːnlaɪn ˈsɔːrsɪz rɪˈlaɪəbli/",
                    "'Enable + object + to-infinitive' expresses empowerment formally.",
                    3,
                    "en-US-AriaNeural",
                    [
                        new("literacy", "/ˈlɪtərəsi/", "năng lực đọc hiểu"),
                        new("evaluate", "/ɪˈvæljueɪt/", "đánh giá"),
                        new("reliably", "/rɪˈlaɪəbli/", "một cách đáng tin cậy")
                    ]),
                new(
                    "Consequently, policymakers must balance innovation with transparent privacy safeguards.",
                    "Do đó, các nhà hoạch định chính sách phải cân bằng giữa đổi mới và bảo vệ quyền riêng tư minh bạch.",
                    "/ˈkɑːnsəkwentli ˈpɑːləsiˌmeɪkərz mʌst ˈbæləns ˌɪnəˈveɪʃən wɪð trænsˈpærənt ˈpraɪvəsi ˈseɪfɡɑːrdz/",
                    "Use 'Consequently,' at the start to introduce a logical outcome.",
                    3,
                    "en-GB-SoniaNeural",
                    [
                        new("consequently", "/ˈkɑːnsəkwentli/", "do đó, kết quả là"),
                        new("transparent", "/trænsˈpærənt/", "minh bạch"),
                        new("safeguards", "/ˈseɪfɡɑːrdz/", "biện pháp bảo vệ")
                    ])
            ]),

        new(
            Slug: "b2-negotiation-persuasion",
            Title: "Persuasion & Negotiation",
            Description: "Master diplomatic phrasing, hedging, and conditional proposals for high-stakes talks.",
            Category: "Work",
            CefrLevel: "B2",
            TopicTag: "Negotiation",
            EstimatedMinutes: 5,
            SortOrder: 8,
            Sentences:
            [
                new(
                    "If we extend the warranty, would you commit today?",
                    "Nếu chúng tôi gia hạn bảo hành, bạn có thể chốt hợp đồng hôm nay không?",
                    "/ɪf wiː ɪkˈstend ðə ˈwɔːrənti wʊd juː kəˈmɪt təˈdeɪ/",
                    "First/second hybrid conditional makes an offer feel non-pushy.",
                    3,
                    "en-US-GuyNeural",
                    [
                        new("warranty", "/ˈwɔːrənti/", "chế độ bảo hành"),
                        new("commit", "/kəˈmɪt/", "cam kết, chốt")
                    ]),
                new(
                    "That proposal sounds promising, provided the delivery stays punctual.",
                    "Đề xuất đó nghe rất triển vọng, miễn là việc giao hàng đúng hẹn.",
                    "/ðæt prəˈpoʊzəl saʊndz ˈprɑːmɪsɪŋ prəˈvaɪdɪd ðə dɪˈlɪvəri steɪz ˈpʌŋktʃuəl/",
                    "'Provided (that)' is a formal alternative to 'if' meaning on the condition that.",
                    3,
                    "en-GB-RyanNeural",
                    [
                        new("proposal", "/prəˈpoʊzəl/", "đề xuất"),
                        new("promising", "/ˈprɑːmɪsɪŋ/", "triển vọng"),
                        new("punctual", "/ˈpʌŋktʃuəl/", "đúng giờ, đúng hẹn")
                    ]),
                new(
                    "We might need to compromise on the initial deadline.",
                    "Chúng ta có thể cần nhượng bộ về thời hạn ban đầu.",
                    "/wiː maɪt niːd tuː ˈkɑːmprəmaɪz ɑːn ði ɪˈnɪʃəl ˈdedlaɪn/",
                    "'Compromise on + topic' pairs with 'on' before the issue.",
                    2,
                    "en-US-JennyNeural",
                    [
                        new("compromise", "/ˈkɑːmprəmaɪz/", "thỏa hiệp, nhượng bộ"),
                        new("initial", "/ɪˈnɪʃəl/", "ban đầu"),
                        new("deadline", "/ˈdedlaɪn/", "hạn chót")
                    ]),
                new(
                    "Let us outline mutually beneficial terms before signing anything.",
                    "Hãy phác thảo các điều khoản đôi bên cùng có lợi trước khi ký bất cứ điều gì.",
                    "/let ʌs ˈaʊtlaɪn ˈmjuːtʃuəli ˌbenɪˈfɪʃəl tɜːrmz bɪˈfɔːr ˈsaɪnɪŋ ˈeniθɪŋ/",
                    "'Mutually beneficial' signals collaborative win-win intent.",
                    3,
                    "en-US-AriaNeural",
                    [
                        new("mutually", "/ˈmjuːtʃuəli/", "lẫn nhau, đôi bên"),
                        new("beneficial", "/ˌbenɪˈfɪʃəl/", "có lợi"),
                        new("terms", "/tɜːrmz/", "điều khoản")
                    ]),
                new(
                    "Appreciate your flexibility while we finalize those remaining details.",
                    "Rất trân trọng sự linh hoạt của bạn trong lúc chúng tôi hoàn tất các chi tiết còn lại.",
                    "/əˈpriːʃieɪt jʊər ˌfleksəˈbɪləti waɪl wiː ˈfaɪnəlaɪz ðoʊz rɪˈmeɪnɪŋ ˈdiːteɪlz/",
                    "Concise diplomatic thank-you common in closing negotiations.",
                    3,
                    "en-US-GuyNeural",
                    [
                        new("flexibility", "/ˌfleksəˈbɪləti/", "sự linh hoạt"),
                        new("finalize", "/ˈfaɪnəlaɪz/", "hoàn tất")
                    ])
            ]),

        new(
            Slug: "a1-school-campus-life",
            Title: "School & Student Life",
            Description: "Essential classroom, homework, exam, and campus vocabulary for students.",
            Category: "DailyLife",
            CefrLevel: "A1",
            TopicTag: "School & Student",
            EstimatedMinutes: 3,
            SortOrder: 9,
            Sentences:
            [
                new(
                    "Please open your notebook and copy the schedule from the chalkboard.",
                    "Hãy mở vở ra và chép thời khóa biểu từ bảng đen nhé.",
                    "/pliːz ˈoʊpən jʊər ˈnoʊtbʊk ænd ˈkɑːpi ðə ˈskedʒuːl frʌm ðə ˈtʃɔːkbɔːrd/",
                    "Common classroom instruction using imperative verbs.",
                    1,
                    "en-US-JennyNeural",
                    [
                        new("notebook", "/ˈnoʊtbʊk/", "quyển vở"),
                        new("schedule", "/ˈskedʒuːl/", "thời khóa biểu"),
                        new("chalkboard", "/ˈtʃɔːkbɔːrd/", "bảng đen")
                    ]),
                new(
                    "My classmate borrowed a dictionary from the school library.",
                    "Bạn cùng lớp của tôi đã mượn một cuốn từ điển ở thư viện trường.",
                    "/maɪ ˈklæsmeɪt ˈbɑːroʊd ə ˈdɪkʃəneri frʌm ðə skuːl ˈlaɪbreri/",
                    "'Borrow from' means taking something temporarily with permission.",
                    1,
                    "en-US-GuyNeural",
                    [
                        new("classmate", "/ˈklæsmeɪt/", "bạn cùng lớp"),
                        new("dictionary", "/ˈdɪkʃəneri/", "từ điển"),
                        new("library", "/ˈlaɪbreri/", "thư viện")
                    ]),
                new(
                    "Put your homework inside your backpack before the bell rings.",
                    "Hãy bỏ bài tập về nhà vào ba lô trước khi chuông reo.",
                    "/pʊt jʊər ˈhoʊmwɜːrk ɪnˈsaɪd jʊər ˈbækpæk bɪˈfɔːr ðə bel rɪŋz/",
                    "Useful daily school reminder with time clause 'before'.",
                    1,
                    "en-US-JennyNeural",
                    [
                        new("homework", "/ˈhoʊmwɜːrk/", "bài tập về nhà"),
                        new("backpack", "/ˈbækpæk/", "ba lô đi học")
                    ]),
                new(
                    "We meet at the canteen during the lunch break.",
                    "Chúng tôi gặp nhau ở căng tin trong giờ nghỉ trưa.",
                    "/wiː miːt æt ðə kænˈtiːn ˈdʊrɪŋ ðə lʌntʃ breɪk/",
                    "Preposition 'during' sits before a noun phrase like 'the lunch break'.",
                    1,
                    "en-US-AriaNeural",
                    [
                        new("canteen", "/kænˈtiːn/", "căng tin trường học"),
                        new("lunch", "/lʌntʃ/", "bữa trưa")
                    ]),
                new(
                    "Every student reviews flashcards carefully before the final exam.",
                    "Mỗi học sinh đều ôn kỹ thẻ từ vựng trước kỳ thi cuối kỳ.",
                    "/ˈevri ˈstuːdənt rɪˈvjuːz ˈflæʃkɑːrdz ˈkerfəli bɪˈfɔːr ðə ˈfaɪnəl ɪɡˈzæm/",
                    "'Every + singular noun' takes a singular verb ending in -s.",
                    2,
                    "en-US-GuyNeural",
                    [
                        new("student", "/ˈstuːdənt/", "học sinh, sinh viên"),
                        new("flashcards", "/ˈflæʃkɑːrdz/", "thẻ từ vựng"),
                        new("exam", "/ɪɡˈzæm/", "kỳ thi")
                    ])
            ]),

        new(
            Slug: "a2-shopping-market-deals",
            Title: "Shopping & Market Deals",
            Description: "Master price tags, discounts, receipts, bills, and market conversations.",
            Category: "DailyLife",
            CefrLevel: "A2",
            TopicTag: "Shopping & Money",
            EstimatedMinutes: 4,
            SortOrder: 10,
            Sentences:
            [
                new(
                    "Check the price label before putting that jacket in your basket.",
                    "Hãy kiểm tra nhãn giá trước khi bỏ chiếc áo khoác đó vào giỏ.",
                    "/tʃek ðə praɪs ˈleɪbəl bɪˈfɔːr ˈpʊtɪŋ ðæt ˈdʒækɪt ɪn jʊər ˈbæskɪt/",
                    "Verb + preposition 'before + V-ing' describes sequence smoothly.",
                    1,
                    "en-US-JennyNeural",
                    [
                        new("market", "/ˈmɑːrkɪt/", "chợ, thị trường"),
                        new("label", "/ˈleɪbəl/", "nhãn mác, tem giá"),
                        new("basket", "/ˈbæskɪt/", "giỏ hàng")
                    ]),
                new(
                    "Does this weekend shopping festival offer a student discount?",
                    "Lễ hội mua sắm cuối tuần này có giảm giá cho học sinh không?",
                    "/dʌz ðɪs ˈwiːkend ˈʃɑːpɪŋ ˈfestɪvəl ˈɔːfər ə ˈstuːdənt ˈdɪskaʊnt/",
                    "Notice 'discount' stresses the first syllable as a noun.",
                    1,
                    "en-US-GuyNeural",
                    [
                        new("shopping", "/ˈʃɑːpɪŋ/", "việc mua sắm"),
                        new("discount", "/ˈdɪskaʊnt/", "giảm giá, chiết khấu")
                    ]),
                new(
                    "The cashier printed the bill and handed me a paper receipt.",
                    "Thu ngân đã in hóa đơn và đưa cho tôi biên lai giấy.",
                    "/ðə kæˈʃɪər ˈprɪntɪd ðə bɪl ænd ˈhændɪd miː ə ˈpeɪpər rɪˈsiːt/",
                    "Notice the silent 'p' in 'receipt' (/rɪˈsiːt/).",
                    2,
                    "en-US-AriaNeural",
                    [
                        new("cashier", "/kæˈʃɪər/", "nhân viên thu ngân"),
                        new("bill", "/bɪl/", "hóa đơn thanh toán"),
                        new("receipt", "/rɪˈsiːt/", "biên lai")
                    ]),
                new(
                    "Always keep your wallet zipped inside crowded market stalls.",
                    "Luôn kéo khóa ví tiền cẩn thận ở các gian hàng chợ đông đúc.",
                    "/ˈɔːlweɪz kiːp jʊər ˈwɑːlɪt zɪpt ɪnˈsaɪd ˈkraʊdɪd ˈmɑːrkɪt stɔːlz/",
                    "Past participle 'zipped' acts as an adjective after 'keep + object'.",
                    2,
                    "en-US-GuyNeural",
                    [
                        new("wallet", "/ˈwɑːlɪt/", "ví tiền"),
                        new("crowded", "/ˈkraʊdɪd/", "đông đúc"),
                        new("bargain", "/ˈbɑːrɡɪn/", "món hời, mặc cả")
                    ]),
                new(
                    "Apply this coupon code at checkout for free home delivery.",
                    "Áp dụng mã giảm giá này khi thanh toán để được giao hàng miễn phí.",
                    "/əˈplaɪ ðɪs ˈkuːpɑːn koʊd æt ˈtʃekaʊt fɔːr friː hoʊm dɪˈlɪvəri/",
                    "Practical e-commerce phrase: 'apply a coupon code at checkout'.",
                    2,
                    "en-US-JennyNeural",
                    [
                        new("coupon", "/ˈkuːpɑːn/", "phiếu giảm giá"),
                        new("checkout", "/ˈtʃekaʊt/", "quầy thanh toán"),
                        new("delivery", "/dɪˈlɪvəri/", "giao hàng")
                    ])
            ]),

        new(
            Slug: "a2-health-sports-energy",
            Title: "Health, Body & Sports",
            Description: "Build active vocabulary for workouts, nutrition, recovery, and sports.",
            Category: "DailyLife",
            CefrLevel: "A2",
            TopicTag: "Health & Sports",
            EstimatedMinutes: 4,
            SortOrder: 11,
            Sentences:
            [
                new(
                    "Remember to stretch your muscles before starting an intense workout.",
                    "Hãy nhớ giãn cơ trước khi bắt đầu buổi tập cường độ cao.",
                    "/rɪˈmembər tuː stretʃ jʊər ˈmʌsəlz bɪˈfɔːr ˈstɑːrtɪŋ æn ɪnˈtens ˈwɜːrkaʊt/",
                    "'Remember to V' means do not forget an upcoming task.",
                    2,
                    "en-US-GuyNeural",
                    [
                        new("stretch", "/stretʃ/", "giãn cơ, vươn vai"),
                        new("muscles", "/ˈmʌsəlz/", "cơ bắp"),
                        new("workout", "/ˈwɜːrkaʊt/", "buổi tập luyện")
                    ]),
                new(
                    "Drink plenty of water to stay hydrated during the marathon.",
                    "Hãy uống nhiều nước để giữ đủ nước trong suốt cuộc thi chạy ma-ra-tông.",
                    "/drɪŋk ˈplenti ʌv ˈwɔːtər tuː steɪ ˈhaɪdreɪtɪd ˈdʊrɪŋ ðə ˈmærəθɑːn/",
                    "'Stay + adjective' links state verbs cleanly with hydration goals.",
                    2,
                    "en-US-JennyNeural",
                    [
                        new("hydrated", "/ˈhaɪdreɪtɪd/", "đủ nước"),
                        new("marathon", "/ˈmærəθɑːn/", "chạy đường dài"),
                        new("stamina", "/ˈstæmɪnə/", "sức bền")
                    ]),
                new(
                    "A balanced meal with protein and vitamin foods aids recovery.",
                    "Bữa ăn cân bằng với đạm và vitamin giúp cơ thể phục hồi nhanh.",
                    "/ə ˈbælənst miːl wɪð ˈproʊtiːn ænd ˈvaɪtəmɪn fuːdz eɪdz rɪˈkʌvəri/",
                    "Uncountable nutrition nouns like 'protein' take no plural -s here.",
                    2,
                    "en-GB-RyanNeural",
                    [
                        new("protein", "/ˈproʊtiːn/", "chất đạm"),
                        new("vitamin", "/ˈvaɪtəmɪn/", "sinh tố, vi-ta-min"),
                        new("recovery", "/rɪˈkʌvəri/", "sự hồi phục")
                    ]),
                new(
                    "The clinic doctor checked his ankle injury after the match.",
                    "Bác sĩ phòng khám đã kiểm tra chấn thương mắt cá chân sau trận đấu.",
                    "/ðə ˈklɪnɪk ˈdɑːktər tʃekt hɪz ˈæŋkəl ˈɪndʒəri ˈæftər ðə mætʃ/",
                    "Compound noun 'ankle injury' places the body part first.",
                    2,
                    "en-US-JennyNeural",
                    [
                        new("clinic", "/ˈklɪnɪk/", "phòng khám"),
                        new("injury", "/ˈɪndʒəri/", "chấn thương")
                    ]),
                new(
                    "Our coach praised the team balance and energy on the field.",
                    "Huấn luyện viên khen ngợi sự cân bằng và năng lượng của cả đội trên sân.",
                    "/aʊər koʊtʃ preɪzd ðə tiːm ˈbæləns ænd ˈenərdʒi ɑːn ðə fiːld/",
                    "Sports expressions commonly use 'on the field / court / pitch'.",
                    1,
                    "en-US-GuyNeural",
                    [
                        new("balance", "/ˈbæləns/", "sự cân bằng"),
                        new("energy", "/ˈenərdʒi/", "năng lượng")
                    ])
            ]),

        new(
            Slug: "b1-tech-digital-world",
            Title: "Technology, AI & Coding",
            Description: "Essential keyboard, software, database, and cybersecurity words for modern students.",
            Category: "Academic",
            CefrLevel: "B1",
            TopicTag: "Technology & AI",
            EstimatedMinutes: 5,
            SortOrder: 12,
            Sentences:
            [
                new(
                    "Press a quick keyboard shortcut to save your software project.",
                    "Nhấn phím tắt nhanh để lưu dự án phần mềm của bạn.",
                    "/pres ə kwɪk ˈkiːbɔːrd ˈʃɔːrtkʌt tuː seɪv jʊər ˈsɔːftwer ˈprɑːdʒekt/",
                    "Useful compound noun: 'keyboard shortcut'.",
                    1,
                    "en-US-GuyNeural",
                    [
                        new("keyboard", "/ˈkiːbɔːrd/", "bàn phím"),
                        new("shortcut", "/ˈʃɔːrtkʌt/", "phím tắt"),
                        new("software", "/ˈsɔːftwer/", "phần mềm")
                    ]),
                new(
                    "Always create a cloud backup before migrating the main database.",
                    "Luôn tạo bản sao lưu đám mây trước khi di chuyển cơ sở dữ liệu chính.",
                    "/ˈɔːlweɪz kriˈeɪt ə klaʊd ˈbækʌp bɪˈfɔːr ˈmaɪɡreɪtɪŋ ðə meɪn ˈdeɪtəbeɪs/",
                    "'Before + V-ing' keeps instructions concise and clear.",
                    2,
                    "en-US-JennyNeural",
                    [
                        new("backup", "/ˈbækʌp/", "bản sao lưu"),
                        new("database", "/ˈdeɪtəbeɪs/", "cơ sở dữ liệu")
                    ]),
                new(
                    "A clean user interface and smart algorithm speed up workflow.",
                    "Giao diện người dùng gọn gàng và thuật toán thông minh giúp tăng tốc công việc.",
                    "/ə kliːn ˈjuːzər ˈɪntərfeɪs ænd smɑːrt ˈælɡərɪðəm spiːd ʌp ˈwɜːrkfloʊ/",
                    "'Speed up' is a transitive phrasal verb meaning accelerate.",
                    2,
                    "en-US-AriaNeural",
                    [
                        new("interface", "/ˈɪntərfeɪs/", "giao diện"),
                        new("algorithm", "/ˈælɡərɪðəm/", "thuật toán")
                    ]),
                new(
                    "Wireless sensors upload encrypted packets through the school firewall.",
                    "Các cảm biến không dây tải gói dữ liệu mã hóa qua tường lửa trường.",
                    "/ˈwaɪərləs ˈsensərz ˈʌploʊd ɪnˈkrɪptɪd ˈpækɪts θruː ðə skuːl ˈfaɪərwɔːl/",
                    "Technical passive/active vocabulary: encrypt, upload, firewall.",
                    3,
                    "en-GB-RyanNeural",
                    [
                        new("wireless", "/ˈwaɪərləs/", "không dây"),
                        new("upload", "/ˈʌploʊd/", "tải lên"),
                        new("firewall", "/ˈfaɪərwɔːl/", "tường lửa")
                    ]),
                new(
                    "Open a fresh browser tab and test the login feature.",
                    "Mở một thẻ trình duyệt mới và kiểm tra tính năng đăng nhập.",
                    "/ˈoʊpən ə freʃ ˈbraʊzər tæb ænd test ðə ˈlɑːɡɪn ˈfiːtʃər/",
                    "Everyday developer testing instruction.",
                    1,
                    "en-US-JennyNeural",
                    [
                        new("browser", "/ˈbraʊzər/", "trình duyệt web"),
                        new("encrypt", "/ɪnˈkrɪpt/", "mã hóa")
                    ])
            ])
    ];
}
