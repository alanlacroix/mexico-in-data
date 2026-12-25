import assert from 'node:assert/strict';
import priority from '../lib/candidate-priority.cjs';

const { attentionSignal, commentaryOnlyCandidate, decisionCoverage, fallbackImportanceComponents, prioritizeCandidates } = priority;
const total = (components) => Object.values(components).reduce((sum, value) => sum + value, 0);

const recurring = Array.from({ length: 60 }, (_, index) => ({
  id: `replay-${index}`,
  published_at: `2026-08-07T${String(23 - (index % 20)).padStart(2, '0')}:00:00Z`,
  _alreadyPublished: true,
}));
const unseen = { id: 'unseen', published_at: '2026-08-07T12:00:00Z', _alreadyPublished: false };
const scheduled = {
  id: 'scheduled-outcome',
  published_at: '2026-08-06T19:40:00Z',
  _alreadyPublished: true,
  _scheduled: { id: 'stable-obligation' },
};
const ranked = prioritizeCandidates([...recurring, unseen, scheduled]);
assert.equal(ranked[0].id, 'scheduled-outcome', 'a scheduled outcome must survive a curator input cap even when older and already seen');
assert.equal(ranked[1].id, 'unseen', 'new reporting must precede recurring stories already represented in the log');
assert.ok(ranked.slice(0, 24).some((candidate) => candidate.id === 'scheduled-outcome'), 'the scheduled outcome must remain inside the exhaustive 24-item batch');
assert.equal(prioritizeCandidates([unseen, scheduled]).length, 2, 'priority sorting must not mutate or discard candidates');

const olderEqualSignal = Array.from({ length: 30 }, (_, index) => ({
  id: `older-${index}`,
  title: 'Mexico government approves a new national policy',
  published_at: `2026-08-26T${String(index % 20).padStart(2, '0')}:00:00Z`,
  _editorialDate: '2026-08-26',
  _alreadyPublished: false,
}));
const todayEqualSignal = Array.from({ length: 6 }, (_, index) => ({
  id: `today-${index}`,
  title: 'Mexico government approves a new national policy',
  published_at: `2026-08-27T${String(12 + index).padStart(2, '0')}:00:00Z`,
  _editorialDate: '2026-08-27',
  _alreadyPublished: false,
}));
const dailyBatch = prioritizeCandidates([...olderEqualSignal, ...todayEqualSignal], {
  editorialDate: '2026-08-27',
});
assert.ok(todayEqualSignal.every((candidate) => dailyBatch.slice(0, 24).some((row) => row.id === candidate.id)),
  'every same-day equal-signal report must enter the bounded batch before the old backlog');

// Regression from the Oct 3 pool: a low-value Saturday visit guide outranked
// stronger prior-day policy solely because it matched the editorial date.
const saturdayTours = {
  id: 'saturday-amazon-tours',
  title: 'Amazon México ya ofrece tours gratuitos en su mayor centro de distribución: cómo reservar un recorrido',
  dek: 'Los tours permiten a los visitantes vivir el proceso que sigue una orden de Amazon en el centro que procesa hasta 3 millones de productos semanales.',
  tier: 2, _editorialDate: '2026-10-03', published_at: '2026-10-03T08:00:00.000Z',
};
const fridayPolicy = {
  id: 'friday-sugar-controls',
  title: 'México pone freno a las importaciones de azúcar, pero aplaza nuevos controles hasta noviembre',
  dek: 'México aplazó al 2 de noviembre los nuevos controles al azúcar importado, tras un aumento de 1,542 por ciento en las compras al exterior entre 2023 y 2025.',
  tier: 2, _editorialDate: '2026-10-02', published_at: '2026-10-03T03:12:33.000Z',
};
const fridayInvestment = {
  id: 'friday-cfe-investment',
  title: 'CFE Presents US$37.5 Billion Expansion Roadmap',
  dek: "The Federal Electricity Commission (CFE) presented a US$37.5 billion expansion plan for 2025–2030 to nearly 250 institutional investors, establishing a co-investment framework to modernize Mexico's generation and transmission networks.",
  tier: 'specialist', _editorialDate: '2026-10-02', published_at: '2026-10-02T22:24:25.000Z',
};
const weekendOptions = { editorialDate: '2026-10-03', weekend: true };
assert.equal(total(fallbackImportanceComponents(saturdayTours)), 1);
assert.equal(total(fallbackImportanceComponents(fridayPolicy)), 7);
assert.equal(total(fallbackImportanceComponents(fridayInvestment)), 7);
assert.deepEqual(prioritizeCandidates([saturdayTours, fridayInvestment, fridayPolicy], weekendOptions),
  [fridayPolicy, fridayInvestment, saturdayTours],
  'a weekend recap ranks the whole eligible week by business importance');
