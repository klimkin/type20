import { adjustment } from "type20/pf1";

export default adjustment({
  id: "pT20Store", name: "Type20 Storage",
  storageTrial: {
    Notes: "N".repeat(64), CustDesc: "C".repeat(48), abText2: "A".repeat(24),
    abUserVal: 7, pAdjust: 5, pMode: 3,
  },
});
