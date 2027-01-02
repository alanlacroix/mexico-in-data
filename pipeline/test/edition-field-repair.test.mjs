import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createFieldRepairPlan, mergeFieldRepairs, repairStrategies, STORY_FIELDS } from '../lib/edition-field-repair.mjs';
import { deterministicDraftCheck } from '../build-edition.mjs';

// Exact rejected copy from the October 3 attempt. Keep the fixture here because
// the operational attempt ledger intentionally expires older records.
const rejected = {
  stage: 'deterministic', storyId: 'n-44bf7aedc147', reasons: [],
  fields: { dek: {
    en: 'Mexico reduced its regular gasoline subsidy from 72% to 63%, equivalent to 4.2 pesos per liter, for the week of October 3-9, 2026. The country has failed to collect the full diesel tax for four consecutive weeks while maintaining an additional subsidy of 0.6 pesos per liter.',
    es: 'México redujo su subsidio a la gasolina regular de 72% a 63%, equivalente a 4.2 pesos por litro, para la semana del 3 al 9 de octubre de 2026. El país ha dejado de recaudar el impuesto al diésel completo durante cuatro semanas consecutivas mientras mantiene un subsidio complementario de 0.6 pesos por litro.',
    refs: ['article'], reasons: ['47 words (cap 45)'],
  } },
};
assert.deepEqual(rejected.fields.dek.reasons, ['47 words (cap 45)']);
const fixture = JSON.parse(fs.readFileSync(new URL('../../data/editions/2026-10-01.json', import.meta.url))).stories[0];
const original = {
  ...fixture.en, es: structuredClone(fixture.es),
  ...Object.fromEntries(STORY_FIELDS.map(field => [`${field}Refs`, ['article']])),
};
original.dek = rejected.fields.dek.en;
original.es.dek = rejected.fields.dek.es;
const evidence = [{ id: 'article', text: [...Object.values(original.es), ...STORY_FIELDS.map(field => original[field])].join(' ') }];
const plan = createFieldRepairPlan([{ index: 2, evidence, draft: original, rejection: rejected }]);
assert.deepEqual(plan.targets.s2.fields, ['dek']);
assert.equal(plan.maxTokens, 360, 'reserve one bilingual field rather than five');
assert.deepEqual(plan.schema.properties.repairs.required, ['s2']);
assert.deepEqual(plan.schema.properties.repairs.properties.s2.required, ['dek']);
assert.deepEqual(plan.schema.definitions.field2.properties.refs.items.enum, ['article']);
assert.match(plan.schema.properties.repairs.properties.s2.properties.dek.description, /25–35 English words/);
assert.equal(plan.inputs[0].preservedFields.headline.en, original.headline);
assert.deepEqual(plan.inputs[0].repairFields.dek.current, {
  en: rejected.fields.dek.en, es: rejected.fields.dek.es, refs: rejected.fields.dek.refs,
});
const datedBackground = createFieldRepairPlan([{ index: 3, draft: original,
  evidence: [...evidence, { id: 'schedule', kind: 'calendar', text: 'Release timing' },
    { id: 'independent', kind: 'article-body', text: 'Earlier change supported by a separate record.' }],
  rejection: { fields: { background: { reasons: ['needs an independent source when one is available'] } } },
}]);
assert.deepEqual(datedBackground.inputs[0].repairFields.background.backgroundContextIds, ['independent']);
assert.deepEqual(datedBackground.inputs[0].repairFields.background.current.refs, ['article']);
assert.equal(plan.inputs[0].repairFields.dek.backgroundContextIds, undefined);
const patch = {
  en: 'Mexico reduced its regular gasoline subsidy from 72% to 63%, equivalent to 4.2 pesos per liter, for October 3-9, 2026.',
  es: 'México redujo su subsidio a la gasolina regular de 72% a 63%, equivalente a 4.2 pesos por litro, para el 3-9 de octubre de 2026.',
  refs: ['article'],
};
const snapshot = structuredClone(original);
const merged = mergeFieldRepairs(plan, { repairs: { s2: { dek: patch } } });
assert.deepEqual(merged.errorsByIndex, {});
assert.ok(deterministicDraftCheck({ evidence }, original).includes('dek: 47 words (cap 45)'));
assert.ok(!deterministicDraftCheck({ evidence }, merged.stories.s2).some(flag => flag.startsWith('dek:')),
  'the actual October 3 overlong dek is repaired under the unchanged evidence gate');