const laterInvestment = { ...fridayInvestment, published_at: '2026-10-03T04:00:00Z' };
assert.deepEqual(prioritizeCandidates([laterInvestment, fridayPolicy], weekendOptions),
  [fridayPolicy, laterInvestment], 'attention breaks equal weekend importance before recency');
assert.deepEqual(prioritizeCandidates([fridayPolicy, saturdayTours], { editorialDate: '2026-10-03' }),
  [saturdayTours, fridayPolicy], 'daily mode keeps exact-day protection unless weekend mode is explicitly enabled');
const thursdayPolicy = { ...fridayPolicy, id: 'thursday-policy', _editorialDate: '2026-10-01', published_at: '2026-10-01T20:00:00Z' };
const fridayTours = { ...saturdayTours, _editorialDate: '2026-10-02', published_at: '2026-10-02T08:00:00Z' };
assert.deepEqual(prioritizeCandidates([thursdayPolicy, fridayTours], { editorialDate: '2026-10-02', weekend: false }),
  [fridayTours, thursdayPolicy], 'Friday daily editions still reserve assessment space for weaker exact-day reports');
assert.deepEqual(prioritizeCandidates([thursdayPolicy, fridayPolicy], weekendOptions),
  [fridayPolicy, thursdayPolicy], 'recency breaks equal weekend importance and attention scores');
const tiedPolicy = { ...fridayPolicy, id: 'tied-policy' };
assert.deepEqual(prioritizeCandidates([tiedPolicy, fridayPolicy], weekendOptions),
  [tiedPolicy, fridayPolicy], 'complete ties retain deterministic input order');
const weakWeekVolume = Array.from({ length: 30 }, (_, index) => ({
  id: `weak-week-${index}`, title: 'Gobierno aprueba una ley', tier: 'aggregator',
  _editorialDate: '2026-09-28', published_at: '2026-09-28T12:00:00Z',
}));
assert.ok(attentionSignal(weakWeekVolume[0]) > attentionSignal(fridayInvestment));
const weekendBatch = prioritizeCandidates([...weakWeekVolume, saturdayTours, fridayInvestment], weekendOptions);
assert.equal(weekendBatch[0], fridayInvestment,
  'old volume with higher keyword attention cannot crowd out stronger business importance before the cap');
assert.ok(weekendBatch.slice(0, 24).includes(fridayInvestment));
const publishedPolicy = { ...fridayPolicy, id: 'published-policy', _alreadyPublished: true };
const scheduledWeekend = { ...scheduled, _scheduled: { ...scheduled._scheduled, requiredForBrief: true } };
assert.deepEqual(prioritizeCandidates([publishedPolicy, saturdayTours, scheduledWeekend], weekendOptions),
  [scheduledWeekend, saturdayTours, publishedPolicy],
  'required scheduled outcomes retain priority while already-published coverage stays behind unseen reports');
const weekendInput = [saturdayTours, fridayPolicy];
prioritizeCandidates(weekendInput, weekendOptions);
assert.deepEqual(weekendInput, [saturdayTours, fridayPolicy], 'weekend sorting must not mutate the candidate input');

const routineMorning = Array.from({ length: 60 }, (_, index) => ({
  id: `routine-${index}`,
  title: index % 2 ? 'How to save on school supplies this weekend' : 'Weather in Mexico this Sunday',
  published_at: `2026-08-09T${String(13 - (index % 12)).padStart(2, '0')}:00:00Z`,
  _alreadyPublished: false,
}));
const priorEveningChange = {
  id: 'avocado-inspections-resume',
  title: 'Estados Unidos reanuda inspecciones de aguacate en Michoacán tras acuerdo de seguridad',
  published_at: '2026-08-08T21:36:00Z',
  _alreadyPublished: false,
};
const busyMorning = prioritizeCandidates([...routineMorning, priorEveningChange]);
assert.equal(busyMorning[0].id, 'avocado-inspections-resume',
  'newer routine volume must not crowd an older policy or trade state change out before scoring');
assert.ok(busyMorning.slice(0, 24).some((candidate) => candidate.id === priorEveningChange.id),
  'a likely state change must survive the exhaustive curator batch');
