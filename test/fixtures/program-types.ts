import { program as p } from "type20/core";

export function typeChecks() {
  // @ts-expect-error A calculated field cannot back an editable counter.
  const counter: p.Control = { id: "invalid",kind: "counter",bind: p.state.cost };
  // @ts-expect-error Numeric storage rejects a text expression.
  p.set(p.state.value(),p.state.name);
  // @ts-expect-error A selected pick is not a string.
  p.set(p.state.name,p.child("svFort"));
  // @ts-expect-error A condition cannot be used as an amount.
  p.increase(p.state.cost,p.gt(p.totalLevels,2));
  return counter;
}