for (const field of STORY_FIELDS.filter(field => field !== 'dek')) {
  assert.equal(merged.stories.s2[field], original[field]);
  assert.equal(merged.stories.s2.es[field], original.es[field]);
  assert.deepEqual(merged.stories.s2[`${field}Refs`], original[`${field}Refs`]);
}
assert.deepEqual(original, snapshot, 'planning and merging do not mutate the evaluated draft');
merged.stories.s2.backgroundRefs.push('tampered');
assert.deepEqual(original.backgroundRefs, ['article'], 'merged reference arrays do not alias the original');

for (const [name, response, pattern] of [
  ['passing field overwrite', { repairs: { s2: { dek: patch, headline: patch } } }, /unexpected field headline/],
  ['unknown index', { repairs: { s2: { dek: patch }, s99: { dek: patch } } }, /unexpected story keys s99/],
  ['invalid refs', { repairs: { s2: { dek: { ...patch, refs: ['invented'] } } } }, /invalid repair evidence references/],
  ['empty refs', { repairs: { s2: { dek: { ...patch, refs: [] } } } }, /invalid repair evidence references/],
  ['excess refs', { repairs: { s2: { dek: { ...patch, refs: ['article', 'article', 'article', 'article'] } } } }, /invalid repair evidence references/],
  ['missing field', { repairs: { s2: {} } }, /missing or invalid bilingual repair/],
  ['missing story', { repairs: {} }, /missing story patch/],
  ['missing response', null, /invalid or missing repairs response/],
  ['array patch', { repairs: { s2: [] } }, /missing story patch/],
  ['extra patch key', { repairs: { s2: { dek: { ...patch, enRefs: ['article'] } } } }, /missing or invalid bilingual repair/],
  ['extra root key', { repairs: { s2: { dek: patch } }, stories: {} }, /invalid or missing repairs response/],
]) {
  const result = mergeFieldRepairs(plan, response);
  assert.ok(result.errorsByIndex[2]?.some(error => pattern.test(error)), name);
  assert.deepEqual(result.stories.s2, original, `${name}: invalid patch never changes any original field`);
}

const missing = createFieldRepairPlan([{ index: 4, evidence,
  rejection: { reasons: ['model omitted the required story unit'], fields: {} } }]);
assert.deepEqual(missing.targets.s4.fields, STORY_FIELDS);
assert.equal(missing.maxTokens, 1400, 'missing units retain the previous per-story allowance');
const completePatch = Object.fromEntries(STORY_FIELDS.map(field => [field, {
  en: fixture.en[field], es: fixture.es[field], refs: ['article'],
}]));
const restored = mergeFieldRepairs(missing, { repairs: { s4: completePatch } });
assert.deepEqual(restored.errorsByIndex, {});
assert.deepEqual(restored.stories.s4.es, fixture.es);
assert.equal(mergeFieldRepairs(missing, { repairs: {} }).stories.s4, undefined,
  'missing patches cannot turn omitted units into empty complete stories');
const combined = createFieldRepairPlan([
  { index: 2, evidence, draft: original, rejection: rejected },
  { index: 4, evidence, rejection: { reasons: ['missing'], fields: {} } },
]);
assert.equal(combined.maxTokens, 1660, 'one batch pays field allowances plus framing only once');
assert.equal(combined.inputs.length, 2);
assert.equal(Object.keys(combined.schema.definitions).length, 1,
  'identical evidence ID sets share a schema definition instead of duplicating the bilingual object');
const independentResult = mergeFieldRepairs(combined, { repairs: { s2: { dek: patch }, s4: {} } });
assert.equal(independentResult.errorsByIndex[2], undefined, 'an invalid unit does not discard another valid repair');
assert.ok(independentResult.errorsByIndex[4]?.length, 'the invalid unit retains explicit errors');
assert.equal(independentResult.stories.s2.dek, patch.en);
assert.equal(independentResult.stories.s4, undefined);
assert.throws(() => createFieldRepairPlan([{ index: 0, evidence: [] }]), /no evidence IDs/);
assert.throws(() => createFieldRepairPlan([{ index: 0, evidence }, { index: 0, evidence }]), /Duplicate/);
assert.throws(() => createFieldRepairPlan([{ index: -1, evidence }]), /Invalid/);
assert.throws(() => createFieldRepairPlan([]), /requires rejected/);
console.log('edition field repair: ok');

