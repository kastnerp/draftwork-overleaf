/** Word lists behind Readability. English only, like the sentence splitter. */

const pairs = (lines: string): [string, string][] =>
  lines
    .trim()
    .split('\n')
    .map((line) => line.split('=').map((side) => side.trim()) as [string, string]);

const words = (text: string) => new Set(text.trim().split(/\s+/));

/** Longer wording and what usually does the same job. Technical terms with distinct STEM meanings (e.g. "remainder", "adjacent to", "terminate", "with respect to") are left out. */
export const SIMPLER = new Map(
  pairs(`
    a large number of = many
    a majority of = most
    a number of = several
    along the lines of = like
    as a consequence of = because of
    assist = help
    assisted = helped
    assisting = helping
    assists = helps
    at the present time = now
    at this point in time = now
    attempted to = tried to
    attempting to = trying to
    by means of = by
    cease = stop
    ceased = stopped
    ceases = stops
    commence = start
    commenced = started
    commences = starts
    commencing = starting
    despite the fact that = although
    due to the fact that = because
    during the course of = during
    elucidate = explain
    elucidates = explains
    endeavored to = tried to
    endeavoured to = tried to
    endeavoring to = trying to
    endeavouring to = trying to
    for the purpose of = for
    for the reason that = because
    has the ability to = can
    have the ability to = can
    henceforth = from now on
    in addition to = besides
    in close proximity to = near
    in excess of = more than
    in light of the fact that = because
    in order to = to
    in regard to = about
    in regards to = about
    in spite of the fact that = although
    in the event that = if
    in the near future = soon
    in the vicinity of = near
    is able to = can
    are able to = can
    notwithstanding = despite
    on a regular basis = often
    on the grounds that = because
    owing to the fact that = because
    prior to = before
    purchased = bought
    purchasing = buying
    subsequent to = after
    the majority of = most
    thereafter = then
    until such time as = until
    utilisation of = use of
    utilise = use
    utilised = used
    utilises = uses
    utilising = using
    utilization of = use of
    utilize = use
    utilized = used
    utilizes = uses
    utilizing = using
    was able to = could
    were able to = could
    with reference to = about
    with regard to = about
    with regards to = about
    with the exception of = except for
    conduct an analysis of = analyze
    conducted an analysis of = analyzed
    conducting an analysis of = analyzing
    perform an analysis of = analyze
    performed an analysis of = analyzed
    carry out an analysis of = analyze
    conduct an investigation of = investigate
    conducted an investigation of = investigated
    perform an evaluation of = evaluate
    performed an evaluation of = evaluated
    conduct an evaluation of = evaluate
    conducted an evaluation of = evaluated
    make a decision = decide
    made a decision = decided
    make an assumption = assume
    made an assumption = assumed
    make a comparison of = compare
    provide an explanation of = explain
    give an explanation of = explain
    provide a description of = describe
    give a description of = describe
    have an effect on = affect
    has an effect on = affects
    had an effect on = affected
    have an impact on = affect
    has an impact on = affects
    had an impact on = affected
    take into consideration = consider
    took into consideration = considered
    achieve a reduction in = reduce
    lead to an improvement in = improve
    result in an improvement in = improve
  `),
);

/**
 * Larry McEnerney / UChicago "Little Red Schoolhouse" patterns:
 * 1. Throat-clearing metadiscourse that delays the topic position.
 * 2. Zombie nominalizations ("the utilization of the") that bury who does what.
 * 3. Weak stress endings that waste the high-attention end of a sentence.
 * 4. Bare gap claims ("little is known about") without stating a cost/benefit to the reader.
 */
export const THROAT_CLEARING = [
  'it is (?:important|worth|interesting|useful|necessary) to (?:note|mention|point out|emphasize|stress|remember) that',
  'it should be (?:noted|mentioned|pointed out|emphasized|stressed) that',
  'it is worth (?:noting|mentioning|pointing out|emphasizing) that',
  'it can be (?:seen|observed|noted) that',
  'it goes without saying that',
  'needless to say',
];

export const NOMINALIZATIONS = [
  'the (?:utilization|utilisation|implementation|application|determination|characterization|characterisation|identification|investigation|examination|evaluation|assessment|formulation|establishment) of (?:the|a|an)',
];

