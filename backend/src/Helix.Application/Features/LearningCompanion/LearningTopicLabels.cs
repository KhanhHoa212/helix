namespace Helix.Application.Features.LearningCompanion;

/// <summary>
/// The reviewed table behind <see cref="LearningTopics.Of"/> (plan section 6.1; the review copy, with question counts, is
/// docs/development/learning-topics-mapping.md). Labels are written as the question bank spelled them on 2026-12-12 and are matched by
/// key (<see cref="QuestionCatalog.CatalogDetailLabel.ToKey"/>), so case, spaces and punctuation do not matter. A "Group: detail" label
/// goes by its group, and a grammar label whose point is a word goes to a vocabulary topic (the ledger still records the question's own
/// skill). A label added to the bank later goes by its words (<see cref="LearningTopicKeywords"/>) until it gets a row here, and falls into
/// its skill's "other" topic only when no word points to a topic.
/// </summary>
internal static class LearningTopicLabels
{
    private const string Grammar = CompanionSkills.Grammar;
    private const string Vocabulary = CompanionSkills.Vocabulary;
    private const string Reading = CompanionSkills.Reading;

    /// <summary>The question bank's labels, by the skill area of the question.</summary>
    internal static readonly IReadOnlyList<(string Skill, string Topic, string[] Labels)> Bank =
    [
        (Grammar, "grammar.be-have-there",
        [
            "Be: Where questions", "Have / has", "There is / There are", "There is: short answers", "Verb be: am",
            "Verb be: am / is / are", "Verb be: negative", "Verb be: questions", "Verb be: these + are", "Verb be: we + are",
            "Verb have"
        ]),
        (Grammar, "grammar.present",
        [
            "Present continuous: affirmative", "Present continuous: questions", "Present simple", "Present simple and continuous",
            "Present simple: go", "Present simple: he / she / it + -s", "Present simple: negative", "Present simple: questions",
            "Present simple: spelling -ies"
        ]),
        (Grammar, "grammar.past",
        [
            "Past continuous", "Past perfect", "Past perfect and past simple", "Past perfect continuous", "Past simple",
            "Past simple and past continuous", "Past simple: irregular verbs", "Past simple: negative", "Past simple: questions",
            "Past simple: regular verbs", "Past simple: was / were", "Used to"
        ]),
        (Grammar, "grammar.perfect",
        [
            "It's the first time + present perfect", "Present perfect and past simple", "Present perfect continuous",
            "Present perfect vs past simple", "Present perfect: ever", "Present perfect: ever / never", "Present perfect: for / since",
            "Present perfect: gone / been", "Present perfect: just", "Present perfect: just / already / yet"
        ]),
        (Grammar, "grammar.future",
        [
            "Future forms", "Future perfect", "Future perfect continuous", "Future: be going to", "Future: will",
            "Present continuous for the future", "Was to have + past participle"
        ]),
        (Grammar, "grammar.questions",
        [
            "How many", "How much with be", "Question tags", "Question words", "Question words: how old", "Question words: who",
            "Questions with do", "Short answers with be", "Short answers with can", "Short answers with does",
            "Short answers: does / doesn't"
        ]),
        (Grammar, "grammar.nouns-articles",
        [
            "Articles: a / an", "Articles: the", "Articles: the + instrument", "Demonstratives", "Few / little / a few / a little",
            "Irregular plural nouns", "Irregular plurals: woman/women", "Much / many", "Neither of", "Plural nouns with -es",
            "Plural nouns with -s", "Quantifiers: enough", "Quantifiers: few", "Some / any", "This / that / these / those"
        ]),
        (Grammar, "grammar.pronouns-possessives",
        [
            "Object pronouns", "Possessive 's", "Possessive adjectives", "Possessive adjectives: our", "Possessive pronouns",
            "Possessive pronouns: mine", "Reflexive pronouns", "Subject pronouns", "Subject pronouns: we"
        ]),
        (Grammar, "grammar.prepositions",
        [
            "Prepositions of place", "Prepositions of place: in", "Prepositions of place: under", "Prepositions of time",
            "Prepositions of time: in / on / at", "Prepositions of transport", "Prepositions: at home", "Prepositions: next to"
        ]),
        (Grammar, "grammar.adjectives-comparison",
        [
            "Adverbs of frequency", "Adverbs of frequency: position", "Adverbs of manner", "As ... as", "Comparative adverbs",
            "Comparatives: long adjectives", "Comparatives: short adjectives", "Enough ... to", "enough after adjective",
            "Frequency adverbs: never", "Irregular comparatives: better", "Result clauses: too / enough", "Superlatives",
            "Superlatives: the most", "Too ... to", "Too / enough", "Twice as ... as"
        ]),
        (Grammar, "grammar.modals",
        [
            "Can: ability", "Modal deduction", "Modal verbs: must / mustn't", "Modal verbs: should", "Modals of deduction",
            "Modals of past deduction", "Modals: don't have to", "Needn't have + past participle", "Would rather / would sooner"
        ]),
        (Grammar, "grammar.verb-patterns",
        [
            "Advanced verb patterns", "Have difficulty + -ing", "Imperatives", "It takes ... to", "Let's + base verb",
            "Remember + -ing", "Verb patterns", "Verb patterns: forget / remember / stop", "Verb patterns: gerund / infinitive",
            "Verb patterns: verb + -ing", "Verb patterns: want + to"
        ]),
        (Grammar, "grammar.conditionals-wishes",
        [
            "As if + past simple", "Conditional conjunctions", "Conditionals: provided that", "Conditionals: were to",
            "First conditional", "Formal conditionals: were to", "If only / wish about the past", "It's (high) time + past simple",
            "Mixed conditionals", "Second and third conditionals", "Second conditional", "Third conditional", "Wish + past simple",
            "Wish + would", "Zero conditional"
        ]),
        (Grammar, "grammar.passive-reported",
        [
            "Causative: have something done", "Future in the past passive", "Get passive", "Passive of make",
            "Passive reporting structures", "Passive voice with modals", "Passive voice: past simple", "Passive voice: present simple",
            "Past continuous passive", "Present perfect passive", "Reported questions", "Reported speech: statements"
        ]),
        (Grammar, "grammar.clauses-linking",
        [
            "Clauses of reason", "Concession: granted that", "Concession: much as", "Concessive clauses", "Contrast: whereas",
            "Despite + -ing", "Given as a preposition", "Linking words: because / but / so", "Linking words: however",
            "Non-defining relative clauses", "Participle clauses", "Preposition + whom", "Purpose: so as not to",
            "Relative adverb: whereby", "Relative adverbs: reason why", "Relative clauses: where / whose",
            "Relative clauses: who / which", "Relative pronouns", "Result clauses: so / such", "So ... as to", "So ... that",
            "So / such", "Such ... that", "Time clauses: until", "Whatever", "Whoever / whomever"
        ]),
        (Grammar, "grammar.inversion-emphasis",
        [
            "Cleft sentences", "Conditional inversion", "Fixed phrase: suffice it to say", "Fronting: such + be", "Inversion",
            "Inversion after negative adverbials", "Inversion after not until", "Inversion with little",
            "Inversion: had it not been for", "Inversion: never before", "Inverted conditionals: should", "Lest + should",
            "No sooner ... than", "Subjunctive", "Subjunctive after suggest / insist", "Subjunctive: be it ever so"
        ]),
        (Grammar, "grammar.other",
        [
            "Grammar"
        ]),
        (Grammar, "vocab.word-choice",
        [
            "Verbs: raise / rise"
        ]),
        (Grammar, "vocab.phrasal-verbs",
        [
            "Phrasal verbs"
        ]),
        (Grammar, "vocab.dependent-prepositions",
        [
            "Dependent prepositions: specialise in"
        ]),
        (Grammar, "vocab.word-forms",
        [
            "Adjectives: bored / boring", "Word forms: aware", "Word forms: implementation", "Word forms: play / player",
            "Word forms: population", "Word forms: quiet"
        ]),
        (Grammar, "vocab.theme.everyday",
        [
            "Telling the time"
        ]),
        (Vocabulary, "vocab.word-choice",
        [
            "Adjectives: ambivalent", "Adjectives: derogatory", "Adjectives: foolhardy", "Adjectives: funny", "Adjectives: impeccable",
            "Adjectives: inconsistent", "Adjectives: innovative", "Adjectives: irreparable", "Adjectives: sustainable",
            "Advice / advise", "Antonyms: age", "Antonyms: arrive / leave", "Antonyms: basic adjectives", "Basic adjectives",
            "Basic opposites", "Confusing words: considerate", "Confusing words: effect / affect", "Confusing words: lend / borrow",
            "Confusing words: raise / rise", "Formal and informal words", "Formal vocabulary: assist", "Formal vocabulary: obtain",
            "Opposites: fast / slow", "Opposites: full / empty", "Opposites: happy / sad", "Opposites: old / new",
            "Opposites: up / down", "Praise and blame", "Similar / same / different", "Synonyms: abundant / plentiful",
            "Synonyms: advanced", "Synonyms: attitude", "Synonyms: basic adjectives", "Synonyms: brave / courageous",
            "Synonyms: start / begin", "Synonyms: thorough", "Synonyms: tiny", "Verbs: exacerbate", "Verbs: give", "Verbs: plummet",
            "Vocabulary", "Word meaning: advanced", "Word meaning: character", "Word meaning: community", "Word meaning: curtail",
            "Word meaning: diminish", "Word meaning: feelings", "Word meaning: people", "Word meaning: repair", "Word meaning: work"
        ]),
        (Vocabulary, "vocab.collocations",
        [
            "Collocations", "Collocations: a talent for", "Collocations: apply for", "Collocations: approach a problem",
            "Collocations: business", "Collocations: catch a train", "Collocations: come into effect", "Collocations: compliments",
            "Collocations: denial", "Collocations: do / make", "Collocations: health", "Collocations: impact",
            "Collocations: make a decision", "Collocations: meet a deadline", "Collocations: money", "Collocations: pass an exam",
            "Collocations: raise awareness", "Collocations: reputation", "Collocations: save money", "Collocations: shift the blame",
            "Collocations: staunch supporter", "Collocations: take part in", "Collocations: take the bus", "Collocations: traffic jam",
            "Collocations: under scrutiny", "Collocations: waste time", "Collocations: weigh the pros and cons", "Collocations: work",
            "Compound nouns: side effect", "Fixed phrases: in case of"
        ]),
        (Vocabulary, "vocab.phrasal-verbs",
        [
            "Phrasal verbs", "Phrasal verbs: break", "Phrasal verbs: break down", "Phrasal verbs: call / put",
            "Phrasal verbs: come across as", "Phrasal verbs: come up with", "Phrasal verbs: deal with", "Phrasal verbs: environment",
            "Phrasal verbs: family", "Phrasal verbs: figure out", "Phrasal verbs: get", "Phrasal verbs: health",
            "Phrasal verbs: hurry up", "Phrasal verbs: lay off", "Phrasal verbs: look forward to", "Phrasal verbs: put off",
            "Phrasal verbs: run out of", "Phrasal verbs: sit down", "Phrasal verbs: take / put", "Phrasal verbs: technology",
            "Phrasal verbs: turn", "Phrasal verbs: turn down", "Phrasal verbs: wake up", "Phrasal verbs: work"
        ]),
        (Vocabulary, "vocab.dependent-prepositions",
        [
            "Dependent prepositions", "Dependent prepositions: afraid of", "Dependent prepositions: interested in",
            "Dependent prepositions: jealous of", "Dependent prepositions: married to", "Dependent prepositions: praise for",
            "Dependent prepositions: proud of", "Dependent prepositions: responsibility", "Dependent prepositions: responsible for",
            "Dependent prepositions: result in", "Dependent prepositions: thank for", "Prepositions: in line with",
            "Verbs: concentrate on"
        ]),
        (Vocabulary, "vocab.word-forms",
        [
            "Adjectives: -ed and -ing", "Word forms: adjectives", "Word forms: adverbs", "Word forms: friend",
            "Word forms: long / length", "Word forms: nouns", "Word forms: satisfy", "Word forms: willing"
        ]),
        (Vocabulary, "vocab.idioms",
        [
            "Idioms", "Idioms: a piece of cake", "Idioms: courage", "Idioms: double-edged sword", "Idioms: hit the nail on the head",
            "Idioms: luck", "Idioms: once in a blue moon", "Idioms: secrets", "Idioms: sit on the fence", "Idioms: situations",
            "Idioms: the ball is in your court", "Idioms: weather", "Idioms: wishes", "Idioms: work"
        ]),
        (Vocabulary, "vocab.theme.everyday",
        [
            "Colours", "Colours: colours", "Colours: green", "Daily routine verbs", "Days and the week", "Days of the week",
            "Forms: sign", "Hobbies and sports", "Hobbies: play", "Months and time words", "Numbers 1 to 20", "Numbers: twenty",
            "Polite words: thank you", "Shapes: round", "Time words", "Time words: year", "Time: months", "Times of the day"
        ]),
        (Vocabulary, "vocab.theme.people",
        [
            "Body: legs", "Family members", "Family: parents", "Feelings", "Feelings: tired", "Jobs", "Jobs: chef", "Jobs: pilot",
            "Jobs: teacher", "Parts of the body", "Parts of the body: eyes", "Parts of the body: fingers", "Parts of the body: nose",
            "Personality: kind", "Personality: optimistic", "Words for personality"
        ]),
        (Vocabulary, "vocab.theme.home-school",
        [
            "Education: scholarship", "Furniture: chair", "Objects: clock", "Rooms in a house", "Rooms: bathroom", "School objects",
            "School subjects", "School verbs: study", "School: bag", "School: book"
        ]),
        (Vocabulary, "vocab.theme.food-shopping",
        [
            "Clothes", "Clothes: hat", "Clothes: shoes", "Food and drink", "Food and drink: tea", "Food groups", "Food: bread",
            "Food: fruit", "Money and prices", "Money verbs", "Shopping: clothes", "Shopping: cost", "Shopping: on sale", "Tableware",
            "Verbs: eat / drink"
        ]),
        (Vocabulary, "vocab.theme.places-travel",
        [
            "Hotel: room", "Places in town", "Places: airport", "Places: cinema", "Places: zoo", "Transport", "Transport: bicycle",
            "Transport: bus", "Travel: airport", "Travel: ticket"
        ]),
        (Vocabulary, "vocab.theme.nature",
        [
            "Animals", "Animals: bird", "Animals: dog", "Animals: elephant", "Animals: fish", "Environment", "Seasons", "Weather",
            "Weather: cold"
        ]),
        (Vocabulary, "vocab.theme.work-health-tech",
        [
            "Health", "Health: aches", "Health: admitted to hospital", "Health: fever", "Technology: computers",
            "Work vocabulary: salary"
        ]),
        (Reading, "reading.detail",
        [
            "Detail", "Detail: argument", "Detail: attitude", "Detail: colour", "Detail: comparison", "Detail: instruction",
            "Detail: job", "Detail: numbers", "Detail: opinion", "Detail: place", "Detail: price", "Detail: purpose of comparison",
            "Detail: reason", "Detail: recommendation", "Detail: result", "Detail: season", "Detail: time", "Detail: transport",
            "Detail: weather"
        ]),
        (Reading, "reading.main-idea",
        [
            "Main idea", "Main idea: paragraph", "Purpose", "Writer's conclusion"
        ]),
        (Reading, "reading.inference",
        [
            "Attitude", "Inference", "Writer's attitude"
        ]),
        (Reading, "reading.sequence-cause",
        [
            "Cause and effect", "Sequence of events"
        ]),
        (Reading, "reading.vocab-in-context",
        [
            "Vocabulary in context"
        ]),
    ];