// A November-style trade-data release gives measured quantities, not a capacity
// deadline. The repair may keep a checkable comparison without inventing a date.
const tradeBody = 'Trade statistics track the value and volume of gasoline and diesel imports. Refinery throughput increased. Fuel import volumes fell while the import bill rose.';
const tradeWatch = {en:'On the next trade statistics update, watch whether lower volumes of gasoline and diesel imports also reduce the import bill.',
 es:'En la próxima actualización de las estadísticas comerciales, conviene observar si los menores volúmenes de importación de gasolina y diésel también reducen el gasto de importación.',
 refs:['article']};
const tradePlan = createFieldRepairPlan([{index:0,evidence:[{id:'article',text:tradeBody}],draft:original,rejection:{fields:{watch:{reasons:['unsupported number: 2027']}},reasons:[]}}]);
assert.match(tradePlan.schema.properties.repairs.properties.s0.properties.watch.description, /same series.*without adding a date/);
assert.match(tradePlan.schema.properties.repairs.properties.s0.properties.watch.description, /leave the watch empty/);
const tradeDraft=mergeFieldRepairs(tradePlan,{repairs:{s0:{watch:tradeWatch}}}).stories.s0;
const tradeEvidence={evidence:[{id:'article',text:tradeBody}]};
assert.deepEqual(deterministicDraftCheck(tradeEvidence,tradeDraft).filter(flag=>flag.startsWith('watch:')),[]);
for (const rejectedWatch of [
 {en:'Watch whether fuel imports fall by 2027.',es:'Conviene observar si las importaciones de combustible caen para 2027.'},
 {en:'',es:''},
]) {
 const patched=mergeFieldRepairs(tradePlan,{repairs:{s0:{watch:{...rejectedWatch,refs:['article']}}}}).stories.s0;
 assert.ok(deterministicDraftCheck(tradeEvidence,patched).some(flag=>flag.startsWith('watch:')));
}

// A real November 24 failure left watch and watchRefs empty on rules with
// observable implementation checks. An operational test is not a new event.
const ruleBody = 'The Economy Ministry removed obsolete automatic import permit provisions tied to estimated prices for textiles. The rule enters into force the day after publication. The remaining permit provisions still apply to the goods they cover.';
const rulePlan = createFieldRepairPlan([{index:0,evidence:[{id:'article',kind:'article-body',text:ruleBody}],draft:original,rejection:{fields:{watch:{reasons:['invalid evidence references']}},reasons:[]}}]);
assert.match(rulePlan.schema.properties.repairs.properties.s0.properties.watch.description, /first affected filing or transaction.*Cite the rule/);
const ruleCheck = {en:'Watch whether the first textile import filings under the amended rule omit the old permit while other goods still face the remaining checks.',
  es:'Conviene observar si las primeras declaraciones de importación de textiles bajo la regla modificada omiten el antiguo permiso mientras se mantienen los demás controles.',
  refs:['article']};
const ruleDraft = mergeFieldRepairs(rulePlan,{repairs:{s0:{watch:ruleCheck}}});
assert.deepEqual(ruleDraft.errorsByIndex,{});
assert.deepEqual(deterministicDraftCheck({evidence:rulePlan.inputs[0].evidence},ruleDraft.stories.s0).filter(f=>f.startsWith('watch:')),[]);
const unsupportedRuleDraft = mergeFieldRepairs(rulePlan,{repairs:{s0:{watch:{...ruleCheck,en:'Watch for a mandatory compliance audit by 2027.',es:'Conviene observar si hay una auditoría obligatoria para 2027.'}}}});
assert.ok(deterministicDraftCheck({evidence:rulePlan.inputs[0].evidence},unsupportedRuleDraft.stories.s0).some(f=>f.startsWith('watch:')));

// November 26: proposed financing and conditional merchant costs are checkable without invented dates.
assert.match(rulePlan.schema.properties.repairs.properties.s0.properties.watch.description, /proposed financing or policy decision.*signed agreement or final decision.*No firm date is needed/);
assert.match(rulePlan.schema.properties.repairs.properties.s0.properties.watch.description, /platform changes merchant commissions.*nonempty bilingual watch and at least one exact cited evidence ID/);

