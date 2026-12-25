import harrowing from "../../rules/harrowing";

export const original = { ...harrowing, id: "pTsH9Rows", layout: { ...harrowing.layout, kind: "pools", prefix: "TsH" } } as const;
export const legacy = {
  ...original,
  endWhen: "allConsumed" as const,
  source: { ...harrowing.source, help: [
    "For true neutral, replace DRAW in Duration with LG, LE, CG or CE.",
    "Crown affects attacks, the three saves, skills and initiative on the sheet.",
    "Apply other d20 checks manually. Remove after fulfillment or one day per caster level.",
  ].join(" ") },
  layout: { childPrefix: "pTsHslot", tagPrefix: "TsHrow", labelPrefix: "H" },
};
