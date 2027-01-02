import { unsupportedNumericTokens } from './lint.js';
import backgroundEvidence from './background-evidence.cjs';

// A source can identify a recurring measurement without giving the next release date.
export const WATCH_EVIDENCE_CONTRACT = 'If the evidence identifies an ongoing named measurement but no confirmed date, use the next update of that same series and state which sourced measures to compare, without adding a date or asserting an outcome. Example: for a report breaking foreign direct investment into new investment and reinvested profit, watch whether the share of new investment rises relative to reinvested profit in the next report. Do not restate an analyst’s interpretation as the watch. For a rule that changes a specific requirement, the first affected filing or transaction is an observable test: ask whether it follows the documented new requirement. This is an implication, not a claim that a filing, audit or decision has been scheduled. Cite the rule. For a proposed financing or policy decision, ask whether the announced proposal becomes a signed agreement or final decision, and cite the article describing the proposal. No firm date is needed. For a reported rise in platform operating costs, ask whether the platform changes merchant commissions, citing the article that identifies those commissions as a possible consequence. When ministries agree to discuss removing trade barriers, the meeting itself does not establish market access: watch for official authorization of the named export protocol, without inventing a deadline or export target. For a measure that extends an existing rule, ask whether the rule is renewed or amended before its cited expiry, not whether unrelated proposed reforms pass. These are conditional tests, not assertions of future events. Return a nonempty bilingual watch and at least one exact cited evidence ID when the source supports such a test. Never invent a milestone or condition. If no checkable next result grounded in the evidence exists, leave the watch empty.';

export const STORY_FIELDS = Object.freeze(['headline', 'dek', 'background', 'view', 'watch']);

// Draft below the release ceilings so counting and translation have room. These
// are writing targets, never substitutes for the deterministic publication gate.
export const FIELD_REPAIR_CONTRACTS = Object.freeze({
  headline: 'Shortest accurate account. Aim for 8–14 English words and one sentence. Hard limits: 20 English words, 24 Spanish words, one sentence in each language.',
  dek: 'Add one sourced fact beyond the preserved headline. Aim for 25–35 English words and one sentence. Hard limits: 45 English words and two sentences; 65 Spanish words and three sentences.',
  background: 'Explain this story with concrete sourced context, citing an independent non-calendar record when supplied. Calendar-only metadata establishes timing, not independent background context. Define unfamiliar terms before use; keep useful depth. Aim for 20–35 English words in one or two sentences. Hard limits: 55 English words, 65 Spanish words, three sentences in each language.',
  view: 'Explain the supported mechanism, consequence and evidence limits in familiar words, after the background. Avoid generic advice and caveat-heavy statistics. Aim for 20–35 English words in one or two sentences. Hard limits: 55 English words, 65 Spanish words, three sentences in each language.',
  watch: `Name a sourced next decision, release or result and the observable test it resolves. ${WATCH_EVIDENCE_CONTRACT} Aim for 20–35 English words. Hard limits: 55 English words, 65 Spanish words, three sentences in each language.`,
});