// November 29: all three model repairs repeated at least one rejected field.
// The per-field instructions now explicitly disambiguate direction, negation,
// semicolons, length, and an available independent context record.
assert.match(repairStrategies('headline',['semicolon','Spanish semicolon']).join(' '),/single-clause headline.*without a semicolon/);
assert.match(repairStrategies('dek',['49 words (cap 45)']).join(' '),/one sourced fact.*well below/);
assert.match(repairStrategies('background',['proposal or draft described as a completed action','increase/decrease direction reversed in Spanish','needs an independent source when one is available']).join(' '),/same explicit subject.*single stage.*backgroundContextIds/);
assert.match(repairStrategies('background',['negation was introduced in Spanish']).join(' '),/explicit not\/no/);
assert.match(repairStrategies('watch',['unsupported number: 2027']).join(' '),/omit the unsupported number/);
assert.ok(plan.inputs[0].repairFields.dek.rewriteStrategies.length > 0);
assert.ok(datedBackground.inputs[0].repairFields.background.rewriteStrategies.some(s => s.includes('backgroundContextIds')));

// The December 1 failed repair left three watches without refs, and mixed a
// committee's intermediate vote with approval of the underlying initiative.
// Prefer explicit procedural or recurring-measure tests only when evidenced.
assert.match(repairStrategies('watch',['invalid evidence references','invalid repair evidence references']).join(' '),/receiving committee advances the measure.*ongoing index.*exact article evidence ID.*leave the field empty for rejection/);
assert.match(repairStrategies('view',['completed action was introduced in Spanish']).join(' '),/approve a fiscal opinion.*without approving the bill itself/);
assert.match(repairStrategies('dek',['repeats the headline without adding context']).join(' '),/different source-backed fact or comparison/);
assert.match(repairStrategies('dek',['repeats the headline without adding context']).join(' '),/make the new fact the subject of the dek.*which leases qualify or when the rule applies.*Omit the headline’s repeated cap/);

// December 2: repair converted a mixed written-and-digit output measure and reconstructed an unstated prior-year value. Preserve literal evidence gates.
assert.match(repairStrategies('dek',['unsupported numbers: 1638, 1641','numbers changed in Spanish']).join(' '),/unstated comparison-period quantity.*mixed written-and-digit amount.*year-over-year.*observation period and unit.*not itself evidence/);
assert.match(repairStrategies('watch',['invalid repair evidence references']).join(' '),/monthly oil production or reservoir storage.*next published reading.*without inferring a date/);

// December 3: repair introduced unsupported exact calendar days and failed to
// preserve lexical negation from unreported/unexamined in an explicit pair.
assert.match(repairStrategies('watch',['calendar date precision or certainty is unsupported']).join(' '),/Remove the rejected day or date range.*only approximate.*named summit without a date.*do not claim signing is scheduled/);
assert.match(repairStrategies('background',['negation was introduced in Spanish']).join(' '),/unreported or unexamined.*was not reported or investigated.*Do not remove a real negative/);

// December 5: lexical non-conventional resource and mixed hypothetical/tax claims.
// The targeted rewrite guidance preserves actual negation and stage checks.
assert.match(repairStrategies('headline',['negation was introduced in Spanish']).join(' '),/non-conventional natural gas \/ gas natural no convencional.*do not remove the resource category/);
assert.match(repairStrategies('view',['proposal or draft described as a completed action']).join(' '),/hypothetical conversion.*explicitly conditional and attributed.*legally operative status is independently evidenced.*not imply the modeled output or jobs have already occurred/);

// December 7: an empty watch received no specific fallback instruction,
// and a compound financing watch used asymmetrical proposal vocabulary.
assert.match(repairStrategies('watch',['empty report text','Spanish translation is empty','watch item has no observable next test']).join(' '), /receiving committee advances the measure.*ongoing index.*exact article evidence ID.*leave the field empty for rejection/);
assert.match(repairStrategies('watch',['proposal or uncertainty became final in Spanish']).join(' '), /one conditional test.*Watch whether the agency signs financing agreements.*Observar si la agencia firma acuerdos.*Do not imply signing is scheduled or complete/);

// December 8: repair retained a compound watch and ambiguous directional wording.
assert.match(repairStrategies('watch',['increase/decrease direction reversed in Spanish']).join(' '),/Discard the compound rejected watch.*single matched verb.*aumenta el número.*disminuye el número.*without inventing a numerical trend or a deadline/);

