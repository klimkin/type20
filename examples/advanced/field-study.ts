import { program as p } from "type20/core";
import { adjustment, components, inheritTags, record } from "type20/pf1";

const leopard = record(components.races,"rmLeopard");

export default adjustment({
  id: "pT20StudyR",name: "Wildlife study",placement: "spell",
  help: "Show the type inherited from the installed leopard. Enable to include its name.",
  initiallyEnabled: true,
  setup: [
    p.on("initialize",inheritTags(leopard,"HasType")),
    p.on("summary",[p.set(p.state.name,p.format("Study ",p.tagList(p.self,"HasType","/",true)))]),
  ],
  programs: [
    p.on("display",[p.append(p.state.name,p.format(" - ",p.textField("name",p.definition(leopard.id))))]),
  ],
});