    /// <summary>
    /// One general label for every grammar and vocabulary topic, offered to the self-study question writer after the bank's own labels for a
    /// point the bank has no label for yet (<see cref="LearningTopics.GeneralLabels"/>). Short enough for an AI label
    /// (<see cref="QuestionCatalog.CatalogDetailLabel.AiMaxLength"/>); a few are labels the bank already uses.
    /// </summary>
    internal static readonly IReadOnlyList<(string Topic, string Label)> General =
    [
        ("grammar.be-have-there", "Be, have and there is / are"),
        ("grammar.present", "Present tenses"),
        ("grammar.past", "Past tenses"),
        ("grammar.perfect", "Present perfect"),
        ("grammar.future", "Future forms"),
        ("grammar.questions", "Questions and short answers"),
        ("grammar.nouns-articles", "Nouns, articles and quantifiers"),
        ("grammar.pronouns-possessives", "Pronouns and possessives"),
        ("grammar.prepositions", "Prepositions"),
        ("grammar.adjectives-comparison", "Adjectives, adverbs and comparison"),
        ("grammar.modals", "Modal verbs"),
        ("grammar.verb-patterns", "Verb patterns"),
        ("grammar.sentence-structure", "Sentence structure"),
        ("grammar.conditionals-wishes", "Conditionals and wishes"),
        ("grammar.passive-reported", "Passive and reported speech"),
        ("grammar.clauses-linking", "Clauses and linking words"),
        ("grammar.inversion-emphasis", "Inversion and emphasis"),
        ("vocab.word-choice", "Word meaning and choice"),
        ("vocab.collocations", "Collocations"),
        ("vocab.phrasal-verbs", "Phrasal verbs"),
        ("vocab.dependent-prepositions", "Dependent prepositions"),
        ("vocab.word-forms", "Word forms"),
        ("vocab.idioms", "Idioms"),
        ("vocab.theme.everyday", "Everyday life"),
        ("vocab.theme.people", "People and feelings"),
        ("vocab.theme.home-school", "Home and school"),
        ("vocab.theme.food-shopping", "Food, shopping and clothes"),
        ("vocab.theme.places-travel", "Places and travel"),
        ("vocab.theme.nature", "Weather, animals and nature"),
        ("vocab.theme.work-health-tech", "Work, health and technology"),
    ];

