using Helix.Application.Features.LearningCompanion;

namespace Helix.UnitTests.Features.LearningCompanion;

/// <summary>
/// Every detail label in the shared database on 2026-12-12, read in one READ ONLY session (label names only; no question text and nothing a
/// student said): the question bank's labels by skill area, and the rule tags Gemini wrote on recorded speaking mistakes by mistake type.
/// The topic table is tested against this list (plan section 6.1); refresh it when the bank gains labels.
/// </summary>
internal static class SharedDatabaseLabels
{
    public static IEnumerable<(string Skill, string Label)> Bank() =>
        Lines(CompanionSkills.Grammar, GrammarBank)
            .Concat(Lines(CompanionSkills.Vocabulary, VocabularyBank))
            .Concat(Lines(CompanionSkills.Reading, ReadingBank));

    public static IEnumerable<(string Skill, string Label)> SpeakingTags() =>
        Lines(CompanionSkills.Grammar, GrammarTags)
            .Concat(Lines(CompanionSkills.Vocabulary, VocabularyTags))
            .Concat(Lines(CompanionSkills.Pronunciation, PronunciationTags));

    private static IEnumerable<(string Skill, string Label)> Lines(string skill, string block) =>
        block.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Select(label => (skill, label));

    private const string GrammarBank = """
        Adjectives: bored / boring
        Advanced verb patterns
        Adverbs of frequency
        Adverbs of frequency: position
        Adverbs of manner
        Articles: a / an
        Articles: the
        Articles: the + instrument
        As ... as
        As if + past simple
        Be: Where questions
        Can: ability
        Causative: have something done
        Clauses of reason
        Cleft sentences
        Comparative adverbs
        Comparatives: long adjectives
        Comparatives: short adjectives
        Concession: granted that
        Concession: much as
        Concessive clauses
        Conditional conjunctions
        Conditional inversion
        Conditionals: provided that
        Conditionals: were to
        Contrast: whereas
        Demonstratives
        Dependent prepositions: specialise in
        Despite + -ing
        enough after adjective
        Enough ... to
        Few / little / a few / a little
        First conditional
        Fixed phrase: suffice it to say
        Formal conditionals: were to
        Frequency adverbs: never
        Fronting: such + be
        Future: be going to
        Future forms
        Future in the past passive
        Future perfect
        Future perfect continuous
        Future: will
        Get passive
        Given as a preposition
        Grammar
        Have difficulty + -ing
        Have / has
        How many
        How much with be
        If only / wish about the past
        Imperatives
        Inversion
        Inversion after negative adverbials
        Inversion after not until
        Inversion: had it not been for
        Inversion: never before
        Inversion with little
        Inverted conditionals: should
        Irregular comparatives: better
        Irregular plural nouns
        Irregular plurals: woman/women
        It's (high) time + past simple
        It's the first time + present perfect
        It takes ... to
        Lest + should
        Let's + base verb
        Linking words: because / but / so
        Linking words: however
        Mixed conditionals
        Modal deduction
        Modals: don't have to
        Modals of deduction
        Modals of past deduction
        Modal verbs: must / mustn't
        Modal verbs: should
        Much / many
        Needn't have + past participle
        Neither of
        Non-defining relative clauses
        No sooner ... than
        Object pronouns
        Participle clauses
        Passive of make
        Passive reporting structures
        Passive voice: past simple
        Passive voice: present simple
        Passive voice with modals
        Past continuous
        Past continuous passive
        Past perfect
        Past perfect and past simple
        Past perfect continuous
        Past simple
        Past simple and past continuous
        Past simple: irregular verbs
        Past simple: negative
        Past simple: questions
        Past simple: regular verbs
        Past simple: was / were
        Phrasal verbs
        Plural nouns with -es
        Plural nouns with -s
        Possessive adjectives
        Possessive adjectives: our
        Possessive pronouns
        Possessive pronouns: mine
        Possessive 's
        Prepositions: at home
        Prepositions: next to
        Prepositions of place
        Prepositions of place: in
        Prepositions of place: under
        Prepositions of time
        Prepositions of time: in / on / at
        Prepositions of transport
        Preposition + whom
        Present continuous: affirmative
        Present continuous for the future
        Present continuous: questions
        Present perfect and past simple
        Present perfect continuous
        Present perfect: ever
        Present perfect: ever / never
        Present perfect: for / since
        Present perfect: gone / been
        Present perfect: just
        Present perfect: just / already / yet
        Present perfect passive
        Present perfect vs past simple
        Present simple
        Present simple and continuous
        Present simple: go
        Present simple: he / she / it + -s
        Present simple: negative
        Present simple: questions
        Present simple: spelling -ies
        Purpose: so as not to
        Quantifiers: enough
        Quantifiers: few
        Questions with do
        Question tags
        Question words
        Question words: how old
        Question words: who
        Reflexive pronouns
        Relative adverbs: reason why
        Relative adverb: whereby
        Relative clauses: where / whose
        Relative clauses: who / which
        Relative pronouns
        Remember + -ing
        Reported questions
        Reported speech: statements
        Result clauses: so / such
        Result clauses: too / enough
        Second and third conditionals
        Second conditional
        Short answers: does / doesn't
        Short answers with be
        Short answers with can
        Short answers with does
        So ... as to
        Some / any
        So / such
        So ... that
        Subject pronouns
        Subject pronouns: we
        Subjunctive
        Subjunctive after suggest / insist
        Subjunctive: be it ever so
        Such ... that
        Superlatives
        Superlatives: the most
        Telling the time
        There is: short answers
        There is / There are
        Third conditional
        This / that / these / those
        Time clauses: until
        Too / enough
        Too ... to
        Twice as ... as
        Used to
        Verb be: am
        Verb be: am / is / are
        Verb be: negative
        Verb be: questions
        Verb be: these + are
        Verb be: we + are
        Verb have
        Verb patterns
        Verb patterns: forget / remember / stop
        Verb patterns: gerund / infinitive
        Verb patterns: verb + -ing
        Verb patterns: want + to
        Verbs: raise / rise
        Was to have + past participle
        Whatever
        Whoever / whomever
        Wish + past simple
        Wish + would
        Word forms: aware
        Word forms: implementation
        Word forms: play / player
        Word forms: population
        Word forms: quiet
        Would rather / would sooner
        Zero conditional
        """;