// A missing story still gets exactly the former 1,300-token unit allowance.
// Partial repairs reserve only their output, without adding a model call.
const FIELD_TOKEN_ALLOWANCE = Object.freeze({ headline: 140, dek: 260, background: 300, view: 300, watch: 300 });
const object = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const owns = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
// The repair call sometimes copied the rejected English and Spanish verbatim.
// Make the diagnosed failure actionable without changing the evidence gate or
// its reference requirements. Use concise, source-grounded replacement clauses.
export function repairStrategies(field, reasons = []) {
  const flags = reasons.join(' ');
  const guidance = [];
  if (/semicolon/i.test(flags)) guidance.push('Write a new single-clause headline describing the main verified development, without a semicolon or secondary announcement.');
  if (/words \(cap|sentence|too long|bytes/i.test(flags)) guidance.push('Rebuild from one sourced fact or comparison in a short sentence, omitting secondary details. Aim well below the field limit rather than shortening the rejected text by one word.');
  if (/unsupported numbers?|numbers changed in Spanish/i.test(flags)) guidance.push('Do not round an exact decimal total, sum table rows, reconstruct an unstated comparison-period quantity or turn a mixed written-and-digit amount into a decimal or thousands-separated numeral. If the body states an exact year-over-year or month-over-month percentage, use that sourced percentage with its observation period and unit in both languages instead of the rejected amount. Otherwise omit the unsupported number and keep a directly supported qualitative statement. The allowedNumericValues list is not itself evidence.');
  if (/unsupported political term end year/i.test(flags)) guidance.push('The article may give a year for an unrelated event, not the end of a political term. Keep the sourced relative timing after the named administration concludes / después de que concluya la administración nombrada and the attributed repayment share or amount, but omit any explicit year unless the cited clause explicitly states that term end. Do not replace the rejected year with a guessed one.');
  if (/ambiguous oil rate magnitude/i.test(flags)) guidance.push('Do not expand single-M petroleum rate shorthand (Mb/d or Mbd) to million barrels per day. Unless the cited source spells out the unit for that amount, omit the ambiguous quantity and report a distinct explicitly sourced comparison or percentage with its period and actor. Preserve the same units and uncertainty in Spanish.');
  if (/direction reversed|negation was/i.test(flags)) guidance.push('Rewrite the English and Spanish together with the same explicit subject, verb, direction and degree of certainty. Prefer rise/increase and subir/aumentar, fall/decrease and caer/disminuir, and explicit not/no for a negative claim. Avoid ambiguous bajo for low or under; use de conformidad con only when source-supported.');
  if (/negation was introduced in Spanish|negation was dropped in Spanish/i.test(flags)) guidance.push('When evidence says an event went unreported or unexamined and Spanish uses no se reportó or no se investigó, rewrite both with explicit negative verbs: was not reported or investigated / no se reportó ni investigó. Preserve whether each action actually occurred and keep source attribution. Do not remove a real negative or introduce a new one to match surface words. If the cited evidence specifically calls a resource unconventional natural gas (gas natural no convencional), use the equivalent non-conventional natural gas / gas natural no convencional in both languages; do not remove the resource category or change its meaning.');
  if (field === 'headline' && /negation was introduced in Spanish|negation was dropped in Spanish/i.test(flags)) guidance.push('When the article describes an unlicensed professional and the Spanish says sin licencia or sin autorización, use the explicit paired form professional without a license / profesional sin licencia, or professional without authorization / profesional sin autorización, only to the extent stated in the source. Preserve the exact occupation, jurisdiction and attribution, and do not imply a conviction if the source reports allegations.');
  if (/negation was dropped in Spanish/i.test(flags)) guidance.push('If the source declares days when administrative deadlines do not run, use the explicit matched pair days when deadlines do not run / días en que no corren los plazos. Preserve the affected procedure and scope, not an assertion that the office closes.');
  if (/\b(?:cfe|pemex|inegi|banxico|imss|sat|condusef|profeco) was (?:introduced|dropped) in Spanish/i.test(flags)) guidance.push('Keep the same source-backed institution acronym in both languages, optionally expanded consistently; do not add a different institution or omit the actor.');
  if (field === 'background' && /empty report text|Spanish translation is empty/i.test(flags)) guidance.push('Select one concrete context fact from the supplied independent context record, or the article body if no independent record was supplied. Cite its exact evidence ID in backgroundRefs, with the same fact in both languages. Do not fill the field with a guess.');
  if (field === 'watch' && /calendar date precision or certainty is unsupported/i.test(flags)) guidance.push('Remove the rejected day or date range if the cited calendar record is only approximate. Preserve only the verified precision, such as the named summit in mid-December, or use the named summit without a date. Ask whether the specific proposed agreement is signed and which sourced provisions it includes; do not claim signing is scheduled or infer a new deadline.');
  if (/proposal or draft described as a completed action|completed action was (?:introduced|removed) in Spanish/i.test(flags)) guidance.push('State only the verified stage of the named action. If the field mixes a final action and an earlier proposal, replace it with one supported claim at a single stage rather than reusing the mixed clause. A committee can approve a fiscal opinion or other intermediate document without approving the bill itself; name the document actually voted on, not the bill, and preserve the conditional status in both languages. If a source models a hypothetical conversion or proposed project, keep the estimates explicitly conditional and attributed, and omit a separate completed policy or tax assertion from that field unless the legally operative status is independently evidenced. Do not imply the modeled output or jobs have already occurred.');
  if (field === 'background' && /proposal or draft described as a completed action/i.test(flags)) guidance.push('Discard the rejected multi-policy paragraph. Use one concrete non-stage context fact supported by the article or an exact backgroundContextIds record; do not repeat a disputed implementation date, headcount estimate or unrelated wage or trade-policy assertion just to fill the field.');
  if (field === 'background' && /proposal or draft described as a completed action/i.test(flags) && /independent source/i.test(flags)) guidance.push('Replace the entire paragraph using one explicitly attributed fact from a supplied backgroundContextIds record, not the minimum-wage amount or statutory-floor assertion already stated in the lead. For payroll coverage, an independent source may describe how timekeeping could let the tax authority compare overtime worked with payroll reporting. Cite that exact record and preserve the possibility and attribution; do not promise a tax audit or describe the analysis as an enacted measure.');
  if (field === 'view' && /proposal or draft described as a completed action/i.test(flags)) guidance.push('For wage and hours coverage, do not repeat a workweek reduction or convert a conditional hourly-cost estimate into a realized outcome; do not attribute a calculation to a resolution when an analyst or publication made it. Instead explain one supported payroll comparison: for commission pay, compare combined base and variable earnings with the applicable minimum; for piece-rate pay, compare the amount earned at the sourced normal output with the floor. Choose only a mechanism explicitly described by the cited source, avoid invented amounts and keep English and Spanish aligned.');
  if (field === 'watch' && /empty report text|Spanish translation is empty|watch item has no observable next test|invalid (?:repair )?evidence references|missing or invalid bilingual repair/i.test(flags)) guidance.push('For an empty watch, look first for an explicit next procedural stage in the cited body (for example, whether the receiving committee advances the measure after a fiscal opinion was referred to it). If the source names an ongoing index or recurring operational series (for example, monthly oil production or reservoir storage), compare the same explicitly sourced measure in the next published reading without inferring a date. In either case write a short conditional test in both languages and include the exact article evidence ID. If neither is supported, leave the field empty for rejection rather than invent one.');
  if (field === 'watch' && /invalid (?:repair )?evidence references|empty report text|Spanish translation is empty/i.test(flags)) guidance.push('For a reported legal dispute or public investigation, use the next named procedural action, such as assignment of a pending case to a judge, only if the article identifies that unresolved action. For election reporting, use a sourced upcoming decision or contest and ask whether the stated condition changes. Return the bilingual conditional test with the one exact evidence ID; if the article offers no checkable next action or named outcome, keep the unit rejected rather than inventing a milestone.');
  if (field === 'watch' && /numbers changed in Spanish|changed or dropped in Spanish/i.test(flags)) guidance.push('Discard the compound comparison. Use one observable conditional test of the named series in its next published reading, without adding a month, year, baseline number or numerical forecast unless necessary for the test. If a date is essential and sourced, preserve the same month and year explicitly in both languages. Example: Watch whether core inflation falls in the next monthly INPC report / Observar si baja la inflación subyacente en el próximo informe mensual del INPC. Do not ask whether twice.');
  if (field === 'headline' && /unsupported numbers?/i.test(flags)) guidance.push('When an unsupported date or amount occurs in a regulatory headline, restart from this story’s lead article title and operative clause, including the exact regulated entity and action. Do not merely remove the numeral from a headline borrowed from another notice. Distinguish commercial banks from savings and loan cooperatives, and sustainability reporting from accounting authorization. If the lead does not support that subject, replace the subject and action, not just the date. Keep both languages aligned.');
  if (field === 'watch' && /empty report text|Spanish translation is empty|watch item has no observable next test/i.test(flags)) guidance.push('For a regulatory decision on an application, use the explicit decision period, its start event, and the stated consequence of no decision where the lead establishes them. Ask whether the authority decides the affected application within that period. Do not borrow a compliance date or subject from another notice.');
  if (/unsupported numbers?/i.test(flags)) guidance.push('For a regulatory identifier such as Regla 8a., do not force a rejected digit into a headline. Use the supported descriptive measure without the numeral, or the exact ordinal in words where the source establishes it. Do not mistake a specific tariff classification for its chapter.');
  if (field === 'watch' && /watch item has no observable next test|invalid (?:repair )?evidence references/i.test(flags)) guidance.push('When effectiveness depends on another legal instrument, write one conditional filing test: once the linked instrument takes effect, watch whether affected declarations contain the required classification. Use the literal article evidence ID from allowed refs. Do not restate the condition as the whole watch or leave refs empty.');
  if (/em-dash/i.test(flags)) guidance.push('Remove the em dash in both languages. Also avoid an en dash or other typographic dash in ranges; use words such as from and to / de and al. Use a short sentence or ordinary comma; for a date range use from 2014 to 2018 / de 2014 a 2018 only when those dates appear in the cited evidence.');
  if (field === 'view' && /direction reversed/i.test(flags)) guidance.push('Replace compound prose with one supported business consequence and matched verbs. Omit unrelated static rankings such as largest contributor / mayor contribuyente, which do not describe a rise.');
  if (field === 'watch' && /empty report text|Spanish translation is empty|invalid (?:repair )?evidence references|missing or invalid bilingual repair/i.test(flags)) guidance.push('For a notice opening an administrative proceeding, use the cited comment or objection period, if stated, and ask whether the final named decision is issued afterward. Preserve its relative business-day deadline, not a guessed calendar date.');
  if (field === 'watch' && /direction reversed/i.test(flags)) guidance.push('Discard the compound rejected watch and express one source-grounded observable test with a single matched verb in both languages. If a change in a measured series matters, use the explicit pair watch whether the number increases / observar si aumenta el número, or watch whether the number decreases / observar si disminuye el número, naming the sourced measure. If the test is implementation rather than a directional forecast, ask whether the named decision or rule is implemented, without inventing a numerical trend or a deadline. Do not reuse the rejected clause or add a second test.');
  if (field === 'watch' && /proposal or draft described as a completed action|completed action was (?:introduced|removed) in Spanish/i.test(flags)) guidance.push('Discard the compound rejected watch. Where the source identifies a recurring named measure, ask whether that measure changes in its next published reading. Do not repeat an unverified legal stage, date or secondary policy inside the test. A change in employment alone cannot establish how employers absorbed labor costs; avoid that causal conclusion. If the source supports only a proposed action, ask whether it becomes a final decision, with the same evidence reference and conditional status in both languages. If neither test is supported, leave it empty for rejection.');
  if (field === 'watch' && /proposal or uncertainty became final in Spanish/i.test(flags)) guidance.push('Replace the entire bilingual watch with one conditional test of the named next action, such as Watch whether the agency signs financing agreements for the named project / Observar si la agencia firma acuerdos de financiamiento para el proyecto citado, if the evidence supports it. Do not imply signing is scheduled or complete; retain the same actor, scope, and evidence ID.');
  if (field === 'dek' && /repeats the headline without adding context/i.test(flags)) guidance.push('Choose a different source-backed fact or comparison from the headline, not a rephrasing of its number or outcome. Do not repeat the headline’s number, named action and actor together: make the new fact the subject of the dek. For example, if the headline states a cap on rent increases, a distinct dek can explain which leases qualify or when the rule applies, if the cited evidence specifies those details. Omit the headline’s repeated cap rather than paraphrasing it. Keep both languages aligned and preserve the stated actor, attribution and procedural stage.');
  if (field === 'background' && /independent source/i.test(flags)) guidance.push('Choose one concrete context fact from a backgroundContextIds record. Cite that exact record and do not preserve the rejected lead-only claim.');
  return guidance;
}

const fieldCopy = (draft, field) => ({
  en: typeof draft?.[field] === 'string' ? draft[field] : '',
  es: typeof draft?.es?.[field] === 'string' ? draft.es[field] : '',
  refs: Array.isArray(draft?.[`${field}Refs`]) ? structuredClone(draft[`${field}Refs`]) : [],
});

/**
 * entries: [{ index, evidence, draft, rejection }]
 * draft is the complete, mechanically repaired draft, including rejected fields.
 * rejection is its existing deterministic receipt. An omitted story has no draft.
 */
export function createFieldRepairPlan(entries) {
  if (!Array.isArray(entries) || !entries.length) throw new Error('Field repair requires rejected entries');
  const targets = {};
  const definitions = {};
  const definitionsByEvidence = new Map();
  const properties = {};
  const inputs = [];
  let maxTokens = 100;
  for (const entry of entries) {
    if (!Number.isSafeInteger(entry?.index) || entry.index < 0) throw new Error('Invalid field-repair story index');
    const key = `s${entry.index}`;
    if (owns(targets, key)) throw new Error(`Duplicate field-repair story index ${entry.index}`);
    const evidence = structuredClone(Array.isArray(entry.evidence) ? entry.evidence : []);
    const evidenceIds = [...new Set(evidence.map(record => record?.id).filter(id => typeof id === 'string' && id))];
    if (!evidenceIds.length) throw new Error(`Field repair ${key} has no evidence IDs`);
    const backgroundContextIds = backgroundEvidence.independentBackgroundEvidence(evidence).map(record => record.id);
    const draft = object(entry.draft) ? structuredClone(entry.draft) : null;
    const rejected = object(entry.rejection?.fields) ? entry.rejection.fields : {};
    const hasGlobalRejection = Array.isArray(entry.rejection?.reasons) && entry.rejection.reasons.length > 0;
    let fields = STORY_FIELDS.filter(field => owns(rejected, field)
      || typeof draft?.[field] !== 'string' || typeof draft?.es?.[field] !== 'string'
      || !Array.isArray(draft?.[`${field}Refs`]));
    // Global/unknown failures cannot safely identify preserved fields.
    if (!draft || hasGlobalRejection || !fields.length) fields = [...STORY_FIELDS];
    targets[key] = { index: entry.index, fields, evidenceIds, draft };
    const evidenceKey = JSON.stringify([...evidenceIds].sort());
    const definition = definitionsByEvidence.get(evidenceKey) || `field${entry.index}`;
    definitionsByEvidence.set(evidenceKey, definition);
    definitions[definition] ||= {
      type: 'object', additionalProperties: false, required: ['en', 'es', 'refs'],
      properties: {
        en: { type: 'string', description: 'English replacement. Keep within 600 JSON UTF-8 bytes. Preserve cited quantities exactly.' },
        es: { type: 'string', description: 'Faithful Mexican-Spanish replacement. Keep within 600 JSON UTF-8 bytes. Preserve every actor, quantity, action, caveat and procedural stage.' },
        refs: { type: 'array', description: 'One to three exact evidence IDs supporting both languages.', items: { type: 'string', enum: evidenceIds } },
      },
    };
    properties[key] = {
      type: 'object', additionalProperties: false, required: fields,
      properties: Object.fromEntries(fields.map(field => [field, {
        $ref: `#/definitions/${definition}`, description: FIELD_REPAIR_CONTRACTS[field],
      }])),
    };
    inputs.push({
      i: entry.index,
      allowedNumericValues: unsupportedNumericTokens(evidence.map(record => record.text || '').join(' ')),
      evidence,
      repairFields: Object.fromEntries(fields.map(field => [field, {
        current: fieldCopy(draft, field),
        ...(field === 'background' && backgroundContextIds.length ? { backgroundContextIds } : {}),
        reasons: Array.isArray(rejected[field]?.reasons) ? rejected[field].reasons : entry.rejection?.reasons || ['Missing or rejected story unit'],
        rewriteStrategies: repairStrategies(field, Array.isArray(rejected[field]?.reasons) ? rejected[field].reasons : entry.rejection?.reasons || []),
      }])),
      preservedFields: Object.fromEntries(STORY_FIELDS.filter(field => !fields.includes(field))
        .map(field => [field, fieldCopy(draft, field)])),
    });
    maxTokens += fields.reduce((sum, field) => sum + FIELD_TOKEN_ALLOWANCE[field], 0);
  }
  return {
    inputs, targets, maxTokens,
    schema: {
      type: 'object', additionalProperties: false, required: ['repairs'], definitions,
      properties: { repairs: { type: 'object', additionalProperties: false, required: Object.keys(targets), properties } },
    },
  };
}

/**
 * Returns complete story objects plus per-index patch errors. The caller MUST
 * include errorsByIndex[index] in deterministic rejection flags before audit.
 * Invalid units remain unchanged; unknown response indices reject every unit.
 */
export function mergeFieldRepairs(plan, response) {
  const stories = {};
  const errorsByIndex = {};
  const responseValid = object(response) && Object.keys(response).length === 1
    && owns(response, 'repairs') && object(response.repairs);
  const extraKeys = responseValid ? Object.keys(response.repairs).filter(key => !owns(plan.targets, key)) : [];
  for (const [key, target] of Object.entries(plan.targets)) {
    const errors = [];
    const original = target.draft ? structuredClone(target.draft) : { es: {} };
    if (target.draft) stories[key] = original;
    if (!responseValid) errors.push('repair: invalid or missing repairs response');
    if (extraKeys.length) errors.push(`repair: unexpected story keys ${extraKeys.join(', ')}`);
    const patch = responseValid && owns(response.repairs, key) ? response.repairs[key] : null;
    if (!object(patch)) errors.push('repair: missing story patch');
    else {
      for (const field of Object.keys(patch)) {
        if (!target.fields.includes(field)) errors.push(`repair: unexpected field ${field}`);
      }
      for (const field of target.fields) {
        const value = owns(patch, field) ? patch[field] : null;
        if (!object(value) || Object.keys(value).length !== 3
          || !['en', 'es', 'refs'].every(name => owns(value, name))
          || typeof value.en !== 'string' || typeof value.es !== 'string') {
          errors.push(`${field}: missing or invalid bilingual repair`);
          continue;
        }
        if (!Array.isArray(value.refs) || value.refs.length < 1 || value.refs.length > 3
          || value.refs.some(ref => !target.evidenceIds.includes(ref))) {
          errors.push(`${field}: invalid repair evidence references`);
        }
      }
    }
    if (errors.length) {
      errorsByIndex[target.index] = [...new Set(errors)];
      continue;
    }
    // A unit is merged only after every requested field passes the patch-shape
    // checks. Existing prose, refs and metadata outside this whitelist are exact.
    if (!object(original.es)) original.es = {};
    for (const field of target.fields) {
      original[field] = patch[field].en;
      original.es[field] = patch[field].es;
      original[`${field}Refs`] = structuredClone(patch[field].refs);
    }
    stories[key] = original;
  }
  return { stories, errorsByIndex };
}