assert.equal(attentionSignal(priorEveningChange), 2, 'the attention rule should recognize both a state change and public consequence');
assert.equal(attentionSignal(routineMorning[0]), -1, 'obviously routine coverage should use the remaining attention slots');

assert.deepEqual(decisionCoverage(3, [{ i: 2 }, { i: 0 }, { i: 1 }]), {
  ok: true, missing: [], duplicates: [], invalid: [],
}, 'curation may return decisions in any order when every candidate is covered exactly once');
assert.deepEqual(decisionCoverage(3, [{ i: 0 }, { i: 0 }, { i: 4 }]), {
  ok: false, missing: [1, 2], duplicates: [0], invalid: [4],
}, 'a missing, duplicate, or out-of-range decision must fail the exhaustive curation contract');

assert.ok(total(fallbackImportanceComponents({
  title: 'United States resumes avocado inspections in Michoacán after a security agreement with Mexico',
  dek: 'Government operations resume in phases.', tier: 1, url: 'https://example.com/avocado',
})) >= 5, 'keyless curation must still recognize a consequential US-Mexico state change');
assert.ok(total(fallbackImportanceComponents({
  title: 'GWM launches a new car model in Mexico', dek: 'The company adds a product to its range.', tier: 2,
})) < 5, 'a routine product launch must not become a top Brief story without model review');
assert.equal(fallbackImportanceComponents({
  title: 'Mexico publishes a new labor report', tier: 2, url: 'https://elceo.com/economia/report',
}).officialness, 1, 'model and deterministic paths must give tier-2 press the same evidence-owned score');
assert.equal(total(fallbackImportanceComponents({
  title: 'Weather in Mexico this Sunday', dek: 'Rain is expected.', tier: 1,
})), 0, 'routine coverage must remain outside deterministic Brief ranking');

assert.equal(commentaryOnlyCandidate({
  title: 'Agustín Carstens aboga por una estrategia coordinada para la revisión del T-MEC',
  dek: 'El exgobernador de Banxico propone que México negocie con Estados Unidos.',
}), true, 'a former official advocating a position is commentary, not a new development');
assert.equal(commentaryOnlyCandidate({
  title: 'Sheinbaum presenta iniciativa para reformar la ley aduanera',
  dek: 'La presidenta propone cambios al Congreso.',
}), false, 'a current decision-maker formally filing a proposal is a development');

const christmasPrescription = {
  title: 'Cárteles como terroristas: México debería seguir a EU en el combate al sistema financiero',
  dek: 'Al catalogar a los cárteles como terroristas, Estados Unidos redirigió su estrategia antinarcóticos hacia la supervisión estricta del sistema financiero',
  url: 'https://elceo.com/politica/carteles-como-terroristas-mexico-deberia-seguir-a-eu-en-el-combate-al-sistema-financiero/',
};
assert.equal(commentaryOnlyCandidate(christmasPrescription), true,
  'unattributed policy prescription about a historic U.S. decision is not a fresh Mexican action');
assert.equal(commentaryOnlyCandidate({title:'México debería adoptar nuevas reglas de supervisión financiera', dek:'Un investigador plantea una recomendación.'}), true);
assert.equal(commentaryOnlyCandidate({title:'Congreso aprueba una reforma: México debería seguir el modelo de Estados Unidos', dek:'Los legisladores aprobaron la nueva ley.'}), false,
  'a concrete legislative decision must not be suppressed by a normative phrase');
assert.equal(commentaryOnlyCandidate({title:'México debería adoptar nuevas reglas de supervisión financiera', dek:'La Secretaría presenta iniciativa al Congreso.'}), false,
  'a concrete formal submission remains eligible');
assert.equal(commentaryOnlyCandidate({title:'Registro de jornada laboral dará al SAT más herramientas para fiscalizar a las empresas'}), false,
  'business follow-up reporting remains eligible');

const cfeInvestigation = {
  title: 'CFE: Plazas pirata, sueldos inflados y señalamientos de nepotismo',
  dek: 'Trabajadores denuncian usurpación de plazas, nepotismo y sueldos inflados. La publicación CFE: Plazas pirata, sueldos inflados y señalamientos de nepotismo apareció primero en EL CEO .',
  tier: 2, _editorialDate: '2026-10-01', published_at: '2026-10-01T08:00:52Z',
};
assert.equal(attentionSignal(cfeInvestigation), 1,
  'the actual Oct 1 RSS footer must not turn an investigation into a new official action');