    private const string VocabularyBank = """
        Adjectives: ambivalent
        Adjectives: derogatory
        Adjectives: -ed and -ing
        Adjectives: foolhardy
        Adjectives: funny
        Adjectives: impeccable
        Adjectives: inconsistent
        Adjectives: innovative
        Adjectives: irreparable
        Adjectives: sustainable
        Advice / advise
        Animals
        Animals: bird
        Animals: dog
        Animals: elephant
        Animals: fish
        Antonyms: age
        Antonyms: arrive / leave
        Antonyms: basic adjectives
        Basic adjectives
        Basic opposites
        Body: legs
        Clothes
        Clothes: hat
        Clothes: shoes
        Collocations
        Collocations: apply for
        Collocations: approach a problem
        Collocations: a talent for
        Collocations: business
        Collocations: catch a train
        Collocations: come into effect
        Collocations: compliments
        Collocations: denial
        Collocations: do / make
        Collocations: health
        Collocations: impact
        Collocations: make a decision
        Collocations: meet a deadline
        Collocations: money
        Collocations: pass an exam
        Collocations: raise awareness
        Collocations: reputation
        Collocations: save money
        Collocations: shift the blame
        Collocations: staunch supporter
        Collocations: take part in
        Collocations: take the bus
        Collocations: traffic jam
        Collocations: under scrutiny
        Collocations: waste time
        Collocations: weigh the pros and cons
        Collocations: work
        Colours
        Colours: colours
        Colours: green
        Compound nouns: side effect
        Confusing words: considerate
        Confusing words: effect / affect
        Confusing words: lend / borrow
        Confusing words: raise / rise
        Daily routine verbs
        Days and the week
        Days of the week
        Dependent prepositions
        Dependent prepositions: afraid of
        Dependent prepositions: interested in
        Dependent prepositions: jealous of
        Dependent prepositions: married to
        Dependent prepositions: praise for
        Dependent prepositions: proud of
        Dependent prepositions: responsibility
        Dependent prepositions: responsible for
        Dependent prepositions: result in
        Dependent prepositions: thank for
        Education: scholarship
        Environment
        Family members
        Family: parents
        Feelings
        Feelings: tired
        Fixed phrases: in case of
        Food and drink
        Food and drink: tea
        Food: bread
        Food: fruit
        Food groups
        Formal and informal words
        Formal vocabulary: assist
        Formal vocabulary: obtain
        Forms: sign
        Furniture: chair
        Health
        Health: aches
        Health: admitted to hospital
        Health: fever
        Hobbies and sports
        Hobbies: play
        Hotel: room
        Idioms
        Idioms: a piece of cake
        Idioms: courage
        Idioms: double-edged sword
        Idioms: hit the nail on the head
        Idioms: luck
        Idioms: once in a blue moon
        Idioms: secrets
        Idioms: sit on the fence
        Idioms: situations
        Idioms: the ball is in your court
        Idioms: weather
        Idioms: wishes
        Idioms: work
        Jobs
        Jobs: chef
        Jobs: pilot
        Jobs: teacher
        Money and prices
        Money verbs
        Months and time words
        Numbers 1 to 20
        Numbers: twenty
        Objects: clock
        Opposites: fast / slow
        Opposites: full / empty
        Opposites: happy / sad
        Opposites: old / new
        Opposites: up / down
        Parts of the body
        Parts of the body: eyes
        Parts of the body: fingers
        Parts of the body: nose
        Personality: kind
        Personality: optimistic
        Phrasal verbs
        Phrasal verbs: break
        Phrasal verbs: break down
        Phrasal verbs: call / put
        Phrasal verbs: come across as
        Phrasal verbs: come up with
        Phrasal verbs: deal with
        Phrasal verbs: environment
        Phrasal verbs: family
        Phrasal verbs: figure out
        Phrasal verbs: get
        Phrasal verbs: health
        Phrasal verbs: hurry up
        Phrasal verbs: lay off
        Phrasal verbs: look forward to
        Phrasal verbs: put off
        Phrasal verbs: run out of
        Phrasal verbs: sit down
        Phrasal verbs: take / put
        Phrasal verbs: technology
        Phrasal verbs: turn
        Phrasal verbs: turn down
        Phrasal verbs: wake up
        Phrasal verbs: work
        Places: airport
        Places: cinema
        Places in town
        Places: zoo
        Polite words: thank you
        Praise and blame
        Prepositions: in line with
        Rooms: bathroom
        Rooms in a house
        School: bag
        School: book
        School objects
        School subjects
        School verbs: study
        Seasons
        Shapes: round
        Shopping: clothes
        Shopping: cost
        Shopping: on sale
        Similar / same / different
        Synonyms: abundant / plentiful
        Synonyms: advanced
        Synonyms: attitude
        Synonyms: basic adjectives
        Synonyms: brave / courageous
        Synonyms: start / begin
        Synonyms: thorough
        Synonyms: tiny
        Tableware
        Technology: computers
        Time: months
        Times of the day
        Time words
        Time words: year
        Transport
        Transport: bicycle
        Transport: bus
        Travel: airport
        Travel: ticket
        Verbs: concentrate on
        Verbs: eat / drink
        Verbs: exacerbate
        Verbs: give
        Verbs: plummet
        Vocabulary
        Weather
        Weather: cold
        Word forms: adjectives
        Word forms: adverbs
        Word forms: friend
        Word forms: long / length
        Word forms: nouns
        Word forms: satisfy
        Word forms: willing
        Word meaning: advanced
        Word meaning: character
        Word meaning: community
        Word meaning: curtail
        Word meaning: diminish
        Word meaning: feelings
        Word meaning: people
        Word meaning: repair
        Word meaning: work
        Words for personality
        Work vocabulary: salary
        """;