export const WEAK_ENDINGS = /(?:,\s*|\s+)(?:etc\.|and so on\.|and so forth\.|among others\.|as mentioned (?:above|earlier|previously)\.|as noted (?:above|earlier|previously)\.|in general\.)$/iu;

export const BARE_GAPS = [
  'little is known about',
  'few studies have (?:examined|investigated|explored|addressed|considered)',
  'has received (?:little|limited|scant) attention',
  'has not (?:yet )?been (?:studied|investigated|explored|examined)',
  'remains (?:largely )?(?:unexplored|underexplored|understudied)',
  'there is a lack of (?:research|studies) on',
  'no (?:previous|prior) (?:study|studies|work|research) (?:has|have) (?:examined|investigated|explored|looked at)',
];

/** McEnerney (Writing Beyond the Academy): telling readers what the text "is about" leaves no role or value for the reader. */
export const DESCRIPTIVE_ABOUT = [
  'this (?:paper|article|study|essay|section|chapter|report) (?:is about|discusses|describes|outlines|deals with|reviews the topic of)',
  'the following (?:discussion|section|paper|essay|report) (?:outlines|describes|discusses|deals with)',
];

/** McEnerney (The Craft of Writing Effectively): declaring your own work "important" or "new/original" does not create value—problems do. */
export const SELF_IMPORTANCE = [
  'this important (?:study|paper|work|article|research|contribution)',
  '(?:a|an) (?:truly |highly )?(?:novel and original|original and novel)',
];

/** McEnerney (Craft): don't open sentence 1–2 with a textbook definition ("proving to a teacher you know the definition") or a grand martini-glass truism. */
export const DEFINITION_OPENING = /^(?:by definition\b|(?:[A-Z][\p{L}'’-]+(?:\s+[\p{L}'’-]+){0,5})\s+(?:is|are|can be|may be)\s+defined as\b)/u;