    /// <summary>
    /// The rule tags Gemini wrote on recorded speaking mistakes before the extraction prompt picked topic codes itself (slice 2.2), by
    /// mistake type. Sound tags (<c>pronunciation:/θ/</c>) need no row: each sound is a topic of its own.
    /// </summary>
    internal static readonly IReadOnlyList<(string Skill, string Topic, string[] Labels)> SpeakingTags =
    [
        (Grammar, "grammar.be-have-there",
        [
            "verb-to-be"
        ]),
        (Grammar, "grammar.present",
        [
            "present-continuous", "present-continuous-field-of-study", "present-simple-habit", "present-simple-verb",
            "subject-verb-agreement", "subject-verb-agreement-has-have"
        ]),
        (Grammar, "grammar.past",
        [
            "past-simple"
        ]),
        (Grammar, "grammar.perfect",
        [
            "present-perfect", "present-perfect-experience", "present-perfect-first-time", "present-perfect-tense"
        ]),
        (Grammar, "grammar.questions",
        [
            "asking-price", "question-formation", "question-structure", "question-word-order", "short-answer-do",
            "wh-question-structure"
        ]),
        (Grammar, "grammar.nouns-articles",
        [
            "article-a-an", "article-usage", "articles-a-an", "noun-clarity", "noun-usage", "plural-noun", "plural-noun-general",
            "quantifier-usage", "quantifiers-uncountable", "singular-plural-noun", "uncountable-noun", "uncountable-noun-article"
        ]),
        (Grammar, "grammar.prepositions",
        [
            "preposition-time", "preposition-usage", "unnecessary-preposition"
        ]),
        (Grammar, "grammar.adjectives-comparison",
        [
            "adjective-form"
        ]),
        (Grammar, "grammar.modals",
        [
            "modal-verb-base-form", "modal-verb-should", "modal-verb-usage", "modal-verbs", "polite-request", "polite-request-negative"
        ]),
        (Grammar, "grammar.verb-patterns",
        [
            "gerund-after-prefer", "infinitive-after-want-to", "infinitive-verb", "infinitive-verb-form", "infinitive-verb-structure",
            "verb-complementation", "verb-pattern", "verb-phrase-construction", "want-someone-to", "want-to-infinitive"
        ]),
        (Grammar, "grammar.sentence-structure",
        [
            "missing-verb", "sentence-structure", "subject-omission", "subject-pronoun-omission"
        ]),
        (Grammar, "grammar.passive-reported",
        [
            "passive-voice-purpose"
        ]),
        (Grammar, "grammar.clauses-linking",
        [
            "relative-clause"
        ]),
        (Grammar, "grammar.other",
        [
            "verb-tense-usage"
        ]),
        (Grammar, "vocab.word-choice",
        [
            "verb-choice"
        ]),
        (Vocabulary, "vocab.word-choice",
        [
            "vocabulary-choice", "word-choice"
        ]),
        (Vocabulary, "vocab.collocations",
        [
            "collocation", "verb-collocation"
        ]),
        (Vocabulary, "vocab.theme.everyday",
        [
            "time-expression"
        ]),
    ];
}
