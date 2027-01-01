const { inferInstitutionMeta, inferItemInstitution } = require("../src/services/pluggy.service");

describe("bank recognition for synced accounts", () => {
  const nubankChecking = {
    id: "a1",
    type: "BANK",
    name: "Conta Corrente",
    bankData: { transferNumber: "0260/0001/12345-6" },
  };
  const goldCard = { id: "c1", type: "CREDIT", name: "Gold", number: "**** 1234" };

  it("recognizes a Nubank card named only 'Gold' through its sibling account in the same connection", () => {
    const item = inferItemInstitution([nubankChecking, goldCard]);
    expect(item.name).toBe("Nubank");
    const meta = inferInstitutionMeta(goldCard, "MeuPluggy", "", item);
    expect(meta.name).toBe("Nubank");
    expect(meta.matched).toBe(true);
  });

  it("recognizes a bank account by its bank code when the name is generic", () => {
    expect(inferInstitutionMeta(nubankChecking, "MeuPluggy").name).toBe("Nubank");
  });

  it("never uses a card's own name as its bank, and never guesses when banks disagree", () => {
    expect(inferInstitutionMeta(goldCard, "MeuPluggy").name).toBe("");
    const mixed = inferItemInstitution([
      nubankChecking,
      { id: "a2", type: "BANK", name: "Conta Itaú" },
      goldCard,
    ]);
    expect(mixed).toBeNull();
  });

  it("keeps the card's own bank when its name says it", () => {
    const itauCard = { id: "c2", type: "CREDIT", name: "Itaú Click Platinum" };
    const meta = inferInstitutionMeta(itauCard, "MeuPluggy", "", { name: "Nubank", color: "#820AD1" });
    expect(meta.name).toBe("Itaú");
  });
});