    private const string ReadingBank = """
        Attitude
        Cause and effect
        Detail
        Detail: argument
        Detail: attitude
        Detail: colour
        Detail: comparison
        Detail: instruction
        Detail: job
        Detail: numbers
        Detail: opinion
        Detail: place
        Detail: price
        Detail: purpose of comparison
        Detail: reason
        Detail: recommendation
        Detail: result
        Detail: season
        Detail: time
        Detail: transport
        Detail: weather
        Inference
        Main idea
        Main idea: paragraph
        Purpose
        Sequence of events
        Vocabulary in context
        Writer's attitude
        Writer's conclusion
        """;

    private const string GrammarTags = """
        adjective-form
        article-a-an
        article-usage
        articles-a-an
        asking-price
        gerund-after-prefer
        infinitive-after-want-to
        infinitive-verb
        infinitive-verb-form
        infinitive-verb-structure
        missing-verb
        modal-verb-base-form
        modal-verb-should
        modal-verb-usage
        modal-verbs
        noun-clarity
        noun-usage
        passive-voice-purpose
        past-simple
        plural-noun
        plural-noun-general
        polite-request
        polite-request-negative
        preposition-time
        preposition-usage
        present-continuous
        present-continuous-field-of-study
        present-perfect
        present-perfect-experience
        present-perfect-first-time
        present-perfect-tense
        present-simple-habit
        present-simple-verb
        quantifier-usage
        quantifiers-uncountable
        question-formation
        question-structure
        question-word-order
        relative-clause
        sentence-structure
        short-answer-do
        singular-plural-noun
        subject-omission
        subject-pronoun-omission
        subject-verb-agreement
        subject-verb-agreement-has-have
        uncountable-noun
        uncountable-noun-article
        unnecessary-preposition
        verb-choice
        verb-complementation
        verb-pattern
        verb-phrase-construction
        verb-tense-usage
        verb-to-be
        want-someone-to
        want-to-infinitive
        wh-question-structure
        """;

    private const string VocabularyTags = """
        collocation
        time-expression
        verb-collocation
        vocabulary-choice
        word-choice
        """;

    private const string PronunciationTags = """
        pronunciation:/k/
        pronunciation:/l/
        pronunciation:/oʊ/
        pronunciation:/t/
        pronunciation:/v/
        pronunciation:/z/
        """;
}
