'use strict';

const fold = (value) => String(value || '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const numericTokens = (value) => (String(value || '').match(/\d+(?:[.,]\d+)*/g) || [])
  .map((token) => (/^\d+,\d+$/.test(token) ? token.replace(',', '.') : token.replace(/,/g, ''))).sort();

const ENTITIES = [
  { id: 'banxico', aliases: [/\bbanxico\b/, /\bbanco de mexico\b/, /\bmexican central bank\b/] },
  { id: 'cfe', aliases: [/\bcfe\b/, /\bcomision federal de electricidad\b/] },
  { id: 'pemex', aliases: [/\bpemex\b/, /\bpetroleos mexicanos\b/] },
  { id: 'inegi', aliases: [/\binegi\b/, /\binstituto nacional de estadistica\b/] },
  { id: 'sheinbaum', aliases: [/\bsheinbaum\b/] },
  { id: 'morena', aliases: [/\bmorena\b/] },
  // A legislative Finance Committee is not the executive finance ministry.
  // Ignore only its full Spanish name when detecting the ministry, then check
  // the committee independently so neither institution can replace the other.
  { id: 'hacienda', aliases: [/\bhacienda\b/, /\bshcp\b/, /\bfinance ministry\b/],
    exclude: /\bcomision de hacienda(?: y credito publico)?\b|\bfinance(?: and public credit)? committee\s*\(hacienda\)/g },
  { id: 'finance committee', aliases: [/\bfinance(?: and public credit)? committee\b/, /\bcomision de hacienda(?: y credito publico)?\b/] },
  { id: 'usmca', aliases: [/\busmca\b/, /\bt[-\s]?mec\b/] },
];
const EN_NEGATION = /\b(?:no|not|never|without|neither|cannot|unchanged|unregistered)\b|\bnon[-\u2010\u2011](?=[a-z])/i;
// The punctuated discourse marker "sin embargo," means however, not without.
// Remove only that marker from negation matching; other sin/no remain visible.
const ES_NEGATION = /\b(?:no|nunca|sin(?!\s+embargo\s*,)|ningun[oa]?|tampoco|sin cambios)\b/i;
// A lexical negative can become an explicit Spanish negative without changing
// meaning. Pair only the demonstrated predicates, in corresponding sentences or
// contrast clauses. Adding them to EN_NEGATION alone would let "untested" hide an
// unrelated Spanish "no", and matching anywhere would permit subject swaps.
const NEGATIVE_STATES = [
  // Lexical "free" expresses the same absence as "sin". Keep this to the
  // observed clause-final tariff-treatment pair, not arbitrary free/sin text.
  { strictScope: true, en: /\btariff[-\u2010\u2011]free treatment\b/g, es: /\bsin aranceles\b/g, affirmativeEn: /\b(?:tariff[- ]bearing|subject to tariffs)\b/, affirmativeEs: /\bcon aranceles\b/ },
  // Keep the observed election object, not a blanket regardless/sin exception.
  { strictScope: true, en: /\bregardless of the election outcome\b/g, es: /\bsin importar el resultado electoral\b/g, affirmativeEn: /\bdepend(?:s|ed|ing)? on\b/, affirmativeEs: /\b(?:depende[ns]?|dependiendo) de\b/ },
  { strictScope: true, en: /\bregardless of the midterm outcome\b/g, es: /\bsin importar el resultado de las elecciones intermedias\b/g, affirmativeEn: /\bdepend(?:s|ed|ing)? on\b/, affirmativeEs: /\b(?:depende[ns]?|dependiendo) de\b/ },
  // Only the observed clause-final perfect passive, not arbitrary no ... probado.
  { en: /\buntested\b/g, es: /\b(?:sin probar|aun no se ha probado(?=\s*(?:[.!?;]|$)))\b/g, affirmativeEn: /\btested\b/, affirmativeEs: /\bprobad[oa]s?\b/ },
  { en: /\bunresolved\b/g, es: /\bsin resolver\b/g, affirmativeEn: /\bresolved\b/, affirmativeEs: /\bresuelt[oa]s?\b/ },
  { en: /\bundetermined\b/g, es: /\bsin determinarse\b/g, affirmativeEn: /\bdetermined\b/, affirmativeEs: /\bdeterminad[oa]s?\b/ },
];
const negationParts = (value, language) => fold(value)
  .replace(/\b(?:u\.s\.|ee\.\s?uu\.|[ap]\.m\.)/g, (match) => match.replace(/\./g, '\uE000'))
  .split(language === 'en'
    ? /[.!?;]+(?=\s|$)|,?\s+\b(?:but|whereas|while|although|though)\b\s*/
    : /[.!?;]+(?=\s|$)|,?\s+\b(?:pero|mientras(?: que)?|aunque)\b\s*/)
  .map((part) => part.trim()).filter(Boolean);
const matchCount = (text, pattern) => (text.match(new RegExp(pattern.source, 'gi')) || []).length;
const explicitNegationFlags = (english, spanish) => [
  ...(EN_NEGATION.test(english) && !ES_NEGATION.test(spanish) ? ['negation was dropped in Spanish'] : []),
  ...(ES_NEGATION.test(spanish) && !EN_NEGATION.test(english) ? ['negation was introduced in Spanish'] : []),
];

function negationFlags(english, spanish) {
  const originalFlags = explicitNegationFlags(english, spanish);
  // Only exempt this demonstrated false positive. Preserve all other existing
  // behavior, including Spanish negative concord ("no ... ninguna").
  if (originalFlags.length !== 1 || originalFlags[0] !== 'negation was introduced in Spanish') return originalFlags;
  const states = NEGATIVE_STATES.filter((state) => matchCount(english, state.en));
  // This is an exception only for an observed explicit pair. Other paraphrases
  // (for example unresolved/pendiente) retain the existing gate's behavior.
  if (!states.some((state) => matchCount(fold(spanish), state.es))) return originalFlags;
  const perfectUntested = /\baun no se ha probado\b/;
  const enParts = negationParts(english, 'en');
  const esParts = negationParts(spanish, 'es');
  // Do not infer a correspondence when translators have rearranged the clauses.
  // The independent evidence audit still owns general subject/claim equivalence.
  if (enParts.length !== esParts.length) return originalFlags;
  for (let index = 0; index < enParts.length; index++) {
    const en = enParts[index];
    let es = esParts[index];
    // New exceptions stay closed when a modifier/state could migrate to a
    // coordinated/subordinate subject. Do not broaden the older lexical-state behavior.
    const newPair = states.some((state) => state.strictScope
      && (matchCount(en, state.en) || matchCount(es, state.es))) || perfectUntested.test(es);
    if (newPair && (/[,：:]|\b(?:and|or|nor|because|since|as|if|unless|when|where|whether)\b/.test(en)
      || /[,：:]|\b(?:y|o|ni|porque|pues|si|cuando|donde|ya que|a menos que)\b/.test(es))) return originalFlags;
    if (perfectUntested.test(es) && !/\buntested$/.test(en)) return originalFlags;
    for (const state of states.filter((state) => state.strictScope)) {
      if ((matchCount(en, state.en) || matchCount(es, state.es))
        && (!new RegExp(`${state.en.source}$`).test(en)
          || !new RegExp(`${state.es.source}$`).test(es))) return originalFlags;
    }
    // Different state types in one coordinated clause can exchange subjects while
    // preserving each count. Keep the original rejection when pairing is ambiguous.
    if (states.filter((state) => matchCount(en, state.en) || matchCount(es, state.es)).length > 1) return originalFlags;
    // A mixed positive/negative predicate in one clause can attach to different
    // subjects across "and/y" or "or/o". Do not grant this exception when that
    // attachment is ambiguous. Splitting every conjunction would split noun lists
    // in the real tariff receipt, so retain the original check in this case.
    // "probado" inside the exact negative phrase is not an affirmative claim.
    // Remove only recognized pairs for this check; unrelated affirmative claims
    // still block the exception (including a tested/untested subject swap).
    if (states.some((state) => (matchCount(en, state.en) || matchCount(es, state.es))
      && (state.affirmativeEn.test(en) || state.affirmativeEs.test(es.replace(state.es, ' '))))) {
      return originalFlags;
    }
    for (const state of states) {
      const enCount = matchCount(en, state.en);
      const esCount = matchCount(es, state.es);
      if (enCount !== esCount) return originalFlags;
      es = es.replace(state.es, ' ');
    }
    // English has no ordinary negation in this exception. Every Spanish negative
    // must belong to an aligned state pair; an extra "no" remains a rejection.
    if (ES_NEGATION.test(es)) return originalFlags;
  }
  return [];
}
const EN_PROPOSAL = /\b(?:proposal|proposed|proposes?|draft|would|could|may|might|plans? to|seeks? to)\b/i;
const ES_PROPOSAL = /\b(?:propuesta|propone|proponen|proyecto|anteproyecto|puede|pueden|podria|podrian|planea|busca|\w+ria|\w+rian)\b/i;
const EN_FINAL = /\b(?:approved|enacted|implemented|entered into force|took effect|is in force|final rule)\b/i;
const ES_FINAL = /\b(?:aprobo|aprobaron|aprobado|aprobada|promulgo|promulgaron|implemento|implementaron|entro en vigor|entraron en vigor|esta en vigor|regla definitiva|reforma definitiva)\b/i;
// Preserve genuine modals and completed actions elsewhere in the same field.
// These phrases have specific non-modal/non-final meanings in reporting.
const englishProposalText = (value) => String(value || '')
  .replace(/\b(?:in|since|during|through|until|before|after|by|from|of)\s+May\b/g, '')
  .replace(/\bMay\s+\d{1,4}\b/g, '')
  .replace(/\bcould not be reached\b/gi, '')
  // In an allocation, "of its ... plan to infrastructure" names a budget
  // and its destination. It is not the verb "plan to" plus an infinitive.
  // Require the allocation frame and observed noun destinations; keep the
  // surrounding text intact so genuine modals/proposals still trigger the gate.
  .replace(/(\ballocat(?:e[sd]?|ing)\s+\d+(?:\.\d+)?%\s+of\s+(?:its|the)\s+(?:(?!\bplans?\b)[^.!?;]){0,100}\b)plan(?=\s+to\s+(?:infrastructure and energy projects|innovation and venture capital)\b)/gi, '$1allocation');
const englishFinalText = (value) => String(value || '').replace(/\bif\s+approved\b/gi, '');
// Names and numbers can survive a translation even when its meaning is reversed.
// These pairs catch only clear opposites; neutral paraphrases remain valid.
const OPPOSITE_ACTIONS = [
  {
    label: 'increase/decrease',
    enPositive: /\b(?:rise|rises|rising|rose|risen|increase[ds]?|increasing|grow(?:s|ing)?|grew|grown|expand(?:s|ed|ing)?|raise[ds]?|raising|higher)\b/i,
    enNegative: /\b(?:fall|falls|fell|fallen|decrease[ds]?|decreasing|decline[ds]?|declining|drop(?:s|ped|ping)?|shrink(?:s|ing)?|shrank|reduce[ds]?|reducing|cut(?:s|ting)?|lower(?:s|ed|ing)?)\b/i,
    esPositive: /\b(?:subir|sube|subio|subieron|aumentar|aumenta|aumento|aumentaron|crecer|crece|crecio|crecieron|expandir|expande|expandio|elevar|eleva|elevo|incrementar|incrementa|incremento|mayor|mas alto|al alza)\b/i,
    esNegative: /\b(?:caer|cae|cayo|cayeron|bajar|baja|bajo|bajaron|disminuir|disminuye|disminuyo|disminuyeron|descender|desciende|descendio|declinar|declina|declino|reducir|reduce|redujo|redujeron|recortar|recorta|recorto|menor|mas bajo|a la baja)\b/i,
  },
  {
    label: 'approve/reject',
    enPositive: /\b(?:approve[ds]?|approving|adopt(?:s|ed|ing)?|enact(?:s|ed|ing)?|pass(?:es|ed|ing)?)\b/i,
    enNegative: /\b(?:reject(?:s|ed|ing)?|veto(?:es|ed|ing)?|block(?:s|ed|ing)?)\b/i,
    esPositive: /\b(?:aprueba|aprobo|aprobaron|adopta|adopto|adoptaron|promulga|promulgo|promulgaron|sanciona|sanciono)\b/i,
    esNegative: /\b(?:rechaza|rechazo|rechazaron|veta|veto|vetaron|bloquea|bloqueo|bloquearon)\b/i,
  },
  {
    label: 'uphold/overturn',
    enPositive: /\b(?:uphold(?:s|ing)?|upheld|affirm(?:s|ed|ing)?)\b/i,
    enNegative: /\b(?:overturn(?:s|ed|ing)?|invalidate[ds]?|invalidating|strike(?:s|ing)? down|struck down|annul(?:s|led|ling)?)\b/i,
    esPositive: /\b(?:confirma|confirmo|confirmaron|ratifica|ratifico|ratificaron|avala|avalo|avalaron)\b/i,
    esNegative: /\b(?:anula|anulo|anularon|invalida|invalido|invalidaron|revoca|revoco|revocaron)\b/i,
  },
  {
    label: 'start/stop',
    enPositive: /\b(?:start(?:s|ed|ing)?|begin(?:s|ning)?|began|launch(?:es|ed|ing)?|resume[ds]?|resuming|open(?:s|ed|ing)?|expand(?:s|ed|ing)?)\b/i,
    enNegative: /\b(?:stop(?:s|ped|ping)?|halt(?:s|ed|ing)?|suspend(?:s|ed|ing)?|cancel(?:s|led|ling)?|close[ds]?|closing|end(?:s|ed|ing)?|eliminate[ds]?|eliminating|abolish(?:es|ed|ing)?)\b/i,
    esPositive: /\b(?:iniciar|inicia|inicio|iniciaron|comenzar|comienza|comenzo|comenzaron|lanzar|lanza|lanzo|lanzaron|reanudar|reanuda|reanudo|reanudaron|abrir|abre|abrio|abrieron|expandir|expande|expandio)\b/i,
    esNegative: /\b(?:detener|detiene|detuvo|detuvieron|suspender|suspende|suspendio|suspendieron|cancelar|cancela|cancelo|cancelaron|cerrar|cierra|cerro|cerraron|terminar|termina|termino|terminaron|eliminar|elimina|elimino|eliminaron|suprimir|suprime|suprimio)\b/i,
  },
  {
    label: 'strengthen/weaken',
    enPositive: /\b(?:strengthen(?:s|ed|ing)?|appreciate[ds]?|appreciating|stronger)\b/i,
    enNegative: /\b(?:weaken(?:s|ed|ing)?|depreciate[ds]?|depreciating|weaker)\b/i,
    esPositive: /\b(?:fortalecer|fortalece|fortalecio|fortalecido|apreciar|aprecia|aprecio|mas fuerte)\b/i,
    esNegative: /\b(?:debilitar|debilita|debilito|debilitado|depreciar|deprecia|deprecio|mas debil)\b/i,
  },
];
// Association is weaker than causation even when names and numbers match.
// This narrow guard does not infer causality from the source headline: the two
// displayed languages must agree. Mixed causal/associational clauses remain the
// independent source audit's responsibility rather than guessing their subjects.
const EN_ASSOCIATION = /\b(?:linked to|associated with|tied to|correlated with|association (?:with|between))\b/;
const EN_CAUSATION = /\b(?:causes?|caused|causing|causation|causal|leads? to|led to|results? in|resulted in)\b/;
const ES_ASSOCIATION = /\b(?:vinculad[oa]s? (?:a|con)|asociad[oa]s? (?:a|con)|relacionad[oa]s? con|se (?:vincula|relaciona|asocia) con|correlacionad[oa]s? con|asociacion (?:con|entre))\b/;
const ES_CAUSATION = /\b(?:causa[nr]?|causo|causaron|causad[oa]s?|provoca[nr]?|provoco|provocaron|ocasiona[nr]?|ocasiono|ocasionaron)\b/;
function causalStrengthFlags(en, es) {
  // Sentence alignment keeps an unrelated causal claim from masking a changed
  // headline/claim in another sentence. Do not force alignment after reordering.
  const split = text => text.split(/[.!?;]+(?=\s|$)/).filter(Boolean);
  const enParts = split(en), esParts = split(es);
  const pairs = enParts.length === esParts.length ? enParts.map((part, i) => [part, esParts[i]]) : [[en, es]];
  return pairs.some(([a, b]) => EN_ASSOCIATION.test(a) && !EN_CAUSATION.test(a)
    && ES_CAUSATION.test(b) && !ES_ASSOCIATION.test(b))
    ? ['association became causation in Spanish'] : [];
}

const MONTHS = [
  ['january', 'enero'], ['february', 'febrero'], ['march', 'marzo'], ['april', 'abril'],
  ['may', 'mayo'], ['june', 'junio'], ['july', 'julio'], ['august', 'agosto'],
  ['september', 'septiembre'], ['october', 'octubre'], ['november', 'noviembre'], ['december', 'diciembre'],
];
const mentions = (text, entity) => entity.aliases.some((pattern) => pattern.test(
  entity.exclude ? text.replace(entity.exclude, ' ') : text,
));

function bilingualFidelityFlags({ english = '', spanish = '', evidence = [] } = {}) {
  const en = fold(english);
  const es = fold(spanish);
  const support = fold([english, ...evidence].join(' '));
  const flags = [];
  if (JSON.stringify(numericTokens(english)) !== JSON.stringify(numericTokens(spanish))) flags.push('numbers changed in Spanish');
  for (const entity of ENTITIES) {
    const inEnglish = mentions(en, entity);
    const inSpanish = mentions(es, entity);
    const inSupport = mentions(support, entity);
    if (inEnglish && !inSpanish) flags.push(`${entity.id} was dropped in Spanish`);
    if (inSpanish && !inSupport) flags.push(`${entity.id} was introduced in Spanish`);
  }
  flags.push(...negationFlags(english, spanish));
  flags.push(...causalStrengthFlags(en, es));
  if (EN_PROPOSAL.test(englishProposalText(english)) && !ES_PROPOSAL.test(es)) flags.push('proposal or uncertainty became final in Spanish');
  if (ES_FINAL.test(es) && !EN_FINAL.test(englishFinalText(english))) flags.push('completed action was introduced in Spanish');
  if (EN_FINAL.test(englishFinalText(english)) && !ES_FINAL.test(es)) flags.push('completed action became non-final in Spanish');
  for (const action of OPPOSITE_ACTIONS) {
    const enPositive = action.enPositive.test(en);
    const enNegative = action.enNegative.test(en);
    const esPositive = action.esPositive.test(es);
    // In numbered statutory citations, "bajo" means "under", not "fell".
    // Only neutralize this preposition for direction, leaving other checks and
    // genuine movement verbs in the same sentence intact.
    const esDirection = action.label === 'increase/decrease'
      ? es.replace(/\bbajo\s+la\s+seccion\s+(?=\d)/g, 'la seccion ')
      : es;
    const esNegative = action.esNegative.test(esDirection);
    if (enPositive && !enNegative && esNegative && !esPositive) flags.push(`${action.label} direction reversed in Spanish`);
    if (enNegative && !enPositive && esPositive && !esNegative) flags.push(`${action.label} direction reversed in Spanish`);
  }
  for (const [englishMonth, spanishMonth] of MONTHS) {
    const monthPattern = englishMonth === 'may' ? /\bMay\b/ : new RegExp(`\\b${englishMonth}\\b`, 'i');
    if (monthPattern.test(String(english)) && !new RegExp(`\\b${spanishMonth}\\b`, 'i').test(es)) {
      flags.push(`${englishMonth} was changed or dropped in Spanish`);
    }
  }
  return [...new Set(flags)];
}

module.exports = { bilingualFidelityFlags };