// December 9: the CPI watch lost the English month/year in translation; the VAT repair retained an em dash.
assert.match(repairStrategies('watch',['numbers changed in Spanish','december was changed or dropped in Spanish']).join(' '),/one observable conditional test.*without adding a month, year.*preserve the same month and year explicitly.*Do not ask whether twice/);
assert.match(repairStrategies('dek',['em-dash','Spanish em-dash']).join(' '),/Remove the em dash in both languages.*only when those dates appear in the cited evidence/);

// Exact Dec 10 rejection classes: preserve explicit deadline negation, institution identity and a sourced context field.
assert.match(repairStrategies('headline',['negation was dropped in Spanish']).join(' '),/days when deadlines do not run \/ días en que no corren los plazos.*not an assertion that the office closes/);
assert.match(repairStrategies('dek',['cfe was introduced in Spanish']).join(' '),/same source-backed institution acronym in both languages/);
assert.match(repairStrategies('background',['empty report text','Spanish translation is empty']).join(' '),/independent context record.*article body if no independent record.*exact evidence ID/);

// December 26: a rejected watch combined labor rules, projected headcount and an unsupported causal inference. Repair guidance must select one sourced observable instead of restating enactment status.
assert.match(repairStrategies('watch',['proposal or draft described as a completed action']).join(' '),/Discard the compound rejected watch.*next published reading.*Do not repeat an unverified legal stage.*cannot establish how employers absorbed labor costs.*same evidence reference and conditional status.*leave it empty for rejection/);

assert.match(repairStrategies('dek',['ambiguous oil rate magnitude: single-M daily barrels does not establish millions']).join(' '),/omit the ambiguous quantity.*distinct explicitly sourced comparison/);
assert.match(repairStrategies('background',['proposal or draft described as a completed action']).join(' '),/Discard the rejected multi-policy paragraph.*non-stage context fact.*do not repeat a disputed implementation date/);

// December 28: the Tijuana viaduct notice states TOTAL 159,536.48 m2,
// not a rounded 159,536, and expressly grants ten business days for submissions.
// Preserve the opening-of-proceedings stage and ask about the final declaration.
assert.match(repairStrategies('dek',['unsupported number: 159536']).join(' '),/Do not round an exact decimal total, sum table rows/);
assert.match(repairStrategies('watch',['invalid evidence references','invalid repair evidence references']).join(' '),/administrative proceeding.*comment or objection period.*final named decision.*relative business-day deadline/);
assert.match(repairStrategies('view',['increase/decrease direction reversed in Spanish']).join(' '),/one supported business consequence.*Omit unrelated static rankings/);
const parcelEvidence = [{id:'article',kind:'article-body',text:'Inicio del procedimiento para la emisión de la Declaratoria de Sujeción al Régimen de Dominio Público de la Federación respecto de 11 fracciones de terreno del Viaducto Elevado Tijuana. TOTAL 159,536.48. Se concede a los interesados un plazo de diez días hábiles contados a partir del día siguiente de la publicación para que manifiesten lo que a su derecho convenga.'}];
const parcelTestDraft={...original,dek:'The notice starts a procedure involving 11 parcels along the Tijuana elevated viaduct.',es:{...original.es,dek:'La notificación inicia un procedimiento relativo a 11 fracciones de terreno del Viaducto Elevado Tijuana.'},dekRefs:['article'],watch:'Watch whether the federal public domain declaration is issued after the stated ten business day period for submissions.',watchRefs:['article']};
parcelTestDraft.es.watch='Observar si se emite la declaratoria de dominio público federal después del plazo señalado de diez días hábiles para presentar manifestaciones.';
assert.deepEqual(deterministicDraftCheck({evidence:parcelEvidence},parcelTestDraft).filter(f=>/^(dek|watch):/.test(f)),[]);
const roundedParcel=structuredClone(parcelTestDraft);roundedParcel.dek='The 11 parcels cover 159,536 square meters.';roundedParcel.es.dek='Las 11 fracciones abarcan 159,536 metros cuadrados.';
assert.ok(deterministicDraftCheck({evidence:parcelEvidence},roundedParcel).some(f=>f.includes('unsupported number: 159536')));
const tariffEvidence=[{id:'article',kind:'article-body',text:'Las negociaciones comerciales no han logrado destrabar la reducción de tarifas arancelarias con la administración de Donald Trump, lo que genera incertidumbre sobre las decisiones de las empresas para inyectar capital fresco al país y expandir su presencia. Las discusiones se han concentrado en la industria automotriz, los aranceles al acero y aluminio.'}];
const tariffDraft={...original,view:'Manufacturers weighing investment in Mexico still face uncertainty about tariff treatment.',es:{...original.es,view:'Los fabricantes que evalúan invertir en México siguen enfrentando incertidumbre sobre el trato arancelario.'},viewRefs:['article']};
assert.deepEqual(deterministicDraftCheck({evidence:tariffEvidence},tariffDraft).filter(f=>f.startsWith('view:')),[]);
const rejectedTariff=structuredClone(tariffDraft);rejectedTariff.view="Unresolved tariff disputes discourage manufacturers from committing capital to new Mexican plants, since future rules remain uncertain. The auto sector is Mexico's largest contributor to GDP by value added and faced reduced export momentum throughout 2026 from these tariffs.";
rejectedTariff.es.view='Las disputas arancelarias sin resolver desalientan que fabricantes comprometan capital en nuevas plantas mexicanas, pues las reglas futuras permanecen inciertas. El sector automotriz es el mayor contribuyente a la economía nacional en valor agregado y enfrentó dinamismo exportador reducido a lo largo de 2026 por estos aranceles.';
assert.ok(deterministicDraftCheck({evidence:tariffEvidence},rejectedTariff).some(f=>f.includes('increase/decrease direction reversed in Spanish')));

