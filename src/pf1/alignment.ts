import { select, type Effect, type Guard } from "../dsl";

const axes = {
  LG: ["Lawful", "Good"],
  NG: ["NeutralLC", "Good"],
  CG: ["Chaotic", "Good"],
  LN: ["Lawful", "NeutralGE"],
  N: ["NeutralLC", "NeutralGE"],
  CN: ["Chaotic", "NeutralGE"],
  LE: ["Lawful", "Evil"],
  NE: ["NeutralLC", "Evil"],
  CE: ["Chaotic", "Evil"],
} as const;

export type Alignment = keyof typeof axes;
export const alignments = Object.freeze(Object.keys(axes) as Alignment[]);
type NonNeutral = Exclude<Alignment, "N">;

const opposite: Record<NonNeutral, NonNeutral> = {
  LG: "CE",
  NG: "NE",
  CG: "LE",
  LN: "CN",
  CN: "LN",
  LE: "CG",
  NE: "NG",
  CE: "LG",
};

type AlignmentCase = {
  self: Alignment;
  opposed: NonNeutral | undefined;
  guard: Guard;
};

// Row adjustments use Duration. A pooled editor presents the choices in its form.
function alignmentCases(neutral: readonly NonNeutral[]) {
  const cases = alignments.flatMap<AlignmentCase>((self) => {
    const tags = axes[self].map((axis) => `Alignment.${axis}`);
    if (self !== "N") return [{ self, opposed: opposite[self], guard: { tags } }];
    if (neutral.length <= 1) return [{ self, opposed: neutral[0], guard: { tags } }];
    return neutral.map((opposed) => ({ self, opposed, guard: { tags, input: opposed } }));
  });
  const prompt =
    neutral.length > 1 ? `Check alignment or Duration: ${neutral.join("/")}` : "Check alignment";
  return { cases, prompt };
}

type Outcomes = Readonly<{
  neutralOpposition?: readonly NonNeutral[];
  opposite: Effect;
  identical: Effect;
  otherwise: Effect;
}>;

export function byAlignment(outcomes: Outcomes) {
  const { cases, prompt } = alignmentCases(outcomes.neutralOpposition ?? []);
  return (alignment: Alignment) =>
    select(
      cases.map(({ self, opposed, guard }) => {
        if (alignment === self) return { ...guard, effect: outcomes.identical };
        if (alignment === opposed) return { ...guard, effect: outcomes.opposite };
        return { ...guard, effect: outcomes.otherwise };
      }),
      prompt,
      { missing: "Choose an alignment on Background or enter effects manually.", choice: "Opposite alignment" },
    );
}
