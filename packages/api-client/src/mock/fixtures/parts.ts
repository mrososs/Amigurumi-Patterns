import { bi, spiralRounds, type Bi, type Round } from './crochet.ts';

export type PartKind =
  'head' | 'body' | 'ear' | 'limb' | 'snout' | 'tail' | 'hat' | 'basket' | 'petal' | 'disc';

export interface PartInput {
  kind: PartKind;
  /** Maximum stitch count (multiple of 6). */
  max: number;
  /** Even rounds at the maximum. */
  even: number;
  /** How many of this piece to make. */
  qty?: number;
  /** Replaces the generic name, e.g. "Trunk". */
  name?: Bi;
  /** Worked in the accent colour. */
  accent?: boolean;
}

interface PartTemplate {
  name: Bi;
  intro: Bi;
  outro: Bi;
  tip?: Bi;
  decrease: boolean;
  backLoop?: boolean;
}

const TEMPLATES: Record<PartKind, PartTemplate> = {
  head: {
    name: bi('الرأس', 'Head'),
    intro: bi(
      'ابدئي بلون الخيط الأساسي. اعملي في دورات حلزونية متصلة وضعي علّامة في أول غرزة من كل دورة.',
      'Start with the main colour. Work in a continuous spiral and mark the first stitch of every round.',
    ),
    outro: bi(
      'ثبّتي عيني الأمان أسفل أعرض دورة مباشرة، بينهما نحو 6 غرز. احشي القطعة بإحكام قبل آخر الإنقاصات، ثم اقطعي الخيط وأغلقي الفتحة.',
      'Insert the safety eyes just below the widest round, about 6 sts apart. Stuff firmly before the last decreases, then fasten off and close the hole.',
    ),
    tip: bi(
      'استعملي الإبرة الإبرية لسحب حلقة الإغلاق بين الغرز الأمامية فقط فتبدو الدورة الأخيرة مخفية.',
      'Close the last round by threading the tail through the front loops only so the join stays hidden.',
    ),
    decrease: true,
  },
  body: {
    name: bi('الجسم', 'Body'),
    intro: bi(
      'اعملي الجسم بالطريقة نفسها، لكن اجعلي الحشو أخف قليلاً ليجلس اللعبة بثبات.',
      'Work the body the same way as the head, but keep the stuffing a little softer so the toy sits comfortably.',
    ),
    outro: bi(
      'احشي القطعة، ثم اقطعي الخيط واتركي ذيلاً بطول 30 سم لخياطة الرأس.',
      'Stuff the piece, then fasten off and leave a 30 cm tail for sewing the head on.',
    ),
    decrease: true,
  },
  ear: {
    name: bi('الأذن', 'Ear'),
    intro: bi(
      'الأذنان لا تُحشَيان. اعملي القطعة بلون الخيط الأساسي.',
      'Ears are not stuffed. Work them in the main colour.',
    ),
    outro: bi(
      'اطوي الأذن وأغلقيها بغرزة مفردة (sc) عبر الطبقتين. اقطعي الخيط واتركي ذيلاً للخياطة.',
      'Flatten the ear and close it with 1 sc through both layers. Fasten off and leave a tail for sewing.',
    ),
    decrease: false,
  },
  limb: {
    name: bi('الذراع أو الساق', 'Arm or leg'),
    intro: bi(
      'احشي القطعة بخفة حتى آخر 3 دورات فقط.',
      'Stuff lightly, up to the last 3 rounds only.',
    ),
    outro: bi(
      'اقطعي الخيط واتركي ذيلاً طويلاً للخياطة.',
      'Fasten off, leaving a long tail for sewing.',
    ),
    decrease: false,
  },
  snout: {
    name: bi('الخطم', 'Snout'),
    intro: bi(
      'اعملي الخطم بلون أفتح قليلاً. يُحشى بخفة.',
      'Work the snout in a slightly lighter shade. Stuff it lightly.',
    ),
    outro: bi(
      'اقطعي الخيط، وطرّزي الفتحتين بخيط داكن بعد الخياطة.',
      'Fasten off. Embroider the nostrils in dark yarn after sewing it on.',
    ),
    decrease: false,
  },
  tail: {
    name: bi('الذيل', 'Tail'),
    intro: bi('قطعة صغيرة بلا حشو.', 'A tiny piece with no stuffing.'),
    outro: bi(
      'اقطعي الخيط واتركي ذيلاً للخياطة في منتصف الظهر.',
      'Fasten off and leave a tail for sewing to the middle of the back.',
    ),
    decrease: false,
  },
  hat: {
    name: bi('القبعة', 'Hat'),
    intro: bi(
      'ابدئي بحلقة سحرية واعملي الغطاء المسطح ثم الجدار.',
      'Start with a magic ring and work the flat crown, then the sides.',
    ),
    outro: bi(
      'اعملي غرزة وصل (sl st) في الغرزة التالية، ثم اقطعي الخيط وأخفي الأطراف. ضعي القبعة على الرأس وثبّتيها بدبوس قبل الخياطة.',
      'Work 1 sl st in the next stitch, then fasten off and weave in the ends. Pin the hat on the head before sewing.',
    ),
    decrease: false,
  },
  basket: {
    name: bi('القاعدة والجدار', 'Base and walls'),
    intro: bi(
      'استعملي خيطاً قطنياً سميكاً أو خيطين معاً ليبقى السلة متماسكة. القاعدة تُعمل مسطحة.',
      'Use thick cotton cord, or two strands held together, so the basket stays firm. The base is worked flat.',
    ),
    outro: bi(
      'اعملي غرزة وصل (sl st) في الغرزة التالية، ثم اقطعي الخيط وأخفي الأطراف.',
      'Work 1 sl st in the next stitch, then fasten off and weave in the ends.',
    ),
    tip: bi(
      'اضغطي القاعدة على سطح مستوٍ أثناء العمل: إن بدت كالوعاء فقللي الزيادات.',
      'Press the base flat as you go: if it cups like a bowl, you have too many increases.',
    ),
    decrease: false,
    backLoop: true,
  },
  petal: {
    name: bi('البتلة', 'Petal'),
    intro: bi(
      'اعملي البتلات بلون واحد أو بألوان متدرجة.',
      'Make the petals in one colour or a soft gradient.',
    ),
    outro: bi(
      'اطوي كل بتلة وثبّتيها حول القرص الأوسط بالخياطة.',
      'Fold each petal and sew it around the centre disc.',
    ),
    decrease: false,
  },
  disc: {
    name: bi('القرص الأساسي', 'Base disc'),
    intro: bi(
      'قطعة مسطحة تُعمل دون حشو وتُخاط خلفها دبّوس البروش.',
      'A flat piece worked without stuffing; the brooch pin is sewn to its back.',
    ),
    outro: bi(
      'اقطعي الخيط، وخيّطي دبوس البروش على الظهر بخيط قوي، وأعيدي الخياطة مرتين.',
      'Fasten off and sew the brooch pin to the back with strong thread, going through twice.',
    ),
    decrease: false,
  },
};

export interface PartDoc {
  name: Bi;
  title: Bi;
  intro: Bi;
  outro: Bi;
  tip: Bi | null;
  rounds: Round[];
  qty: number;
  accent: boolean;
}

export function buildPart(input: PartInput): PartDoc {
  const t = TEMPLATES[input.kind];
  const qty = input.qty ?? 1;
  const name = input.name ?? t.name;
  const title: Bi = qty > 1 ? bi(`${name.ar} (عدد ${qty})`, `${name.en} (make ${qty})`) : name;
  const arPieces = qty === 2 ? 'قطعتين' : `${qty} قطع`;
  const makeLine: Bi = qty > 1 ? bi(`اعملي ${arPieces}. `, `Make ${qty}. `) : bi('', '');
  return {
    name,
    title,
    intro: bi(`${makeLine.ar}${t.intro.ar}`, `${makeLine.en}${t.intro.en}`),
    outro: t.outro,
    tip: t.tip ?? null,
    rounds: spiralRounds({
      max: input.max,
      even: input.even,
      decrease: t.decrease,
      backLoop: t.backLoop ?? false,
    }),
    qty,
    accent: input.accent ?? false,
  };
}
