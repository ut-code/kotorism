import { describe, expect, it } from "bun:test";

import { buildConjugation } from "./engine";
import type { VerbEntry } from "./types";

const parler: VerbEntry = {
  id: "parler",
  infinitive: "parler",
  meaning: "話す",
  kind: "regular",
  group: 1,
  auxiliary: "avoir",
};

const finir: VerbEntry = { ...parler, id: "finir", infinitive: "finir", group: 2 };

describe("buildConjugation (フランス語)", () => {
  it("第1群規則動詞 parler の主な時制を活用する", () => {
    const table = buildConjugation(parler);
    expect(table.indicatif.présent).toEqual([
      "parle",
      "parles",
      "parle",
      "parlons",
      "parlez",
      "parlent",
    ]);
    expect(table.indicatif.futurSimple[0]).toBe("parlerai");
    expect(table.conditionnel.présent[3]).toBe("parlerions");
    expect(table.subjonctif.présent[3]).toBe("parlions");
  });

  it("複合時制は助動詞 avoir + 過去分詞で作る", () => {
    const table = buildConjugation(parler);
    expect(table.indicatif.passéComposé[0]).toBe("ai parlé");
    expect(table.indicatif.plusQueParfait[0]).toBe("avais parlé");
    expect(table.conditionnel.passé[0]).toBe("aurais parlé");
  });

  it("第2群規則動詞 finir は -iss- を挟む", () => {
    const table = buildConjugation(finir);
    expect(table.indicatif.présent[3]).toBe("finissons");
    expect(table.indicatif.imparfait[0]).toBe("finissais");
    expect(table.indicatif.passéComposé[0]).toBe("ai fini");
  });
});

describe("buildConjugation (フランス語) の全時制", () => {
  it("第1群規則動詞 parler", () => {
    expect(buildConjugation(parler)).toEqual({
      indicatif: {
        présent: ["parle", "parles", "parle", "parlons", "parlez", "parlent"],
        imparfait: ["parlais", "parlais", "parlait", "parlions", "parliez", "parlaient"],
        passéSimple: ["parlai", "parlas", "parla", "parlâmes", "parlâtes", "parlèrent"],
        passéComposé: ["ai parlé", "as parlé", "a parlé", "avons parlé", "avez parlé", "ont parlé"],
        plusQueParfait: [
          "avais parlé",
          "avais parlé",
          "avait parlé",
          "avions parlé",
          "aviez parlé",
          "avaient parlé",
        ],
        futurSimple: ["parlerai", "parleras", "parlera", "parlerons", "parlerez", "parleront"],
        futurAntérieur: [
          "aurai parlé",
          "auras parlé",
          "aura parlé",
          "aurons parlé",
          "aurez parlé",
          "auront parlé",
        ],
      },
      conditionnel: {
        présent: ["parlerais", "parlerais", "parlerait", "parlerions", "parleriez", "parleraient"],
        passé: [
          "aurais parlé",
          "aurais parlé",
          "aurait parlé",
          "aurions parlé",
          "auriez parlé",
          "auraient parlé",
        ],
      },
      subjonctif: {
        présent: ["parle", "parles", "parle", "parlions", "parliez", "parlent"],
        passé: ["aie parlé", "aies parlé", "ait parlé", "ayons parlé", "ayez parlé", "aient parlé"],
      },
    });
  });

  it("第2群規則動詞 finir", () => {
    const table = buildConjugation(finir);
    expect(table.indicatif.présent).toEqual([
      "finis",
      "finis",
      "finit",
      "finissons",
      "finissez",
      "finissent",
    ]);
    expect(table.indicatif.passéSimple).toEqual([
      "finis",
      "finis",
      "finit",
      "finîmes",
      "finîtes",
      "finirent",
    ]);
    expect(table.indicatif.futurSimple[0]).toBe("finirai");
    expect(table.subjonctif.présent).toEqual([
      "finisse",
      "finisses",
      "finisse",
      "finissions",
      "finissiez",
      "finissent",
    ]);
  });

  it("第3群規則動詞 vendre は未来の語幹で e を落とし、過去分詞は -u", () => {
    const table = buildConjugation({ ...parler, id: "vendre", infinitive: "vendre", group: 3 });
    expect(table.indicatif.présent).toEqual([
      "vends",
      "vends",
      "vend",
      "vendons",
      "vendez",
      "vendent",
    ]);
    expect(table.indicatif.imparfait[0]).toBe("vendais");
    expect(table.indicatif.passéSimple).toEqual([
      "vendis",
      "vendis",
      "vendit",
      "vendîmes",
      "vendîtes",
      "vendirent",
    ]);
    expect(table.indicatif.futurSimple[0]).toBe("vendrai");
    expect(table.subjonctif.présent).toEqual([
      "vende",
      "vendes",
      "vende",
      "vendions",
      "vendiez",
      "vendent",
    ]);
    expect(table.indicatif.passéComposé[0]).toBe("ai vendu");
  });

  it("助動詞 être の動詞は、複合時制を être で作る", () => {
    const table = buildConjugation({
      ...parler,
      id: "arriver",
      infinitive: "arriver",
      auxiliary: "être",
    });
    expect(table.indicatif.passéComposé[0]).toBe("suis arrivé");
    expect(table.indicatif.plusQueParfait[0]).toBe("étais arrivé");
    expect(table.indicatif.futurAntérieur[0]).toBe("serai arrivé");
    expect(table.conditionnel.passé[0]).toBe("serais arrivé");
    expect(table.subjonctif.passé[0]).toBe("sois arrivé");
  });

  it("不規則動詞は、指定した半過去の語幹を使う", () => {
    const être: VerbEntry = {
      id: "être",
      infinitive: "être",
      meaning: "〜である",
      kind: "irregular",
      auxiliary: "avoir",
      pastParticiple: "été",
      présent: ["suis", "es", "est", "sommes", "êtes", "sont"],
      subjonctifPrésent: ["sois", "sois", "soit", "soyons", "soyez", "soient"],
      passéSimple: ["fus", "fus", "fut", "fûmes", "fûtes", "furent"],
      futurStem: "ser",
      imparfaitStem: "ét",
    };
    const table = buildConjugation(être);
    expect(table.indicatif.imparfait[0]).toBe("étais");
    expect(table.indicatif.futurSimple[0]).toBe("serai");
    expect(table.indicatif.passéComposé[0]).toBe("ai été");
  });
});

describe("半過去の語幹", () => {
  it("nous の形の末尾の -ons だけを取り除く（consoler → consolais）", () => {
    const consoler: VerbEntry = { ...parler, id: "consoler", infinitive: "consoler" };
    expect(buildConjugation(consoler).indicatif.imparfait[0]).toBe("consolais");
  });
});