assert.equal(fallbackImportanceComponents(cfeInvestigation).usMexicoStakes, 0,
  'usurpación must not match the U.S. abbreviation');
assert.equal(fallbackImportanceComponents(cfeInvestigation).durability, 1);
assert.equal(attentionSignal({title:'La publicación del informe de CFE genera debate.'}), 1,
  'publication nouns are not the verb publica even without an RSS footer');
assert.equal(attentionSignal({title:'CFE publicó un informe operativo.'}), 2,
  'accented past-tense official actions remain recognized');

const movistarApproval = {
  title: 'CNA da luz verde a OXIO para comprar Movistar México por 450 millones de dólares',
  dek: 'La Comisión Nacional Antimonopolio dio su visto bueno a la operación mediante la cual Melisa Acquisition adquirirá Telefónica México.',
  tier: 2, _editorialDate: '2026-10-01', published_at: '2026-10-01T12:12:48Z',
};
const senateReform = {
  title:'Senado aprueba reforma a ley de IED: va a Diputados',
  dek:'La Comisión de Economía presentó los cambios sobre inversión internacional.',
  tier:2, _editorialDate:'2026-10-01', published_at:'2026-10-01T06:59:30Z',
};
assert.equal(attentionSignal(movistarApproval), 2,
  'da luz verde and visto bueno describe the actual Oct 1 regulatory approval');
assert.equal(commentaryOnlyCandidate({...movistarApproval, dek:`${movistarApproval.dek} Un analista advierte riesgos.`}), false,
  'an approval accompanied by a warning remains a formal development');
assert.equal(commentaryOnlyCandidate({title:'Carstens abogó por revisar el T-MEC.'}), true,
  'accent normalization preserves past-tense advocacy detection');
assert.equal(fallbackImportanceComponents(movistarApproval).durability, 2);
assert.equal(fallbackImportanceComponents(movistarApproval).modelImpact, 2);
assert.deepEqual(prioritizeCandidates([cfeInvestigation, senateReform, movistarApproval], {editorialDate:'2026-10-01'}),
  [movistarApproval, senateReform, cfeInvestigation],
  'formal approval and legislative action precede an investigation inflated by feed plumbing');

for (const title of ['Usuarios de CFE presentan una queja.', 'CFE denuncia usurpación de plazas.', 'Operators ask us for important guidance.']) {
  assert.equal(fallbackImportanceComponents({title,tier:2}).usMexicoStakes, 0,
    `neither U.S. prefixes nor import in important create trade stakes: ${title}`);
}
assert.equal(fallbackImportanceComponents({title:'Important guidance for Mexican firms.',tier:2}).modelImpact, 0,
  'important is not an import activity');
for (const actor of ['U.S.', 'US', 'United States', 'EE.UU.', 'EE. UU.', 'Estados Unidos']) {
  assert.equal(fallbackImportanceComponents({title:`${actor} resumes inspections in Mexico.`,tier:2}).usMexicoStakes, 2,
    `retain the actual cross-border actor ${actor}`);
}
for (const title of ['México aumenta importaciones de gas.', 'Exportaciones mexicanas crecen.', 'Se negocian aranceles para México.', 'USMCA review resumes.']) {
  assert.equal(fallbackImportanceComponents({title,tier:2}).usMexicoStakes, 2, title);
}

assert.equal(attentionSignal({
  title: 'Aviso por el que se da a conocer el extracto de la solicitud de registro constitutivo como asociación religiosa que presentó el C. Andrés Saúl Olivan Castro y firmantes de la agrupación denominada Iglesia Cristiana El Decreto',
  url: 'https://diariooficial.gob.mx/nota_detalle.php?codigo=5805838&fecha=30/11/2026',
  tier: 'specialist',
}), -1, 'an individual administrative registration application is not a national story');
assert.equal(total(fallbackImportanceComponents({
  title: 'Aviso por el que se da a conocer el extracto de la solicitud de registro constitutivo como asociación religiosa', tier: 'specialist',
})), 0);
assert.ok(attentionSignal({ title: 'Congreso aprueba reforma a la Ley de Asociaciones Religiosas', tier: 1 }) >= 0,
  'consequential changes to religious-association policy remain eligible');
console.log('candidate-priority tests: ok');