export const MARTINI_GLASS_OPENING = /^(?:throughout (?:human |recorded )?history\b|since (?:ancient|early|prehistoric) times\b|for (?:centuries|millennia)\b|in today['’]s (?:rapidly )?(?:changing|modern|global\w*|interconnected) world\b|over the (?:past|last) (?:few |several )?(?:decades|century),?\s+(?:[\p{L}-]+\s+){1,5}(?:has|have) (?:become|grown) increasingly (?:important|popular|widespread|common)\b)/iu;

/** McEnerney (Craft): locating the problem in the writer's own curiosity ("I was fascinated by...") instead of what readers value. */
export const WRITER_LOCATED_PROBLEM = [
  'we were (?:curious|interested|motivated|fascinated) (?:to|in|by)',
  'I (?:was|became|have always been) (?:fascinated|interested|curious) (?:in|by|to)',
  'our (?:personal )?(?:curiosity|fascination) (?:with|about|in)',
  'ever since I was (?:young|a student|a child)',
];

/**
 * Code-word families from McEnerney's blackboard exercises + Nobel Prize distinction:
 * 1. Community / shared stability ("widely", "accepted", "reported", "standard")
 * 2. Instability / tension ("nonetheless", "however", "although", "inconsistent", "anomaly")
 * 3. Conceptual stakes — what models/theories misjudge ("misestimates", "bias", "obscures", "clarifies")
 * 4. Pragmatic stakes — tangible cost, risk, harm, or usable tools ("cost", "risk", "crisis", "tools", "enables")
 */
export const COMMUNITY_SIGNAL = /\b(?:widely|accepted|established|standard|conventional\w*|tradition\w*|reported|consensus|canonical|common(?:ly)?|typical(?:ly)?|general(?:ly)?|existing|known|recognized|prevailing|entrenched|literature|practitioners|scholars|researchers|historians|economists|biologists|physicists|engineers|architects|planners|models|theories|toolkits)\b/giu;

export const INSTABILITY_SIGNAL = /\b(?:however|nonetheless|nevertheless|although|though|despite|yet|whereas|but|fails?|failure|cannot|inconsisten\w*|contradict\w*|paradox\w*|anomal\w*|diverg\w*|limit(?:ation|ations|ed|s)|bottleneck\w*|unresolved|uncertain\w*|challeng\w*|complicat\w*|contested|unrealistic|wrong|flaw\w*|shortcoming\w*|tension\w*|unable)\b|do(?:es)? not (?:provide|capture|account|resolve|explain|indicate)/giu;

export const CONCEPTUAL_STAKES_SIGNAL = /\b(?:bias\w*|mislead\w*|misestimat\w*|overestimat\w*|underestimat\w*|obscur\w*|inaccura\w*|unreliab\w*|clarif\w*|reproducib\w*|unexplained|misunderstand\w*|misinterpret\w*|conflate\w*|confound\w*)\b/giu;

export const PRAGMATIC_STAKES_SIGNAL = /\b(?:cost\w*|consequenc\w*|risk\w*|error\w*|prevent\w*|hinder\w*|imped\w*|degrad\w*|undermin\w*|wast\w*|infeasib\w*|vulnerable|fragil\w*|crisis|urgent|danger\w*|harm\w*|loss\w*|tools?|necessary|essential|critical|crucial|enabl\w*|allow\w*|improv\w*|reduc\w*|resolv\w*|unlock\w*|accelerat\w*)\b/giu;

export const COST_BENEFIT_SIGNAL = new RegExp(`${CONCEPTUAL_STAKES_SIGNAL.source}|${PRAGMATIC_STAKES_SIGNAL.source}`, 'giu');

/** Function and boilerplate words excluded when extracting Thematic Strings and orphan heading nouns. */
export const THEME_STOPLIST = words(`
  about above across after again against all almost along also although always among another any anyone anything around
  because before behind below between both build built can cannot case cases chapter clear clearly common compare compared
  conclusion conclusions consider considered could current data define defined definition describe described description
  design different discuss discussed discussion does done during each early effect effects either else enough equation
  equations especially even every example examples existing figure figures final finally find first follow following form
  found four from further general generally give given gives good great group groups have having here high higher however
  important include included includes including increase increased into issue issues itself just keep kept kind known large
  larger last later less level levels like likely line lines little long longer look looked made make makes many may maybe
  mean means method methodology methods might model models more most much must near need needed needs neither never next
  none nonetheless noted nothing number numbers often once only open order other others otherwise over overview paper part
  parts past percent perhaps period place point points possible present presented previous prior problem problems process
  provide provided provides public published question questions quite rather read real really recent recently related
  remain remains report reported research result results review right same second section sections seem seems seen several
  show showed shown shows side similar simple simply since small smaller some something sometimes specific state stated
  still study studies such summary system systems table tables take taken takes tell than that their them then there
  therefore these they thing things this those though three through throughout thus time times today together took toward
  towards true turn turned two under understand understood until upon using used uses usual usually value values various
  very view want well were what when where whereas whether which while within without work worked working works would year
  years
`);

export const GENERIC_HEADING_WORDS = words(`
  abstract acknowledgements acknowledgments analysis appendix approach background case conclusion conclusions data
  definitions design discussion evaluation experiments framework future implementation introduction limitation limitations
  literature material materials method methodology methods model modeling modelling motivation notation overview paper
  preliminaries problem related research results review scope section setup study summary supplementary system theory work
`);

/** Patterns for conversational puffery and intensifiers flagged in every audience mode, including Academic. */
export const QUALIFIERS = [
  'I (?:think|believe|feel|guess|suppose)',
  'we (?:think|believe|feel)',
  'in my (?:humble )?opinion',
  // "This kind of house" names a type; "it kind of works" hedges.
  '(?<!\\b(?:a|an|the|this|that|any|what|some|each|every|one|same|which|other|another|new|no) )(?:kind|sort) of',
  'more or less',
  'a bit',
  'maybe',
  'very',
  'quite',
  'super (?=\\p{Ll})',
  // Not the adjective: "a just society".
  '(?<!\\b(?:a|the|more|most|and) )just',
];

/** Deliberate epistemic/conditional hedges allowed in Academic mode (flagged only in Accessible, Standard, and Technical modes). */
export const NON_ACADEMIC_HEDGES = [
  'it seems(?: that)?',
  '(?:seems?|appears?) to',
  'rather(?! than)',
  'to some extent',
  'perhaps',
  'somewhat',
];

/**
 * Conversational intensifiers, editorializing/presumptuous stance adverbs, and vague filler adverbs
 * that pad or undercut academic prose (MLA Style Center / Caplan / McEnerney).
 * In Academic mode, ONLY these `-ly` adverbs are flagged so conjunctive transitions, scope/precision adverbs,
 * epistemic calibration, and scientific `-ally`/`-ically` terms earn their keep without false alarms.
 */
export const ACADEMIC_ADVERBS_TO_CUT = words(`
  actually admittedly amazingly astonishingly awfully badly basically blatantly certainly clearly crazily curiously
  definitely dreadfully easily enormously essentially exceedingly exceptionally extraordinarily extremely fairly
  fortunately frankly greatly happily honestly hopefully horribly hugely immensely incredibly indisputably insanely
  interestingly ironically literally loudly luckily manifestly massively mercifully merely naturally needlessly
  nicely obviously oddly patently plainly predictably quietly radically really regrettably remarkably sadly
  seriously shockingly simply slowly strikingly suddenly surely surprisingly terribly thankfully thoroughly totally
  tremendously truly truthfully unbelievably undeniably undoubtedly unluckily unquestionably unsurprisingly
  utterly vastly virtually wildly wonderfully
`);

/**
 * End in -ly without being adverbs, invert truth conditions (rarely/hardly/barely/scarcely),
 * link clauses logically (consequently/similarly/conversely), set precision & scope (specifically/explicitly/subsequently),
 * or carry quantitative/methodological meaning in technical prose.
 */
export const NOT_ADVERBS = words(`
  ally anomaly apply assembly belly billy bodily bully burly butterfly chilly comely comply costly courtly cowardly cuddly curly daily
  deadly disorderly dragonfly early earthly elderly emily family fatherly folly friendly ghastly ghostly gnarly godly grisly
  heavenly hilly holly homely homily hourly imply italy jelly jolly july kelly kindly leisurely lily likely lively lonely lovely
  manly melancholy molly monopoly monthly motherly multiply nightly oily only orderly polly quarterly rally rely reply sally
  scholarly shapely sickly silly sisterly brotherly slovenly stately steely supply surly tally timely ugly unfriendly unholy
  unlikely unruly weekly wily womanly woolly wooly worldly wrinkly yearly
  barely hardly rarely scarcely seldom
  accordingly additionally alternatively analogously collectively consequently contrarily conversely correspondingly
  equivalently finally firstly fourthly incidentally jointly nevertheless nonetheless secondly similarly thirdly ultimately
  broadly chiefly comparatively currently directly especially exclusively explicitly formerly implicitly indirectly
  initially mainly narrowly notably originally particularly permanently predominantly presently previously primarily
  privately publicly reciprocally separately solely specifically strictly subsequently temporarily
  aerodynamically algorithmically analytically approximately architecturally asymptotically axially bilaterally canonically
  causally chemically climatologically clinically computationally conditionally conformally consistently continuously
  deterministically diagonally dimensionally dynamically ecologically economically electrically electromagnetically empirically
  environmentally experimentally exponentially formally functionally genetically geographically geometrically globally
  heuristically historically horizontally hydrodynamically hydrologically identically independently inductively inherently
  internationally inversely iteratively kinematically legally lexically linearly locally longitudinally mathematically
  mechanically meteorologically methodologically microclimatically minimally molecularly monotonically morphologically
  mutually nationally nominally nonparametrically normally numerically observationally optically optimally orthogonally
  parametrically partially periodically physically physiologically politically probabilistically proportionally qualitatively
  quantitatively radially randomly recursively regionally relatively respectively sequentially significantly simultaneously
  spatially statically statistically stochastically structurally substantially surgically symmetrically syntactically
  systematically temporally theoretically thermally thermodynamically topologically uniformly uniquely variationally vertically
`);

/** End in -ed after "is" or "was" and describe a state, not something done to the subject. */
export const NOT_PASSIVE = words(`
  advanced ashamed based beloved bored complicated concerned delighted detailed determined embed excited experienced frightened gifted
  hundred indebted indeed interested limited located married naked need organized organised pleased red related retired sacred satisfied
  scared seed skilled sophisticated speed supposed surprised talented tired used varied wicked worried
`);

export const IRREGULAR_PARTICIPLES = words(`
  beaten begun bent bitten blown borne bought bound bred broken brought built burnt cast caught chosen cut dealt done drawn driven dug
  eaten fed felt flown forbidden forgiven forgotten fought found frozen given grown heard held hidden hit hung hurt kept known laid led
  left lent lit lost made meant met mistaken misunderstood outdone overseen overthrown paid proven put read rebuilt rewritten ridden
  said seen sent set sewn shaken shot shown shut sold sought sown spent split spoken spread spun stolen struck stuck sung sunk
  swept sworn taken taught thought thrown told torn undertaken understood withdrawn withheld won worn woven written
`);

/** Informal contractions flagged as writing issues only when the audience is Academic. Possessives ("Newton's") are never listed here. */
export const CONTRACTIONS = new Map(
  pairs(`
    aren't = are not
    can't = cannot
    couldn't = could not
    didn't = did not
    doesn't = does not
    don't = do not
    hadn't = had not
    hasn't = has not
    haven't = have not
    here's = here is
    isn't = is not
    it's = it is
    let's = let us
    mustn't = must not
    shouldn't = should not
    that's = that is
    there's = there is
    they'll = they will
    they're = they are
    they've = they have
    wasn't = was not
    we'll = we will
    we're = we are
    we've = we have
    weren't = were not
    won't = will not
    wouldn't = would not
  `),
);

/** Unambiguous academic grammar, idiom, and spelling slips with deterministic replacements. */
export const ACADEMIC_SLIPS = new Map(
  pairs(`
    accomodate = accommodate
    accomodated = accommodated
    accomodates = accommodates
    arguement = argument
    arguements = arguments
    assymetric = asymmetric
    assymetrical = asymmetrical
    based off of = based on
    based off = based on
    comprise of = comprise
    comprised of = composed of
    comprises of = comprises
    comprising of = comprising
    consistant = consistent
    correspondance = correspondence
    definately = definitely
    enviroment = environment
    enviromental = environmental
    equally as = equally
    independant = independent
    independantly = independently
    independent from = independent of
    independently from = independently of
    irregardless = regardless
    it allows to = it allows us to
    neccessary = necessary
    occured = occurred
    occurence = occurrence
    occurences = occurrences
    occuring = occurring
    orthoganal = orthogonal
    quantitiy = quantity
    reason is because = reason is that
    reason was because = reason was that
    recieve = receive
    recieved = received
    recieves = receives
    seperate = separate
    seperated = separated
    seperately = separately
    seperates = separates
    that allows to = that allows us to
    this allows to = this allows us to
    threshhold = threshold
    which allows to = which allows us to
  `),
);

/** Redundant pleonasms, modified absolutes ("completely unique"), and redundant verb+adverb pairs ("collaborate together"). */
export const TAUTOLOGIES = new Map(
  pairs(`
    absolutely certain = certain
    absolutely essential = essential
    absolutely identical = identical
    absolutely impossible = impossible
    absolutely necessary = necessary
    advance forward = advance
    advanced forward = advanced
    basic fundamentals = fundamentals
    briefly summarize = summarize
    briefly summarized = summarized
    briefly summarizes = summarizes
    close proximity = proximity
    collaborate together = collaborate
    collaborated together = collaborated
    collaborating together = collaborating
    combine together = combine
    combined together = combined
    combining together = combining
    completely destroyed = destroyed
    completely eliminate = eliminate
    completely eliminated = eliminated
    completely eliminates = eliminates
    completely empty = empty
    completely full = full
    completely identical = identical
    completely impossible = impossible
    completely unanimous = unanimous
    completely unique = unique
    consensus of opinion = consensus
    each and every = each
    end result = result
    end results = results
    entirely complete = complete
    entirely identical = identical
    entirely unique = unique
    exact same = same
    first and foremost = first
    fuse together = fuse
    fused together = fused
    future plans = plans
    join together = join
    joined together = joined
    merge together = merge
    merged together = merged
    merging together = merging
    mix together = mix
    mixed together = mixed
    mutual cooperation = cooperation
    past history = history
    plan ahead = plan
    planned ahead = planned
    proceed forward = proceed
    proceeded forward = proceeded
    protrude outward = protrude
    protrudes outward = protrudes
    quite unique = unique
    repeat again = repeat
    repeated again = repeated
    return back = return
    returned back = returned
    revert back = revert
    reverted back = reverted
    shout loudly = shout
    shouted loudly = shouted
    shouting loudly = shouting
    sum total = total
    summarize briefly = summarize
    summarized briefly = summarized
    totally identical = identical
    totally unique = unique
    truly unique = unique
    very unique = unique
    whisper quietly = whisper
    whispered quietly = whispered
  `),
);
