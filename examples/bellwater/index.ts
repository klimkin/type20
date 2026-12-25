import { catalog } from "type20/pf1";
import { bellskates } from "./bellskates";
import { deities } from "./deities";

export const outputName = "Bellwater";

export default catalog({
  name: "Bellwater", author: "Type20 contributors",
  records: [...deities, ...bellskates],
});
