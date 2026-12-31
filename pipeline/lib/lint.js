// lint.js — the deterministic gate on model-written lead summaries. Fable's Fork 1:
// voice is enforced by code, not hoped for in a prompt. Every LLM summary runs
// through this. A HARD failure (em-dash, hype word) triggers one regeneration; any
// remaining flags are annotated in the approval preview so the human gate is a
// 30-second scan, not a rewrite. Only applied to model output, never to source deks.

const HYPE = /\b(robust|dynamic|landscape|poised|leverage|unlock|game[- ]?changer|pivotal|thrilled|excited|cutting[- ]edge|state[- ]of[- ]the[- ]art|transformative|revolutioniz\w*|best[- ]in[- ]class|unprecedented|seamless|in today's world)\b/i;
// Only flag claims that reference OUR prior coverage (those need a cited issue date).
// In-article continuity that the article itself states ("a second straight meeting")
// is sourced and fine, so it is deliberately not matched here.
const CONTINUITY = /\b(last (week|issue)|as (we|this brief) (noted|reported|flagged|wrote)|prior issue|week\s+\d+\s+of|in our (last|prior)|we (noted|reported|flagged) (last|earlier))\b/i;
const HASDATE = /\b(20\d{2}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|W\d{2}|issue \d)\b/i;

// Country abbreviations are not sentence boundaries. Keep the same conservative
// punctuation split, but protect the two forms used by our bilingual reporting.
const sentences = (s) => String(s || '')
  .replace(/\b(?:U\.S\.|EE\.\s?UU\.|[ap]\.m\.)/g, (match) => match.replace(/\./g, '\uE000'))
  .split(/[.!?]+(?=\s|$)/)
  .map((x) => x.replace(/\uE000/g, '.').trim()).filter(Boolean);
const hasNumber = (s) => /\d/.test(s || '') || /\b(one|two|three|four|five|six|seven|eight|nine|ten|dozen|record|first|half|double|triple)\b/i.test(s || '');

// A prompt is not an accuracy gate. This guard is for REPORT copy that can reach a
// public surface without a line edit (event context and topic syntheses). It rejects
// style drift and, critically, any numeral the model did not receive in its inputs.
// We compare literal numeric tokens on purpose: silently rounding 3.37 to 3.4 is still
// a new claim and should be done by deterministic code, not prose generation.
const AI_TICS = /\b(delve|dive into|rich tapestry|vibrant|think of it as|let'?s unpack|the real story is|here'?s the thing|it turns out|remains to be seen|at the end of the day|isn'?t just\b[^.]{0,80}\bit'?s)\b/i;
// These are not necessarily false. They are editorial shortcuts that make a factual
// context line sound like a pundit or a model performing certainty. Public REPORT
// copy should state the supported consequence instead of announcing that it is the
// biggest, sharpest, central, or defining story. This is intentionally narrower than
// a general style checker: it protects the automated surfaces, not Alan's essays.
const EDITORIALIZING = /\b(biggest overhang|sharpest escalation|story of the moment|this is the print|freshest print|central (?:monetary |political |economic )?pivot|the whole [^.]{0,70}\b(?:rests|is an open question)|story is (?:still )?intact|first read on how|board is being set|a bet on|press(?:es|ed|ing)? [^.]{0,30} hard)\b/i;
// Vague newsroom abstractions are especially expensive on a short brief: they sound
// analytical without telling the reader who did what. Keep this list narrow and based on
// copy that has actually failed review.
const VAGUE_NEWSROOM = /\b(losing momentum|fiscal room|budgetary room|welfare commitments|signals? (?:a|the) broader shift|raises? (?:fresh )?questions|mounting pressure|evolving landscape|shaping expectations|maintain(?:s|ed|ing)? (?:its|a|the) [^.]{0,35} stance)\b/i;
// "Hawkish" and "dovish" compress a judgment, a direction and a comparison into one
// insider label. They are not inherently false, but they make a general reader guess:
// tighter than what, because of which part of the decision, and with what consequence?
// The Brief must state the rate action, guidance and reason in ordinary language.
const UNEXPLAINED_POLICY_LABEL = /\b(?:hawkish|dovish|hawkishness|dovishness)\b/i;
// Public copy must never narrate the prompt or the evidence fields. This exact class
// escaped the bounded repair on Aug. 27 as “The sourceTitle and sourceDek provide...”.
// It is neither a fact nor useful context, and exposing internal field names makes the
// automated page read like a broken editor rather than a finished publication.
const PROMPT_OR_SOURCE_NARRATION = /\b(?:source\s*title|source\s*dek|sourceTitle|sourceDek|report\s*evidence|reportEvidence|rejection\s*reasons|rejectionReasons|evidence\s+strings?|input\s+labels?)\b/i;
const VAGUE_ANALYSIS = /\b(could have implications|could impact|important to watch|will be important to watch|suggests? that|indicates? that|underscores? (?:the|a)|highlights? (?:the|a)|reflects? (?:a|the) broader|may signal|broader trend|complex picture|key takeaway)\b/i;
// These words evaluate an announcement without helping the reader understand it. They
// are especially dangerous in labelled analysis because the polish can disguise the
// absence of a denominator, mechanism, or decision. State the comparison instead.
const EMPTY_EVALUATION = /(?:\bthe\b[^.]{0,40}\b(?:number|deal|announcement)\b is (?:nice|good|big)|\b(?:this|that) (?:matters|is important)\b|\bgenuinely useful\b|\bgood news\b|\bbad news\b|\bworth watching\b|\bmeaningful development\b|\bimportant development\b)/i;
// A deterministic acronym expander once turned "state power utility CFE" into
// "state power utility Mexico's state power company". This is a grammar failure,
// not a taste call, so transformed public copy must never pass with two adjacent
// descriptions of the same institution.
const ENTITY_ALIAS_COLLISION = /\b(?:Mexican\s+utility|(?:state(?:-owned)?\s+)?(?:power|electric(?:ity)?)\s+(?:company|utility)|central bank|statistics agency|trade office)\s+(?:Mexico(?:'s|’s)|the US)\s+(?:state(?:-owned)?\s+)?(?:power|electric(?:ity)?|central|statistics|trade)[^.]{0,35}\b(?:company|utility|bank|agency|office)\b/i;
const SCALE_ANCHOR = /(?:%|\bshare\b|\baccounts? for\b|\bout of\b|\bof (?:the|that) (?:total|package|market|system|capacity|budget|economy)\b|\bcompared (?:with|to)\b|\brelative to\b|\broughly (?:a|one|two|three|four|five|\d)|\bcovered\b|\bexcluded\b|\bapplies only\b|\bfirst (?:package|round|award|project|test)\b)/i;
const ANNOUNCEMENT_NUMBER = /(?:[$€£]\s*\d|\b\d+(?:[.,]\d+)?\s*(?:billion|million|trillion|bn|mn|mw|mwh|gw|gwh)\b)/i;
const FIRST_PERSON = /\b(?:I|me|my|mine|we|our|ours)\b/i;
const canonicalNumericToken = (raw) => {
  let token = String(raw || '');
  // Spanish publishers use a dot as the thousands separator and a comma as the
  // decimal separator. Treat 1.500 and 1,500 as the same sourced count, and 3,12
  // and 3.12 as the same decimal. This is normalization only: 3.37 still cannot
  // become 3.4, and no arithmetic or rounding is allowed.
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(token)) token = token.replace(/[.,]/g, '');
  else if (/^\d+,\d+$/.test(token)) token = token.replace(',', '.');
  else if (token.includes(',') && token.includes('.')) {
    const decimal = token.lastIndexOf(',') > token.lastIndexOf('.') ? ',' : '.';
    token = token.replace(new RegExp(`\\${decimal === ',' ? '.' : ','}`, 'g'), '')
      .replace(decimal, '.');
  }
  return token.replace(/^0+(?=\d)/, '');
};
const numericTokens = (s) => (String(s || '').match(/\d+(?:[.,]\d+)*/g) || [])
  .map(canonicalNumericToken);

export function unsupportedNumericTokens(text = '', inputs = []) {
  const allowed = new Set(numericTokens((Array.isArray(inputs) ? inputs : [inputs]).join(' ')));
  return [...new Set(numericTokens(text).filter((token) => !allowed.has(token)))];
}

// Petroleum reporting uses Mbd/Mb/d inconsistently across publishers. For
// example, a Dec 2026 source used 322Mb/d to mean 322 thousand barrels/day,
// while a bilingual draft expanded it to 322 million. Literal numeral
// matching alone cannot catch this. Demand explicitly spelled-out evidence
// before a million-barrel daily rate is inferred from a single-M shorthand.
export function ambiguousOilRateFlags(text = '', inputs = []) {
  const evidence = (Array.isArray(inputs) ? inputs : [inputs]).join(' ');
  const shorthand = new Set([...evidence.matchAll(/\b(\d+(?:[.,]\d+)*)\s*M(?:b\/d|bd)\b/gi)]
    .map(match => canonicalNumericToken(match[1])));
  if (!shorthand.size) return [];
  const millionRates = value => new Set([...String(value).matchAll(/\b(\d+(?:[.,]\d+)*)\s*(?:millions?(?:\s+of)?\s+barrels?\s+(?:per\s+day|a\s+day|daily)|millones?\s+de\s+barriles?\s+(?:diarios?|al\s+d[ií]a|por\s+d[ií]a))\b/gi)]
    .map(match => canonicalNumericToken(match[1])));
  const spelledOut = millionRates(evidence);
  const unsupported = [...millionRates(text)].filter(value => shorthand.has(value) && !spelledOut.has(value));
  return unsupported.length ? ['ambiguous oil rate magnitude: single-M daily barrels does not establish millions'] : [];
}

// A year elsewhere in an article is not evidence for the end of a
// political term. Require the year in the term-ending clause itself.
// The independent evidence audit remains responsible for the actor and facts.
export function termEndYearFlags(text = '', inputs = []) {
  const normalize = value => String(value || '').normalize('NFD').replace(/\p{M}/gu, '');
  const years = value => [...normalize(value).matchAll(/\b(?:(?:[a-z]+['’]s|presidential|political|elected)\s+term|administration|mandato|sexenio|administracion|gobierno)\b[^.;!?]{0,70}\b(?:ends?|ended|concludes?|concluded|termina(?:ra|te|do)?|termine|conclu(?:ye|ya|ira|yo)|finaliza(?:ra|do)?|finalice)\s+(?:in|en|el ano)\s+(20\d{2})\b/gi), ...normalize(value).matchAll(/\b(?:termine|concluya|finalice)\s+(?:(?:el|la)\s+)?(?:mandato|sexenio|administracion|gobierno)\b[^.;!?]{0,45}\ben\s+(20\d{2})\b/gi)].map(m => m[1]);
  const claimed = years(text);
  if (!claimed.length) return [];
  const supported = new Set((Array.isArray(inputs) ? inputs : [inputs]).flatMap(years));
  return [...new Set(claimed.filter(y => !supported.has(y)))].map(y => 'unsupported political term end year: '+y);
}

const CONTEXT_STOP = new Set(['a', 'an', 'and', 'at', 'by', 'for', 'from', 'in', 'is', 'its', 'of', 'on', 'since', 'the', 'to']);
const contextTokens = (value) => String(value || '').toLowerCase()
  .replace(/annual price growth/g, 'inflation')
  .replace(/\b(?:eased|eases|fell|falls|fallen|slowed|slows|lower)\b/g, 'decline')
  .replace(/\b(?:lowest|low)\b/g, 'low')
  .replace(/[^a-z0-9.]+/g, ' ')
  .split(/\s+/)
  .filter((token) => token && !CONTEXT_STOP.has(token));

const PROPOSAL_EVIDENCE = /\b(?:anteproyecto|propuesta|iniciativa|plantea|propone|draft|proposal|proposed|would|seeks?|plans? to)\b/i;
const MODAL_ACTION = /\b(?:would|could|may|might|seeks? to|plans? to|aims? to|is expected to)\b/i;
const PROPOSAL_VERB_ACTION = /\bpropos(?:e|es|ed|ing)\b(?:\s+\w+ing\b|[^.;]{0,90}\b(?:to|that)\b)|\b(?:calls? for|asks?)\b[^.;]{0,90}\bto\b/i;
const PROPOSAL_SUBJECT_ACTION = /\b(?:proposal|draft|anteproyecto|reform)\b[^.;]{0,90}\b(?:set(?:s|ting)?|requir(?:e|es|ed|ing)|reduc(?:e|es|ed|ing)|eas(?:e|es|ed|ing)|soften(?:s|ed|ing)?|lower(?:s|ed|ing)?|ban(?:s|ned|ning)?|bar(?:s|red|ring)?|block(?:s|ed|ing)?|eliminat(?:e|es|ed|ing)|rais(?:e|es|ed|ing)|cut(?:s|ting)?|creat(?:e|es|ed|ing))\b/i;
const FINALIZING_DRAFT = /\b(?:approv(?:e|es|ed|ing)|pass(?:es|ed|ing)?|enact(?:s|ed|ing)?|adopt(?:s|ed|ing)?|implement(?:s|ed|ing)?)\b[^.;]{0,50}\b(?:the |a |an )?(?:proposal|draft|anteproyecto|reform)\b/i;
const MODAL_GOVERNS_FINALIZING = /\b(?:would|could|may|might|plans? to|aims? to|is expected to)\s*$/i;
const PROPOSAL_GOVERNS_FINALIZING = /\b(?:propos(?:e|es|ed|ing)|asks?)\b(?:[^.;]{0,80}\bto)?\s*$/i;
const COMPLETED_ACTION = /\b(?:approv(?:e|es|ed|ing)|pass(?:es|ed|ing)?|enact(?:s|ed|ing)?|adopt(?:s|ed|ing)?|implement(?:s|ed|ing)?|reduc(?:e|es|ed|ing)|eas(?:e|es|ed|ing)|soften(?:s|ed|ing)?|lower(?:s|ed|ing)?|revis(?:e|es|ed|ing)|set(?:s|ting)?|ban(?:s|ned|ning)?|bar(?:s|red|ring)?|block(?:s|ed|ing)?|requir(?:e|es|ed|ing)|eliminat(?:e|es|ed|ing)|rais(?:e|es|ed|ing)|cut(?:s|ting)?|launch(?:es|ed|ing)?|creat(?:e|es|ed|ing))\b/i;
const ENACTMENT_ASSERTION = /\b(?:(?:lawmakers|regulators|legislators|deputies|senators|authorities|officials|members|boards?|committees?|agencies|Congress|Senate|House)\s+(?:approve|pass|enact|adopt|implement)|approved|approves|passed|passes|enacted|enacts|adopted|adopts|implemented|implements|entered into force|enters into force|took effect|takes effect|is in force|aprobó|aprobaron|aprobado|aprobada|aprueba|aprueban|adoptó|adoptaron|implementó|implementaron|promulgó|promulgaron|entró en vigor|entra en vigor|publicó (?:el |un )?decreto)\b/gi;
const NONFINAL_EVIDENCE_PREFIX = /\b(?:would|could|may|might|will|if|unless|expected to|podr[ií]a|podr[ií]an|será|serían|deber[ií]a|deber[ií]an|si)\b[^.;]{0,45}$/i;
const ROLE_FAMILIES = [
  { copy: /\bpresident\b/i, evidence: /\b(?:president|president[ea])\b/i },
  { copy: /\bminister\b/i, evidence: /\b(?:minister|ministr[oa])\b/i },
  { copy: /\bgovernor\b/i, evidence: /\b(?:governor|gobernador[ae]?)\b/i },
  { copy: /\b(?:Banxico chief|central bank chief)\b/i, evidence: /\b(?:Banxico (?:chief|governor)|central bank (?:chief|governor)|gobernador[ae]? (?:de )?Banxico)\b/i },
  { copy: /\b(?:chief executive|CEO)\b/i, evidence: /\b(?:chief executive|CEO|director[ae]? general)\b/i },
];
const SUPERLATIVE_FAMILIES = [
  {
    copy: /\b(?:highest|largest)\b/i,
    evidence: /\b(?:highest|largest|m[aá]xim\w*|mayor|m[aá]s (?:alto|grande)\w*)\b/i,
  },
  {
    copy: /\b(?:lowest|smallest)\b/i,
    evidence: /\b(?:lowest|smallest|m[ií]nim\w*|menor|m[aá]s (?:bajo|pequeñ)\w*)\b/i,
  },
  {
    // "record" is also an ordinary noun in "official record" and "court record."
    // Treat it as a superlative only when the phrase claims a new/high/low result.
    copy: /\b(?:all-time|first-ever|new record|record(?:-high|-low)?\s+(?:\d|US\$|MX\$|\$|high|low|level|amount|number|total|increase|growth|exports?|imports?|sales?|profit|loss|tracking)|sets? (?:a )?record|breaks? (?:the |a )?record)\b/i,
    evidence: /\b(?:record|r[eé]cord|all-time|first-ever|por primera vez)\b/i,
  },
];
const escapeRegExp = (value) => String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function evidenceSupportsCurrentRole(evidence, family) {
  const re = new RegExp(family.evidence.source, `${family.evidence.flags.replace('g', '')}g`);
  for (const match of evidence.matchAll(re)) {
    const prefix = evidence.slice(Math.max(0, match.index - 12), match.index);
    if (!/(?:former|ex[- ]?)\s*$/i.test(prefix)) return true;
  }
  return false;
}

// A completed action elsewhere in a packet cannot finalize this claim. Keep the
// deterministic exception deliberately literal: only the same complete affirmative
// sentence can establish it here. Paraphrases and translations still need the
// ordinary factual review; do not guess actor or instrument identity from overlap.
// Sentence identity is not semantic proof: the independent audit must still read
// the surrounding evidence, including qualifications in other sentences.
function evidenceShowsEnactment(evidenceRows, claim) {
  const normalize = value => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const claims = sentences(claim);
  if (claims.length !== 1 || /[?¿]/.test(claim)) return false;
  const wanted = normalize(claims[0]);
  for (const row of evidenceRows) {
    // The sentence splitter drops question marks. Never turn a question into an
    // affirmative assertion through that normalization.
    if (/[?¿]/.test(row)) continue;
    for (const sentence of sentences(row)) {
      if (!wanted || normalize(sentence) !== wanted) continue;
      // Do not discard a denial, quotation or uncertainty later in the same
      // sentence merely because an earlier verb resembles an approval.
      if (/["“”«»]|(?:^|\s)['‘]|['’]$|n['’]t\b|\b(?:not|never|no|nunca|denied|denies|deny|niega|negó|if|unless|suppose|supposing|assuming|imagine|provided|would|could|may|might|will|expected|podría|podrían|será|serían|debería|deberían|si)\b/i.test(sentence)) continue;
      ENACTMENT_ASSERTION.lastIndex = 0;
      for (const match of sentence.matchAll(ENACTMENT_ASSERTION)) {
        const prefix = sentence.slice(Math.max(0, match.index - 55), match.index);
        if (!NONFINAL_EVIDENCE_PREFIX.test(prefix)
          && !/\b(?:not|never|no|nunca|denied|denies|deny|niega|negó)\b/i.test(prefix)) return true;
      }
    }
  }
  return false;
}

function nonfinalActionClaim(claim) {
  const finalizing = claim.match(FINALIZING_DRAFT);
  if (finalizing) {
    const before = claim.slice(0, finalizing.index);
    return MODAL_GOVERNS_FINALIZING.test(before) || PROPOSAL_GOVERNS_FINALIZING.test(before);
  }
  if (MODAL_ACTION.test(claim) || PROPOSAL_VERB_ACTION.test(claim)) return true;
  return PROPOSAL_SUBJECT_ACTION.test(claim);
}

function evidenceFidelityFlags({ title = '', context = '', inputs = [] }) {
  const flags = [];
  const evidenceRows = inputs.map((value) => String(value || '').trim()).filter(Boolean);
  const evidence = evidenceRows.join(' ');
  if (PROPOSAL_EVIDENCE.test(evidence)) {
    for (const claim of [title, ...sentences(context)]) {
      if (COMPLETED_ACTION.test(claim) && !nonfinalActionClaim(claim)
        && !evidenceShowsEnactment(evidenceRows, claim)) {
        flags.push('proposal or draft described as a completed action');
        break;
      }
    }
  }

  // If the source headline leads with a named person, generated copy may use the
  // surname or omit the biography. It may not replace that person with an unsupported
  // current office. This catches “Agustín Carstens” becoming “Banxico chief.”
  const named = evidenceRows
    .map((row) => row.match(/^([A-ZÁÉÍÓÚÑ][\p{L}.'’\-]+)\s+([A-ZÁÉÍÓÚÑ][\p{L}.'’\-]+)(?:,\s*|\s+)(?=[a-záéíóúñ])/u))
    .find((match) => match && !/^(?:El|La|Los|Las|The)$/i.test(match[1]));
  if (named) {
    const surname = new RegExp(`\\b${escapeRegExp(named[2])}\\b`, 'i');
    for (const claim of [title, ...sentences(context)]) {
      const family = ROLE_FAMILIES.find((item) => item.copy.test(claim));
      if (family && !surname.test(claim) && !evidenceSupportsCurrentRole(evidence, family)) {
        flags.push(`named source actor replaced by unsupported role: ${named[2]}`);
        break;
      }
    }
  }

  for (const family of SUPERLATIVE_FAMILIES) {
    const superlative = `${title} ${context}`.match(family.copy);
    if (superlative && !family.evidence.test(evidence)) {
      flags.push(`unsupported evidence qualifier: ${superlative[0]}`);
    }
  }

  // Quantity scope is part of a numeric claim. “Combined” cannot be inferred from a
  // nearby amount, and “each” cannot be inferred from an aggregate. Keep this limited
  // to money magnitudes so ordinary phrases such as “both chambers” or “combined with
  // higher investment” are never treated as quantity claims.
  const scopedMagnitude = (scope, { combined = false } = {}) => {
    const sentence = [title, ...sentences(context)].find((claim) =>
      scope.test(claim) && !(combined && /\bcombined with\b/i.test(claim)));
    if (!sentence) return null;
    const amount = sentence.match(/(?:US\$|MX\$|\$)?\s*(\d+(?:[.,]\d+)?)\s*(?:billion|million|trillion)\s*(?:dollars?|pesos?)?/i);
    return amount ? { sentence, amount: canonicalNumericToken(amount[1]) } : null;
  };
  const componentScope = /\b(?:each|both)\b/i;
  const aggregateScope = /\b(?:combined|aggregate|in total|totalled|totaled)\b/i;
  const componentClaim = scopedMagnitude(componentScope);
  const aggregateClaim = scopedMagnitude(aggregateScope, { combined: true });
  // Enforce scope only when public copy compares component and aggregate money claims.
  // A lone “both chambers approved a $5 billion budget” or “combined venture” is normal
  // prose, not a component-total assertion.
  if (componentClaim && aggregateClaim
      && componentClaim.sentence !== aggregateClaim.sentence
      && componentClaim.amount !== aggregateClaim.amount) {
    const componentEvidence = /\b(?:each|both|cada|ambos|ambas|per (?:person|victim|worker|resident)|on average|average of|en promedio|promedio de)\b/i;
    const aggregateEvidence = /\b(?:combined|aggregate|in total|total(?:led|ed)?|combinad[oa]s?|conjunto|en total|totales?|suma)\b/i;
    if (!componentEvidence.test(evidence)) flags.push('unsupported quantity scope: each/both');
    if (!aggregateEvidence.test(evidence)) flags.push('unsupported quantity scope: combined/total');
  }
  return flags;
}

// A context line earns its space only by adding a second sourced fact, comparison,
// mechanism or caveat. This catches the common model failure where the dek simply
// rewrites the headline with synonyms (for example, "inflation slows" becoming
// "annual price growth eased").
export function reportContextDistinct({ headline = '', context = '' }) {
  const title = new Set(contextTokens(headline));
  const body = new Set(contextTokens(context));
  if (!title.size || !body.size) return false;
  let overlap = 0;
  for (const token of body) if (title.has(token)) overlap++;
  return overlap / Math.min(title.size, body.size) < 0.75;
}

export function lintReportText({ text = '', inputs = [], maxWords = 45, maxSentences = 2, checkNumbers = true }) {
  const flags = [];
  const clean = String(text || '').trim();
  if (!clean) return { ok: false, flags: ['empty report text'] };
  if (/[—–]|(?:^|\s)--(?:\s|$)/.test(clean)) flags.push('em-dash');
  if (/;/.test(clean)) flags.push('semicolon');
  const hype = clean.match(HYPE); if (hype) flags.push(`hype: "${hype[0]}"`);
  const tic = clean.match(AI_TICS); if (tic) flags.push(`AI tic: "${tic[0]}"`);
  const editorial = clean.match(EDITORIALIZING); if (editorial) flags.push(`editorial shorthand: "${editorial[0]}"`);
  const vague = clean.match(VAGUE_NEWSROOM); if (vague) flags.push(`vague newsroom phrase: "${vague[0]}"`);
  const policyLabel = clean.match(UNEXPLAINED_POLICY_LABEL); if (policyLabel) flags.push(`unexplained monetary-policy label: "${policyLabel[0]}"`);
  const promptLeak = clean.match(PROMPT_OR_SOURCE_NARRATION); if (promptLeak) flags.push(`prompt or source narration: "${promptLeak[0]}"`);
  const collision = clean.match(ENTITY_ALIAS_COLLISION); if (collision) flags.push(`duplicated institutional label: "${collision[0]}"`);
  if (/\.{3}|…/.test(clean)) flags.push('ellipsis or truncated copy');
  const words = clean.split(/\s+/).filter(Boolean).length;
  if (words > maxWords) flags.push(`${words} words (cap ${maxWords})`);
  const count = sentences(clean).length;
  if (count > maxSentences) flags.push(`${count} sentences (cap ${maxSentences})`);

  if (checkNumbers) {
    const unsupported = unsupportedNumericTokens(clean, inputs);
    if (unsupported.length) flags.push(`unsupported number${unsupported.length === 1 ? '' : 's'}: ${unsupported.join(', ')}`);
    flags.push(...ambiguousOilRateFlags(clean, inputs));
    flags.push(...termEndYearFlags(clean, inputs));
  }
  return { ok: flags.length === 0, flags };
}

// One event, one publication gate. Model-curated rows, deterministic fallback rows,
// stored-ledger self-healing, and the final publication assertion all call this exact
// function. A weaker fallback gate is how raw feed ellipses reached the final validator
// and blocked the entire August 8 edition.
export function lintEventReport({ event = {}, inputs = [] }) {
  const title = String(event.title || '').trim();
  const context = String(event.why || event.context || '').trim();
  const report = lintReportText({
    text: `${title}. ${context}`,
    inputs,
    maxWords: 70,
    maxSentences: 3,
  });
  const flags = [...new Set([
    ...report.flags,
    ...evidenceFidelityFlags({ title, context, inputs }),
    ...slopFlags(event),
  ])];
  return { ok: flags.length === 0, flags };
}

// Analysis has a stricter job than report copy. A view must name a mechanism or
// tradeoff; a forecast must name an observable condition. These checks are narrow
// enough to run on generated Briefly explained fields without dictating the facts.
export const analysisNeedsScale = (inputs = []) => ANNOUNCEMENT_NUMBER.test(inputs.join(' '));

export function lintAnalysisText({ text = '', inputs = [], role = 'view', maxWords = 45, maxSentences = 2, requireScale = false, strictForecast = true, forbidFirstPerson = false, checkNumbers = true }) {
  const report = lintReportText({ text, inputs, maxWords, maxSentences, checkNumbers });
  const clean = String(text || '').trim();
  // Analysis is allowed to draw a narrow inference, but it is not allowed to change
  // the underlying actor, procedural stage, or direction of a sourced comparison.
  // Run the same evidence-fidelity rules used by factual report copy so a second model
  // is not required merely to catch "proposal" becoming "approved" or a former
  // official becoming the current office-holder.
  const flags = [...report.flags, ...evidenceFidelityFlags({ context: clean, inputs })];
  const vague = clean.match(VAGUE_ANALYSIS); if (vague) flags.push(`vague analysis: "${vague[0]}"`);
  const empty = clean.match(EMPTY_EVALUATION); if (empty) flags.push(`empty evaluation: "${empty[0]}"`);
  if (forbidFirstPerson && FIRST_PERSON.test(clean)) flags.push('first person is not part of the publication voice');
  if (role === 'view' && requireScale && !SCALE_ANCHOR.test(clean)) {
    flags.push('announcement number has no denominator or useful comparison');
  }
  if (role === 'prediction') {
    if (/^if\b[^.]{0,180},\s*whether\b/i.test(clean)) flags.push('watch item is grammatically incomplete');
    if (strictForecast) {
      // The public label is "What we're watching." A concrete next decision and the
      // observable fork it resolves is useful even when the sources do not support a
      // probability call. Require the test, not stock forecasting language.
      if (!/\b(if|unless|until|whether|would change|confirm|weaken|watch for)\b/i.test(clean)) flags.push('watch item has no observable next test');
    } else if (!/\b(watch|expect|base case|if|when|until|unless|next|would|should|confirm|weaken|appear|arrive|rise|fall|decline|increase|remain|begin|start)\b/i.test(clean)) {
      flags.push('forecast has no observable condition');
    }
  }
  return { ok: flags.length === 0, flags };
}

// ---- slop gate (Fable audit 2026-07-16): the hard, objective junk filter ----
// Distinct from the style lint above. lintReportText judges TASTE on model output
// (hype, tics, unsupported numbers) and triggers a regeneration. This judges whether
// a candidate is RAW SOURCE JUNK that must never publish and must be purged if already
// stored: untranslated source language, WordPress feed boilerplate, mid-sentence
// truncation, or a missing source link/date. The copy contract is clean English, one
// or two whole sentences, every item dated and linked. Failure = quarantine, never
// publish-raw. Seeded from the known 2026-07 fallback pollution as a regression set.
const FEED_BOILERPLATE = /\bla publicaci[oó]n\b|appeared first on|\bthe post\b|contin[uú]a leyendo|continue reading|read more|leer m[aá]s|\[\s*[…\.]{2,}\s*\]/i;
// Unambiguous Spanish function words + dead giveaways (mdp/mdd = millones de pesos/
// dólares). Cognates and single letters are excluded to avoid English false positives
// ("de" in "Círculo de Crédito" is one hit; the bar is two). Two or more = untranslated.
const SPANISH = /\b(de|del|la|el|los|las|un|una|unos|unas|por|con|que|para|se|su|sus|al|lo|m[aá]s|seg[uú]n|ante|entre|sobre|desde|hasta|pero|como|este|esta|estos|estas|ya|y|mdp|mdd|sexenio|arancel|aranceles|empresas?|gobierno|millones|d[oó]lar|d[oó]lares)\b/gi;
const spanishDominant = (s, threshold = 2) => (String(s || '').match(SPANISH) || []).length >= threshold;
const endsClean = (s) => /[.!?]["'”’)\]]?$/.test(String(s || '').trim());

// Objective slop flags for an event-log entry. `context`/`why` carries the public copy.
export function slopFlags(ev = {}) {
  const flags = [];
  const title = String(ev.title || '').trim();
  const body = String(ev.context || ev.why || '').trim();
  if (!title) flags.push('empty title');
  if (!ev.url) flags.push('no source link');
  if (!ev.date) flags.push('no date');
  if (FEED_BOILERPLATE.test(title + ' ' + body)) flags.push('feed boilerplate');
  if (/\.{3}|…/.test(title + ' ' + body)) flags.push('ellipsis or truncated copy');
  if (spanishDominant(title)) flags.push('non-English title');
  // "20,000 million dollars" is a calque of "20,000 millones de dólares": garbled in English
  // and ambiguous (Audit 2026-07-20: one reached the homepage as an Apollo headline).
  if (/\b\d{1,3},\d{3}\s+millions?\s+(?:dollars|pesos|d[oó]lares)/i.test(title + ' ' + body)) flags.push('money calque (N,000 million)');
  // Two short Spanish tokens can be part of a Mexican institution or legal title
  // inside otherwise English copy (for example, "Manual de Contabilidad"). Full
  // untranslated prose easily clears four; use the higher bar for sentence copy.
  if (body && spanishDominant(body, 5)) flags.push('non-English context');
  if (body && !endsClean(body)) flags.push('truncated context');
  return flags;
}
export const isSlop = (ev) => slopFlags(ev).length > 0;

// Returns { ok, hard, flags[] }. hard = a violation worth one regeneration attempt.
export function lintSummary({ summary = '', why = '' }) {
  const flags = [];
  let hard = false;
  const both = summary + ' ' + why;

  if (/[—–]|(?:^|\s)--(?:\s|$)/.test(both)) { flags.push('em-dash'); hard = true; }
  const hype = both.match(HYPE);
  if (hype) { flags.push(`hype: "${hype[0]}"`); hard = true; }

  const sN = sentences(summary).length;
  if (sN === 0) { flags.push('empty summary'); hard = true; }
  else if (sN > 3) flags.push(`${sN} sentences (want 2-3)`);

  if (summary && !hasNumber(sentences(summary)[0] || '')) flags.push('lede has no number');

  const wN = sentences(why).length;
  if (wN > 1) flags.push(`why is ${wN} sentences (want 1)`);

  if (CONTINUITY.test(both) && !HASDATE.test(both)) flags.push('continuity claim without a cited date');

  if (/\byou(r|rs|'re|’re)?\b/i.test(both)) flags.push("addresses the reader ('you')");

  return { ok: flags.length === 0, hard, flags };
}
