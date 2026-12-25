import { deity, domains, prose, weapons } from "type20/pf1";

const sources = [{ source: "T20Bell", parent: "UserParent", name: "Bellwater" }];

export const deities = [
  deity({
    id: "deiT20Kell", name: "Kell of the Weighhouse", sources, alignment: "LE",
    nation: "Bellwater", portfolio: "Tolls, debts, and the weight of a promise",
    symbol: "A scale with a ferry in each pan", sacredAnimal: "Heron",
    worshippers: "Lock keepers, moneylenders, and customs officers",
    domains: [domains.law, domains.greed, domains.tyranny], favoredWeapons: [weapons.longspear],
    description: prose`
      Kell weighs every ship twice, once on arrival and once when it leaves. A captain who
      cannot account for the difference must leave a crew member behind as surety.

      **At the shrine**\
      A brass heron holds the harbor ledger in its beak. Each dawn it reads the names of
      debtors aloud in the voices of their children.
    `,
  }),
  deity({
    id: "deiT20Rusk", name: "Rusk of the Cut Rope", sources, alignment: "CE",
    nation: "Bellwater", portfolio: "Mutiny, wrecks, and sudden changes of course",
    symbol: "A knotted rope cut through the knot", sacredAnimal: "Gull",
    worshippers: "Wreckers, deserters, and pilots who sell false charts",
    domains: [domains.chaos, domains.destruction, domains.trickery], favoredWeapons: [weapons.dagger],
    description: prose`
      When a debtor calls on Rusk, every mooring in the harbor parts at once.
      The debtor has until the tide turns to find a ship and flee.

      **At the shrine**\
      Cut a length from the rope around the altar. The next stranger to tie a knot in it
      will take the blame for your escape.
    `,
  }),
];
