const MFCsv = require("../public/js/csvImport.js");

function win1252(text) {
  // Codifica só os caracteres usados nos testes (Latin-1 coincide com Windows-1252 aqui).
  return Uint8Array.from([...text].map((c) => c.charCodeAt(0)));
}

describe("leitura de extratos CSV", () => {
  it("lê o extrato da conta Nubank (vírgula, valores com ponto)", () => {
    const csv = [
      "Data,Valor,Identificador,Descrição",
      "01/12/2026,-45.90,6a1f-001,Compra no débito - Padaria Pão Quente",
      "02/12/2026,3500.00,6a1f-002,Transferência recebida pelo Pix - Empresa X",
    ].join("\n");
    const r = MFCsv.parse(csv, { defaultCategory: "Importado" });
    expect(r.error).toBeNull();
    expect(r.issues).toEqual([]);
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({ date: "2026-12-01", value: 45.9, type: "expense", category: "Importado", description: "Compra no débito - Padaria Pão Quente" });
    expect(r.rows[1]).toMatchObject({ date: "2026-12-02", value: 3500, type: "income" });
  });

  it("acha a tabela depois das linhas de cabeçalho do banco e junta histórico + descrição", () => {
    const csv = [
      "Extrato Conta Corrente",
      "Conta ;12345-6",
      "Período ;01/11/2026 a 30/11/2026",
      "",
      "Data Lançamento;Histórico;Descrição;Valor;Saldo",
      "05/11/2026;Pix enviado ;Maria Souza;-1.234,56;8.765,44",
      "06/11/2026;Pix recebido;João;R$ 250,00;9.015,44",
    ].join("\r\n");
    const r = MFCsv.parse(csv);
    expect(r.error).toBeNull();
    expect(r.headerLine).toBe(5);
    expect(r.rows).toHaveLength(2);
    expect(r.rows[0]).toMatchObject({ date: "2026-11-05", value: 1234.56, type: "expense", description: "Pix enviado · Maria Souza", line: 6 });
    expect(r.rows[1]).toMatchObject({ value: 250, type: "income" });
  });

  it("entende colunas separadas de crédito e débito num arquivo ANSI com acentos", () => {
    const csv = [
      "Data;Lançamento;Crédito (R$);Débito (R$);Saldo (R$)",
      "10/11/2026;SALDO ANTERIOR;;;1.000,00",
      "11/11/2026;Salário;5.000,00;;6.000,00",
      "12/11/2026;Farmácia São João;;89,90;5.910,10",
    ].join("\n");
    const r = MFCsv.parse(win1252(csv).buffer);
    expect(r.error).toBeNull();
    expect(r.ignored).toBe(1);
    expect(r.rows.map((x) => [x.description, x.type, x.value])).toEqual([
      ["Salário", "income", 5000],
      ["Farmácia São João", "expense", 89.9],
    ]);
  });

  it("aceita sufixo D/C, parênteses, sinal no fim e datas com ano de 2 dígitos", () => {
    expect(MFCsv.parseAmount("1.234,56 D")).toBe(-1234.56);
    expect(MFCsv.parseAmount("1.234,56 C")).toBe(1234.56);
    expect(MFCsv.parseAmount("(50,00)")).toBe(-50);
    expect(MFCsv.parseAmount("50,00-")).toBe(-50);
    expect(MFCsv.parseAmount("- R$ 10,5")).toBe(-10.5);
    expect(MFCsv.parseAmount("1,234.56")).toBe(1234.56);
    expect(MFCsv.parseAmount("1.500")).toBe(1500);
    expect(MFCsv.parseAmount("abc")).toBeNaN();
    expect(MFCsv.parseDate("05/01/26")).toBe("2026-01-05");
    expect(MFCsv.parseDate("2026-01-05T10:00:00")).toBe("2026-01-05");
    expect(MFCsv.parseDate("05.01.2026 14:32")).toBe("2026-01-05");
    expect(MFCsv.parseDate("31/02/2026")).toBeNull();
  });

  it("aponta as linhas com problema sem perder as boas, inclusive com quebra de linha entre aspas", () => {
    const csv = [
      "data;descricao;valor;tipo",
      '01/03/2026;"Compra parcelada\nloja ""Centro""";120,00;D',
      "32/03/2026;Data errada;10,00;D",
      "02/03/2026;Valor errado;dez reais;D",
      "03/03/2026;Valor zerado;0,00;C",
      "04/03/2026;Reembolso;15,00;C",
    ].join("\n");
    const r = MFCsv.parse(csv);
    expect(r.rows.map((x) => x.description)).toEqual(['Compra parcelada\nloja "Centro"', "Reembolso"]);
    expect(r.rows[0].type).toBe("expense");
    expect(r.issues).toEqual([
      { line: 4, message: 'data não reconhecida ("32/03/2026")' },
      { line: 5, message: 'valor não reconhecido ("dez reais")' },
    ]);
    expect(r.ignored).toBe(1);
  });

  it("explica quando o arquivo não é um CSV de extrato", () => {
    expect(MFCsv.parse("").error).toMatch(/vazio/);
    expect(MFCsv.parse("PK\u0003\u0004 conteúdo do xlsx").error).toMatch(/Excel/);
    expect(MFCsv.parse("%PDF-1.7 ...").error).toMatch(/PDF/);
    expect(MFCsv.parse("OFXHEADER:100\nDATA:OFXSGML").error).toMatch(/OFX/);
    expect(MFCsv.parse("nome;email\nAna;ana@x.com").error).toMatch(/colunas de data e valor/);
  });
});

describe("mensagem de erro na importação em lote", () => {
  const { validateBody } = require("../src/middlewares/validate.middleware");
  const { bulkTransactionsSchema } = require("../src/validators/schemas");

  function run(body) {
    let sent = null;
    const res = { status: (code) => ({ json: (payload) => { sent = { code, payload }; } }) };
    validateBody(bulkTransactionsSchema)({ body }, res, () => { sent = { code: 200 }; });
    return sent;
  }

  it("diz qual lançamento tem problema", () => {
    const ok = { type: "expense", value: 10, category: "Mercado", date: "2026-03-01" };
    const out = run({ transactions: [ok, ok, { ...ok, value: -5 }] });
    expect(out.code).toBe(400);
    expect(out.payload.error).toBe("Lançamento 3: Valor deve ser maior que zero");
    expect(run({ transactions: [ok] }).code).toBe(200);
  });
});