// December 11: an annual pension-administrator closure calendar and rhetoric
// crowded out actual economic releases before the bounded draft.
const pensionClosure = {title:'Disposiciones de carácter general que señalan los días del año 2027 en los que las Administradoras de Fondos para el Retiro, Instituciones Públicas que realicen funciones similares, Sociedades de…',dek:'DOF · PODER EJECUTIVO SECRETARIA DE HACIENDA Y CREDITO PUBLICO',tier:1,url:'https://diariooficial.gob.mx/nota_detalle.php?codigo=5807406&fecha=11/12/2026'};
const actualProductivity = {title:'Productividad repunta y se acerca a pico precovid',dek:'Creció 0.8% durante el tercer trimestre e hiló cuatro períodos al alza; del 2022 a la fecha ha repuntado 5%',tier:2,url:'https://eleconomista.com.mx/empresas/productividad-repunta-acerca-pico-precovid-20261211-848503.html'};
const actualRegional = {title:'Centro y sur, las regiones con mayor crecimiento económico',dek:'De acuerdo con Banxico, la construcción fue el sector con el aumento más elevado en el tercer trimestre del año, con 2.9% en el centro.',tier:2};
const borderRhetoric = {title:'México sí paga el muro fronterizo: Trump',dek:'Donald Trump aseguró que México ha pagado la construcción del muro fronterizo a través de los aranceles e impuestos aplicados por Washington a las importaciones mexicanas.',tier:2};
assert.equal(attentionSignal(pensionClosure),-1,'routine annual closure calendar should stay on the wire, not displace national business news');
assert.ok(attentionSignal({title:'Disposiciones de carácter general aplicables a las Administradoras de Fondos para el Retiro: reforma de inversiones'})>=0,'substantive pension regulation remains eligible');
assert.equal(attentionSignal(actualProductivity),2,'periodic data needs assessment space before the candidate cap');
assert.ok(total(fallbackImportanceComponents(actualProductivity))>total(fallbackImportanceComponents(borderRhetoric)), 'reported productivity with a quantified period should outrank bare political rhetoric');
assert.ok(total(fallbackImportanceComponents(actualRegional))>total(fallbackImportanceComponents(borderRhetoric)), 'quantified regional activity release should receive business impact');
assert.equal(fallbackImportanceComponents({title:'México: se estima que el crecimiento económico sea 2.0% el próximo trimestre',tier:2}).modelImpact,0,'forecast-only text is not an observed economic release');

// Dec 24: routine annual transparency calendars displaced substantive outcomes.
// Keep the notices on the wire, and preserve actual regulatory changes.
const transparencyCalendar = {title:'Acuerdo por el que se establece el calendario oficial de días inhábiles para la atención de solicitudes de acceso a la información pública y para el ejercicio de los derechos de acceso, rectificación, cancelación y oposición al tratamiento de datos personales (ARCO), del Banco de México y sus sujetos obligados coordinados, para el 2027.',tier:1,url:'https://diariooficial.gob.mx/nota_detalle.php?codigo=5808931&fecha=24/12/2026'};
const guaranteeCalendar = {title:'Disposición por la que se establece el calendario oficial de días inhábiles correspondiente a 2027 de la Autoridad Garante del Banco de México, para efectos de los actos y procedimientos previstos en la Ley General de Transparencia y Acceso a la Información Pública, así como en la Ley General de Protección de Datos Personales en Posesión de Sujetos Obligados.',tier:1,url:'https://diariooficial.gob.mx/nota_detalle.php?codigo=5808932&fecha=24/12/2026'};
const observedTruncatedCalendar = {...guaranteeCalendar,title:"Disposición por la que se establece el calendario oficial de días inhábiles correspondiente a 2027 de la Autoridad Garante del Banco de México, para efectos de los actos y procedimientos previstos en…"};
for (const notice of [transparencyCalendar, guaranteeCalendar, observedTruncatedCalendar]) {
  assert.equal(attentionSignal(notice), -1);
  assert.equal(total(fallbackImportanceComponents(notice)), 0);
}
for (const title of [
  'Banco de México aprueba nuevas reglas sobre derechos de acceso a datos personales',
  'Acuerdo por el que se modifican las reglas aplicables a las solicitudes de acceso a la información pública',
  'Banco de México suspende operaciones por fallas en el sistema de pagos',
  'Aviso relativo a la habilitación de días inhábiles para realizar diligencias y trámites urgentes',
]) {
  assert.ok(attentionSignal({title,tier:1})>=0, title);
}
