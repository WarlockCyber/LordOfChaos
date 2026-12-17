// Story dialogues for the campaign "Северная Корна".
//
// Dialogues are data: triggered at mission start, on stepping onto a cell or
// after killing a tagged unit. Every dialogue offers 2–3 choices; the chosen
// option adds a story flag (used by endings/objectives) and a short reply.
// GameState.mission.dialogueQueue holds the pending dialogues for the UI.
import { MISSIONS } from './missions';

export interface DialogueChoice {
  text: string;
  /** Story flag granted by this choice. */
  flag?: string;
  /** Reply shown after the choice. */
  reply: string;
}

export interface DialogueDef {
  id: string;
  missionId: string;
  trigger: { kind: 'start' } | { kind: 'cell'; x: number; y: number } | { kind: 'kill'; tag: string };
  speaker: string;
  text: string;
  choices: DialogueChoice[];
  once?: boolean;
}

const D = (d: DialogueDef): DialogueDef => ({ once: true, ...d });

export const DIALOGUES: DialogueDef[] = [
  // --- Act I ---
  D({
    id: 'd01_start',
    missionId: 'm01_first_errand',
    trigger: { kind: 'start' },
    speaker: 'Король Ларан',
    text: 'Молодой маг, добро пожаловать на службу! Гоблины захватили сторожевую башню на востоке. Очисти её и лес вокруг, и я щедро награжу тебя.',
    choices: [
      { text: 'Служу короне.', reply: 'Король улыбается: «Вот и славно. Ступай»', flag: 'm01_king_favor' },
      { text: 'Сначала осмотрюсь.', reply: 'Король кивает: «Время — твой союзник».' },
    ],
  }),
  D({
    id: 'd03_books',
    missionId: 'm03_hill_vault',
    trigger: { kind: 'cell', x: 17, y: 12 },
    speaker: 'Обрывок записи',
    text: 'На полях книги — строка: «...кровь короны и пламя первых...». Король просил лишь реликвию, но о книге не упоминал.',
    choices: [
      { text: 'Спрятать книгу.', reply: 'Книга спрятана. Кто-то не должен знать о ней.', flag: 'm03_hid_book' },
      { text: 'Показать королю.', reply: 'Король заберёт её позже... Ты всё болеешь за его доверие.', flag: 'm03_show_book' },
    ],
  }),
  D({
    id: 'd04_death',
    missionId: 'm04_swamp_mage',
    trigger: { kind: 'kill', tag: 'boss' },
    speaker: 'Умирающий некромант',
    text: '«Он и тебя использует, как использовал меня...» — маг хрипит, и болото затихает.',
    choices: [
      { text: 'Спросить, кого он имел в виду.', reply: '«Тот, кто носит корону...» — на губах умирающего пузырится кровь.', flag: 'm04_doubt' },
      { text: 'Не слушать.', reply: 'Ты отворачиваешься. Слова всё равно остаются в памяти.' },
    ],
  }),
  D({
    id: 'd06_diary',
    missionId: 'm06_lost_mage',
    trigger: { kind: 'cell', x: 18, y: 17 },
    speaker: 'Дневник придворного мага',
    text: '«Я отказался. Ритуал требует добровольной жертвы мага. Король не простит мне этого. Если я не вернусь — похороните меня по обряду...»',
    choices: [
      { text: 'Похоронить по обряду.', reply: 'Ты совершаешь обряд. Тень мага словно кланяется тебе.', flag: 'm06_rite' },
      { text: 'Забрать дневник и идти.', reply: 'Дневник холоден в руке. Ты не оглядываешься.' },
    ],
  }),

  // --- Act II ---
  D({
    id: 'd07_monks',
    missionId: 'm07_monastery',
    trigger: { kind: 'start' },
    speaker: 'Монах-привратник',
    text: '«Король уже приходил за этими книгами. Они — части одного заклинания. Не проливай нашу кровь, маг».',
    choices: [
      { text: 'Обещаю не убивать монахов.', reply: 'Монах склоняет голову. Ты даёшь слово.', flag: 'm07_mercy' },
      { text: 'Мне нужны книги, и я их возьму.', reply: 'Монах молча отступает в тень.' },
    ],
  }),
  D({
    id: 'd09_ambassador',
    missionId: 'm09_south_ambassador',
    trigger: { kind: 'cell', x: 18, y: 15 },
    speaker: 'Посол Южной Корны',
    text: '«Ларан уже однажды пытался провести ритуал. Его остановил твой предшественник. Ты следующий, кого он использует».',
    choices: [
      { text: 'Я выслушаю тебя до конца.', reply: 'Посол говорит долго. Ты запоминаешь каждое слово.', flag: 'm09_heard' },
      { text: 'Это не твоё дело.', reply: 'Посол усмехается: «Как знаешь».' },
    ],
  }),
  D({
    id: 'd12_astrologer',
    missionId: 'm12_astrologer_tower',
    trigger: { kind: 'kill', tag: 'boss' },
    speaker: 'Звездочёт',
    text: '«Корона и Хаос сольются в одну ночь. Я могу помочь тебе, если пощадишь меня...»',
    choices: [
      { text: 'Пощадить звездочёта.', reply: 'Звездочёт протягивает тебе карту звёзд с пометками для контрзаклинания.', flag: 'm12_spare' },
      { text: 'Не верить его словам.', reply: 'Ты уходишь, не оборачиваясь.' },
    ],
  }),
  D({
    id: 'd13_crypt',
    missionId: 'm13_crypt',
    trigger: { kind: 'cell', x: 16, y: 11 },
    speaker: 'Надпись на саркофаге',
    text: '«Печать — ключ к ритуалу, а не к защите». Буквы высечены давно, но кто-то приказал стереть их продолжение.',
    choices: [
      { text: 'Запомнить надпись.', reply: 'Ты переписываешь строку в свой гримуар.', flag: 'm13_inscription' },
      { text: 'Оставить как есть.', reply: 'Ты идёшь дальше, но слова не выходят из головы.' },
    ],
  }),

  // --- Act III ---
  D({
    id: 'd14_rebellion',
    missionId: 'm14_rebellion',
    trigger: { kind: 'kill', tag: 'boss' },
    speaker: 'Рыцарь-командир',
    text: '«Пёс Ларана... Ты ещё поймёшь, кому служишь. Отпусти моих людей — и они не забудут этого».',
    choices: [
      { text: 'Отпустить мятежников.', reply: 'Рыцари опускают мечи и уходят в лес, оставляя тебе часть припасов.', flag: 'm14_spared' },
      { text: 'Подавить мятеж до конца.', reply: 'Приказ короля выполнен. На душе тяжело.' },
    ],
  }),
  D({
    id: 'd15_library',
    missionId: 'm15_forbidden_library',
    trigger: { kind: 'cell', x: 18, y: 10 },
    speaker: 'Контрзаклинание',
    text: 'Строки складываются в ритуал, но в конце стоит приписка: «...требуется добровольная жертва мага». Ты понимаешь, что можешь стать ею.',
    choices: [
      { text: 'Скопировать контрзаклинание.', reply: 'Ты переписываешь формулу в свой гримуар.', flag: 'm15_copied' },
      { text: 'Сжечь свиток.', reply: 'Пламя пожирает строки. Ножка не станет жертвой — пока.' },
    ],
  }),
  D({
    id: 'd16_allies',
    missionId: 'm16_allies',
    trigger: { kind: 'cell', x: 19, y: 16 },
    speaker: 'Посредники',
    text: 'Монах Света, звездочёт и умеренное крыло культа Хаоса ждут твоего слова. Кто-то должен первым предложить союз.',
    choices: [
      { text: 'Заключить союз со всеми фракциями.', reply: 'Письма подписаны. В финале помощь придёт сразу от нескольких сторон.', flag: 'm16_alliance' },
      { text: 'Довериться только монахам.', reply: 'Монахи обещают молитву и щит — большего они не дают.', flag: 'm16_monks' },
      { text: 'Отказаться от союзников.', reply: 'Ты уходишь один. Так проще, но и опаснее.', flag: 'm16_alone' },
    ],
  }),
  D({
    id: 'd18_altar',
    missionId: 'm18_ritual_prep',
    trigger: { kind: 'kill', tag: 'boss' },
    speaker: 'Алтарь Хаоса',
    text: 'Алтарь разрушен, но над городом уже поднимается багровое зарево. Ритуал ослаблен — не остановлен.',
    choices: [
      { text: 'Спасать горожан.', reply: 'Ты выводишь людей из квартала, пока огонь не перекинулся на дома.', flag: 'm18_saved' },
      { text: 'Спешить во дворец.', reply: 'Время дороже. Ты оставляешь город на волю судьбы.' },
    ],
  }),

  // --- Act IV ---
  D({
    id: 'd19_laran',
    missionId: 'm19_crown_night',
    trigger: { kind: 'start' },
    speaker: 'Король Ларан',
    text: '«Ты был лучшим из моих слуг. Ритуал уже не остановить. Встань рядом со мной — и Северная Корна поклонится нам обоим».',
    choices: [
      { text: 'Я тебе не служу.', reply: 'Король смеётся: «Тогда умри, как умер тот, кто был до тебя».' },
      { text: 'Я подумаю...', reply: 'Ты тянешь время, и гвардия выступает вперёд.' },
    ],
  }),
  D({
    id: 'd20_final',
    missionId: 'm20_chaos_lord',
    trigger: { kind: 'kill', tag: 'boss' },
    speaker: 'Финал',
    text: 'Ларан повержен, но ритуал ещё дышит. Ты можешь остановить его ценой жизни, изгнать Хаос с союзниками, принять его силу — или позволить пламени сделать своё дело.',
    choices: [
      { text: 'Принести себя в жертву.', reply: 'Контрзаклинание вспыхивает. Северная Корна свободна.', flag: 'ending_sacrifice' },
      { text: 'Изгнать Хаос вместе с союзниками.', reply: 'Ты произносишь формулу вместе с союзниками. Корона пуста.', flag: 'ending_banishment' },
      { text: 'Принять силу Хаоса.', reply: 'Тьма вливается в тебя. Ты садишься на пустой трон.', flag: 'ending_new_lord' },
    ],
  }),
];

const byMission = new Map<string, DialogueDef[]>();
for (const d of DIALOGUES) {
  const list = byMission.get(d.missionId) ?? [];
  list.push(d);
  byMission.set(d.missionId, list);
}

export function dialoguesForMission(missionId: string): DialogueDef[] {
  return byMission.get(missionId) ?? [];
}

export function getDialogue(id: string): DialogueDef | undefined {
  return DIALOGUES.find((d) => d.id === id);
}

/** Validate that dialogue missions/triggers reference real missions. */
export function validateDialogues(): string[] {
  const errors: string[] = [];
  const ids = new Set(MISSIONS.map((m) => m.id));
  for (const d of DIALOGUES) {
    if (!ids.has(d.missionId)) errors.push(`${d.id}: unknown mission ${d.missionId}`);
    if (d.choices.length === 0) errors.push(`${d.id}: no choices`);
  }
  return errors;
}