// December 29: a tariff rule requires the specific classification, not just
// the chapter; effectiveness is linked to a separate instrument. Preserve
// factual checks while providing the writer an actual observable filing test.
assert.match(repairStrategies('headline',['unsupported number: 8']).join(' '),/Regla 8a.*supported descriptive measure.*specific tariff classification for its chapter/);
assert.match(repairStrategies('watch',['watch item has no observable next test','invalid repair evidence references']).join(' '),/once the linked instrument takes effect.*affected declarations contain the required classification.*literal article evidence ID.*leave refs empty/);
assert.match(repairStrategies('view',['em-dash','Spanish em-dash']).join(' '),/avoid an en dash or other typographic dash in ranges/);
const ruleEvidence=[{id:'article',kind:'article-body',text:'La Regla 8a. permite la importación de insumos, materiales y componentes. Se deberá declarar en el pedimento la fracción arancelaria de la mercancía que corresponda, de los Capítulos 01 al 97 de la Tarifa, en el identificador aplicable, conforme al apéndice 8 del Anexo 22 de las Reglas del SAT. El presente Acuerdo entrará en vigor el mismo día en que entre en vigor la modificación al Apéndice 8 del Anexo 22 de las Reglas Generales de Comercio Exterior.'}];
const rule29Draft={...original,headline:'Mexico adds customs declaration requirement for authorized imports',es:{...original.es,headline:'México agrega un requisito de declaración aduanera para las importaciones autorizadas'},headlineRefs:['article'],watch:'Once the corresponding modification to Appendix 8 of Annex 22 takes effect, watch whether affected customs declarations identify the goods’ specific tariff classifications.',watchRefs:['article']};
rule29Draft.es.watch='Una vez que entre en vigor la modificación correspondiente al Apéndice 8 del Anexo 22, atención a si los pedimentos afectados identifican las fracciones arancelarias específicas de las mercancías.';
assert.deepEqual(deterministicDraftCheck({evidence:ruleEvidence},rule29Draft).filter(f=>/^(headline|watch):/.test(f)),[]);
const rejectedRule=structuredClone(rule29Draft);
rejectedRule.watch='The watch depends on when the Tax Administration Service (SAT) publishes modifications to Appendix 8 of Rule 22 in the Official Gazette, as this agreement takes effect when that SAT modification does.';
rejectedRule.es.watch='La vigencia de este acuerdo depende de cuándo el Servicio de Administración Tributaria (SAT) publique modificaciones al Apéndice 8 del Anexo 22 en el Diario Oficial, ya que este acuerdo entra en vigor cuando lo haga la modificación del SAT.';
assert.ok(deterministicDraftCheck({evidence:ruleEvidence},rejectedRule).some(f=>f.includes('watch item has no observable next test')));

