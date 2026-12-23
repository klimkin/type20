import { transferLegacyPools } from "type20/core";
import harrowing from "../rules/harrowing";

// Portfolios saved before the T20 IDs hold these. Hero Lab finds the saved fields only under the same IDs.
export default transferLegacyPools({
  ...harrowing, id: "pTsH9Rows", layout: { ...harrowing.layout, kind: "pools", prefix: "TsH" },
});
