/* Leitura de extratos bancários em CSV.
 * Funciona no navegador (window.MFCsv) e no Node (testes).
 * Aceita UTF-8 e Windows-1252, separador ; , tab ou |, linhas de cabeçalho
 * antes da tabela, colunas separadas de crédito/débito e valores como
 * "R$ -1.234,56", "1.234,56 D", "(50,00)" ou "50,00-". */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MFCsv = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const MAX_VALUE = 1e11;
  const MAX_DESCRIPTION = 300;
  const MAX_CATEGORY = 80;
  const HEADER_SEARCH_ROWS = 40;

  function normalize(text) {
    return String(text || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  /* ---------- Bytes → texto ---------- */

  function decode(input) {
    if (typeof input === "string") return input.replace(/^﻿/, "");
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);

    if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));

    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^﻿/, "");
    } catch {
      // Muitos bancos exportam em Windows-1252 (ANSI).
      return new TextDecoder("windows-1252").decode(bytes);
    }
  }

  function detectUnsupported(text) {
    const head = String(text || "").slice(0, 600);
    if (head.startsWith("PK")) return "Esse arquivo parece ser uma planilha do Excel. No banco, escolha exportar o extrato em CSV.";
    if (head.startsWith("%PDF")) return "Esse arquivo é um PDF. No banco, escolha exportar o extrato em CSV.";
    if (/OFXHEADER|<OFX>/i.test(head)) return "Arquivos OFX ainda não são aceitos. No banco, escolha exportar o extrato em CSV.";
    if (/^\s*<(!doctype|html|\?xml)/i.test(head)) return "Esse arquivo não é um CSV. No banco, escolha exportar o extrato em CSV.";
    if (/[\u0000-\u0008\u000E-\u001F]/.test(head)) return "Não conseguimos ler esse arquivo. Confira se é o extrato em CSV.";
    return null;
  }

  /* ---------- Texto → linhas (RFC 4180, aspas com quebras de linha) ---------- */

  function parseRows(text, delimiter) {
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;
    let line = 1;
    let rowLine = 1;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else {
          if (ch === "\n") line++;
          field += ch;
        }
        continue;
      }
      if (ch === '"' && field.trim() === "") { field = ""; inQuotes = true; }
      else if (ch === delimiter) { row.push(field.trim()); field = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(field.trim());
        rows.push({ cells: row, line: rowLine });
        row = []; field = ""; line++; rowLine = line;
      } else field += ch;
    }
    if (field !== "" || row.length) {
      row.push(field.trim());
      rows.push({ cells: row, line: rowLine });
    }
    return rows.filter((r) => r.cells.some((c) => c !== ""));
  }

  function detectDelimiter(text) {
    const sample = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 30).join("\n");
    let best = ";";
    let bestScore = -1;
    for (const d of [";", ",", "\t", "|"]) {
      const widths = parseRows(sample, d).map((r) => r.cells.length).filter((w) => w > 1);
      if (!widths.length) continue;
      const counts = new Map();
      widths.forEach((w) => counts.set(w, (counts.get(w) || 0) + 1));
      const [modalWidth, modalCount] = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
      const score = modalCount * 100 + modalWidth;
      if (score > bestScore) { bestScore = score; best = d; }
    }
    return best;
  }

  /* ---------- Cabeçalho ---------- */

  const has = (h, words) => words.some((w) => h.includes(w));

  function mapColumns(headerCells) {
    const headers = headerCells.map(normalize);
    const used = new Set();
    const pick = (test) => {
      const idx = headers.findIndex((h, i) => !used.has(i) && h && test(h));
      if (idx >= 0) used.add(idx);
      return idx;
    };

    const date = pick((h) => has(h, ["data", "date", "dia"]) && !has(h, ["valor", "saldo"]));
    const credit = pick((h) => has(h, ["credito", "credit", "entrada", "receita"]) && !has(h, ["saldo", "data"]));
    const debit = pick((h) => has(h, ["debito", "debit", "saida", "despesa"]) && !has(h, ["saldo", "data"]));
    const value = pick((h) => has(h, ["valor", "amount", "value", "quantia", "montante", "importe"]) && !has(h, ["saldo", "balance"]));
    const type = pick((h) => ["tipo", "type", "natureza", "d/c", "c/d", "dc", "cd", "operacao"].includes(h));
    const category = pick((h) => has(h, ["categ"]));
    const descWords = ["descricao", "description", "historico", "lancamento", "memo", "titulo", "estabelecimento", "detalhe", "complemento", "nome", "favorecido", "beneficiario"];
    const description = pick((h) => has(h, descWords));
    const extraDescription = pick((h) => has(h, descWords));

    return { date, value, credit, debit, type, category, description, extraDescription };
  }

  function isHeader(cols) {
    return cols.date >= 0 && (cols.value >= 0 || cols.credit >= 0 || cols.debit >= 0);
  }

  /* ---------- Valores ---------- */

  function parseDate(raw) {
    const text = String(raw || "").trim().split(/[\sT]/)[0];
    if (!text) return null;

    let y; let m; let d;
    let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
    if (match) { [, y, m, d] = match.map(Number); }
    else {
      match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/.exec(text);
      if (!match) return null;
      let [, a, b, yy] = match;
      a = Number(a); b = Number(b); y = Number(yy);
      if (yy.length === 2) y += 2000;
      // Padrão brasileiro dia/mês; só troca se não houver outra leitura possível.
      if (b > 12 && a <= 12) { m = a; d = b; } else { d = a; m = b; }
    }

    if (m < 1 || m > 12 || d < 1 || y < 1900 || y > 2100) return null;
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    if (d > lastDay) return null;
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }

  function parseAmount(raw) {
    let text = String(raw ?? "").replace(/ /g, " ").trim();
    if (!text) return NaN;

    let negative = false;
    let positive = false;
    if (/^\(.*\)$/.test(text)) { negative = true; text = text.slice(1, -1); }
    if (/\d\s*D$/i.test(text)) { negative = true; text = text.replace(/\s*D$/i, ""); }
    else if (/\d\s*C$/i.test(text)) { positive = true; text = text.replace(/\s*C$/i, ""); }

    text = text.replace(/R\$|BRL|\s/gi, "");
    if (text.endsWith("-")) { negative = true; text = text.slice(0, -1); }
    if (text.startsWith("-")) { negative = true; text = text.slice(1); }
    if (text.startsWith("+")) text = text.slice(1);
    if (!/^[\d.,]+$/.test(text) || !/\d/.test(text)) return NaN;

    const lastComma = text.lastIndexOf(",");
    const lastDot = text.lastIndexOf(".");
    if (lastComma >= 0 && lastDot >= 0) {
      text = lastComma > lastDot ? text.replace(/\./g, "").replace(",", ".") : text.replace(/,/g, "");
    } else if (lastComma >= 0) {
      text = /^\d{1,3}(,\d{3})+$/.test(text) && text.split(",").length > 2 ? text.replace(/,/g, "") : text.replace(/,/g, (c, i) => (i === lastComma ? "." : ""));
    } else if (lastDot >= 0 && /^\d{1,3}(\.\d{3})+$/.test(text)) {
      text = text.replace(/\./g, "");
    } else if (lastDot >= 0) {
      const parts = text.split(".");
      const decimals = parts.pop();
      text = `${parts.join("")}.${decimals}`;
    }

    const value = Number(text);
    if (!Number.isFinite(value)) return NaN;
    if (positive) return Math.abs(value);
    return negative ? -Math.abs(value) : value;
  }

  function parseTypeCell(raw) {
    const t = normalize(raw);
    if (!t) return null;
    if (["d", "debito", "debit", "saida", "despesa", "expense", "-"].includes(t) || t.startsWith("saida") || t.startsWith("desp") || t.startsWith("debit")) return "expense";
    if (["c", "credito", "credit", "entrada", "receita", "income", "+"].includes(t) || t.startsWith("entrada") || t.startsWith("receit") || t.startsWith("credit")) return "income";
    return null;
  }

  const IGNORED_DESCRIPTIONS = /^(saldo|s a l d o|total|saldo anterior|saldo do dia|saldo final)\b/;

  /* ---------- Principal ---------- */

  function parse(input, options = {}) {
    const defaultCategory = String(options.defaultCategory || "").trim().slice(0, MAX_CATEGORY) || "Importado";
    const text = decode(input);
    const result = { rows: [], issues: [], ignored: 0, error: null, headerLine: null, delimiter: null };

    if (!text.trim()) {
      result.error = "O arquivo está vazio.";
      return result;
    }
    const unsupported = detectUnsupported(text);
    if (unsupported) {
      result.error = unsupported;
      return result;
    }

    const delimiter = detectDelimiter(text);
    const rows = parseRows(text, delimiter);
    result.delimiter = delimiter;

    let headerIndex = -1;
    let cols = null;
    for (let i = 0; i < Math.min(rows.length, HEADER_SEARCH_ROWS); i++) {
      const candidate = mapColumns(rows[i].cells);
      if (isHeader(candidate)) { headerIndex = i; cols = candidate; break; }
    }

    if (headerIndex < 0) {
      result.error = "Não encontramos as colunas de data e valor. Confira se é o extrato em CSV e se ele tem uma linha com os nomes das colunas (por exemplo: Data, Descrição, Valor).";
      return result;
    }
    result.headerLine = rows[headerIndex].line;

    const cell = (cells, idx) => (idx >= 0 ? String(cells[idx] ?? "").trim() : "");

    for (let i = headerIndex + 1; i < rows.length; i++) {
      const { cells, line } = rows[i];
      const description = [cell(cells, cols.description), cell(cells, cols.extraDescription)]
        .filter(Boolean)
        .filter((v, idx, arr) => arr.indexOf(v) === idx)
        .join(" · ");

      // Linhas de saldo e totais que os bancos misturam ao extrato.
      if (IGNORED_DESCRIPTIONS.test(normalize(description)) || IGNORED_DESCRIPTIONS.test(normalize(cell(cells, cols.date)))) {
        result.ignored++;
        continue;
      }
      // Linhas repetidas do cabeçalho (extratos com várias páginas).
      if (normalize(cell(cells, cols.date)) === normalize(rows[headerIndex].cells[cols.date])) {
        result.ignored++;
        continue;
      }

      const rawDate = cell(cells, cols.date);
      const date = parseDate(rawDate);
      if (!date) {
        result.issues.push({ line, message: rawDate ? `data não reconhecida ("${rawDate.slice(0, 20)}")` : "sem data" });
        continue;
      }

      let amount = NaN;
      if (cols.value >= 0 && cell(cells, cols.value)) {
        amount = parseAmount(cell(cells, cols.value));
      } else {
        const credit = cols.credit >= 0 && cell(cells, cols.credit) ? Math.abs(parseAmount(cell(cells, cols.credit))) : 0;
        const debit = cols.debit >= 0 && cell(cells, cols.debit) ? Math.abs(parseAmount(cell(cells, cols.debit))) : 0;
        if (Number.isNaN(credit) || Number.isNaN(debit)) amount = NaN;
        else amount = credit - debit;
      }

      if (Number.isNaN(amount)) {
        const rawValue = cell(cells, cols.value >= 0 ? cols.value : cols.credit >= 0 ? cols.credit : cols.debit);
        result.issues.push({ line, message: rawValue ? `valor não reconhecido ("${rawValue.slice(0, 20)}")` : "sem valor" });
        continue;
      }
      if (amount === 0) {
        result.ignored++;
        continue;
      }
      if (Math.abs(amount) >= MAX_VALUE) {
        result.issues.push({ line, message: "valor acima do limite permitido" });
        continue;
      }

      let type = amount < 0 ? "expense" : "income";
      const typeFromCell = cols.type >= 0 ? parseTypeCell(cell(cells, cols.type)) : null;
      if (typeFromCell) type = typeFromCell;

      result.rows.push({
        line,
        date,
        value: Math.round(Math.abs(amount) * 100) / 100,
        type,
        category: cell(cells, cols.category).slice(0, MAX_CATEGORY) || defaultCategory,
        group: "variable",
        description: description.slice(0, MAX_DESCRIPTION),
      });
    }

    if (!result.rows.length && !result.issues.length) {
      result.error = "O arquivo não tem lançamentos depois da linha de títulos.";
    }
    return result;
  }

  return { parse, decode, parseRows, detectDelimiter, parseDate, parseAmount, mapColumns };
});