// December 30: the rejected headline imported a commercial-bank sustainability
// requirement into a savings and loan cooperative accounting authorization notice.
const cooperativeBody = 'Resolución modificatoria de las Disposiciones aplicables a las actividades de las sociedades cooperativas de ahorro y préstamo. La solicitud de autorización deberá enviarse a la Comisión conforme al formato contenido en el Anexo V. La Comisión resolverá la solicitud dentro de un plazo de sesenta días hábiles contado a partir del día siguiente a su recepción. Transcurrido dicho plazo sin resolución, se entenderá en sentido negativo y se tendrá por desestimada la solicitud.';
const crossNotice = structuredClone(original);
crossNotice.headline='Mexico requires banks to disclose climate and sustainability risks annually starting 2028.';
crossNotice.es.headline='México exige a bancos divulgar riesgos climáticos y de sostenibilidad anualmente desde 2028.';
crossNotice.watch=''; crossNotice.es.watch='';
const cooperativeEvidence=[{id:'article',kind:'article-body',text:cooperativeBody}];
const cooperativePlan=createFieldRepairPlan([{index:0,evidence:cooperativeEvidence,draft:crossNotice,rejection:{reasons:[],fields:{headline:{reasons:['unsupported number: 2028','Spanish unsupported number: 2028']},watch:{reasons:['empty report text','watch item has no observable next test','Spanish translation is empty']}}}}]);
assert.match(cooperativePlan.inputs[0].repairFields.headline.rewriteStrategies.join(' '),/exact regulated entity and action/);
assert.match(cooperativePlan.inputs[0].repairFields.headline.rewriteStrategies.join(' '),/replace the subject and action, not just the date/);
assert.match(cooperativePlan.inputs[0].repairFields.watch.rewriteStrategies.join(' '),/decision period, its start event, and the stated consequence of no decision/);
const cooperativePatch={headline:{en:'Mexico updates accounting authorization rules for savings and loan cooperatives',es:'México actualiza reglas de autorización contable para sociedades cooperativas de ahorro y préstamo',refs:['article']},watch:{en:'Watch whether the commission decides applications within the stated sixty business days from the day after receipt.',es:'Atención a si la Comisión resuelve las solicitudes en el plazo indicado de sesenta días hábiles a partir del día siguiente a su recepción.',refs:['article']}};
const revisedCooperative=mergeFieldRepairs(cooperativePlan,{repairs:{s0:cooperativePatch}}).stories.s0;
assert.ok(deterministicDraftCheck({evidence:cooperativeEvidence},crossNotice).some(f=>f.includes('unsupported number: 2028')));
assert.deepEqual(deterministicDraftCheck({evidence:cooperativeEvidence},revisedCooperative).filter(f=>f.startsWith('headline:')||f.startsWith('watch:')),[]);

// A year token elsewhere in the body does not establish the presidential term date.
assert.match(repairStrategies('view',['unsupported political term end year: 2024']).join(' '),/relative timing after the named administration concludes.*omit any explicit year.*Do not replace the rejected year with a guessed one/);

// January 1: unlicensed/sin licencia lexical negation and empty watch refs.
assert.match(repairStrategies('headline',['negation was introduced in Spanish']).join(' '),/professional without a license \/ profesional sin licencia.*exact occupation, jurisdiction and attribution.*do not imply a conviction/);
assert.match(repairStrategies('watch',['invalid evidence references','invalid repair evidence references']).join(' '),/next named procedural action.*only if the article identifies.*one exact evidence ID.*keep the unit rejected/);

// January 2: the rejected repair repeated the lead wage figures and used only
// article despite independent context, and recast an hourly-cost scenario.
const jan2Background = repairStrategies('background',['proposal or draft described as a completed action','needs an independent source when one is available']).join(' ');
assert.match(jan2Background,/one explicitly attributed fact.*backgroundContextIds.*not the minimum-wage amount.*exact record.*preserve the possibility and attribution/);
assert.match(repairStrategies('view',['proposal or draft described as a completed action']).join(' '),/do not repeat a workweek reduction.*conditional hourly-cost estimate.*combined base and variable earnings.*explicitly described by the cited source/);
assert.ok(!repairStrategies('headline',['proposal or draft described as a completed action']).join(' ').includes('payroll comparison'));
assert.ok(!repairStrategies('background',['unsupported number: 348.12']).join(' ').includes('timekeeping could'));
const payEvidence=[
  {id:'article',kind:'article-body',source:'Mexico Business News',url:'https://mexicobusiness.news/talent/news/mexicos-2027-minimum-wage-rules-piece-rate-commission-pay',text:'Mexico’s 2027 minimum wage of MX348.12 per day, or MX462.91 in the Northern Border Free Zone, also sets the floor for piece-rate and commission pay under the Federal Labor Law. Employers should compare the minimum with total earnings, adding base salary and variable payments together. A base salary below the minimum is therefore not decisive on its own, but a shortfall in the combined amount is. Mexico’s ordinary weekly limit moves from 48 to 46 hours in 2027. At a constant hourly pace, two fewer hours reduce weekly output by about 4.2%. If the unit rate does not change, weekly earnings decline by the same proportion. Keeping weekly earnings level would require a rate increase of about 4.3%. The CONASAMI resolution does not address the 46-hour week.'},
  {id:'history:payroll',kind:'prior-article-body',source:'El CEO',url:'https://elceo.com/negocios/registro-jornada-laboral-aumentara-presion-fiscal-sat/',text:'De acuerdo con el especialista, a partir de ahora, la autoridad tributaria podrá revisar cuántas horas extra trabaja realmente un empleado y, con ello, determinar si la compañía paga los impuestos correspondientes. Las empresas estarán más expuestas a las revisiones del Servicio de Administración Tributaria (SAT).'}
];
const payrollRejected=structuredClone(original);
payrollRejected.background='Starting January 1, 2027, Mexico’s daily minimum wage becomes MX348.12 nationally and MX462.91 at the Northern Border Free Zone. The Federal Labor Law requires that piece-rate and commission wages meet this statutory floor.';
payrollRejected.es.background='A partir del 1 de enero de 2027, el salario mínimo diario de México es MX348.12 a nivel nacional y MX462.91 en la Zona Libre de la Frontera Norte. La Ley Federal del Trabajo requiere que los salarios por destajo y comisión cumplan con este piso estatutario.';
payrollRejected.backgroundRefs=['article'];
payrollRejected.view='The wage adjustment coincides with a shorter workweek that falls from 48 to 46 hours in 2027. For time-based pay, this raises hourly costs for minimum-wage workers on full schedules by about 15.3% according to analysis cited in the resolution.';
payrollRejected.es.view='El ajuste salarial coincide con una jornada laboral que se reduce de 48 a 46 horas en 2027. Para el pago basado en tiempo, esto aumenta los costos por hora para los trabajadores con salario mínimo en jornadas completas aproximadamente 15.3% según el análisis citado en la resolución.';
payrollRejected.viewRefs=['article'];
const rejectedFlags=deterministicDraftCheck({evidence:payEvidence},payrollRejected);
assert.ok(rejectedFlags.some(f=>f.startsWith('background:')&&f.includes('proposal or draft')));
assert.ok(rejectedFlags.some(f=>f.startsWith('view:')&&f.includes('proposal or draft')));
const payrollPlan=createFieldRepairPlan([{index:0,evidence:payEvidence,draft:payrollRejected,rejection:{reasons:[],fields:{background:{reasons:['proposal or draft described as a completed action','needs an independent source when one is available']},view:{reasons:['proposal or draft described as a completed action']}}}}]);
const payrollPatch={background:{en:'An expert interviewed by El CEO said electronic working-time records could let the tax authority compare actual overtime with the payroll tax reported by employers.',es:'Un especialista entrevistado por El CEO dijo que los registros electrónicos del tiempo de trabajo podrían permitir a la autoridad tributaria comparar las horas extra trabajadas con los impuestos sobre la nómina declarados por los empleadores.',refs:['history:payroll']},view:{en:'For commission pay, the comparison is between total earnings, including base salary and variable payments, and the applicable minimum.',es:'Para el pago por comisiones, la comparación es entre los ingresos totales, incluido el salario base y los pagos variables, y el mínimo aplicable.',refs:['article']}};
const payrollRepaired=mergeFieldRepairs(payrollPlan,{repairs:{s0:payrollPatch}}).stories.s0;
assert.deepEqual(deterministicDraftCheck({evidence:payEvidence},payrollRepaired).filter(f=>f.startsWith('background:')||f.startsWith('view:')),[]);
