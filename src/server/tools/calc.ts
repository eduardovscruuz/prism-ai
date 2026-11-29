/**
 * Calculadora sem eval: parser descendente recursivo.
 * Suporta + - * / ^ % (resto), parênteses, menos unário, decimais com ponto ou vírgula,
 * constantes (pi, e) e funções (sqrt, abs, round, floor, ceil, ln, log, log2, exp, sin, cos, tan, min, max, pow).
 */
const FUNCS: Record<string, (...a: number[]) => number> = {
  sqrt: Math.sqrt, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil,
  ln: Math.log, log: Math.log10, log2: Math.log2, exp: Math.exp,
  sin: Math.sin, cos: Math.cos, tan: Math.tan,
  min: Math.min, max: Math.max, pow: Math.pow,
};
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };

export class CalcError extends Error {}

type Tok = { t: "num"; v: number } | { t: "id"; v: string } | { t: "op"; v: string };

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.,]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9.,_]/.test(src[j])) j++;
      const raw = src.slice(i, j).replace(/_/g, "");
      // "1.234,5" → 1234.5 ; "1,5" → 1.5 ; "1.5" → 1.5
      const norm = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
      const v = Number(norm);
      if (!Number.isFinite(v)) throw new CalcError(`Número inválido: ${raw}`);
      out.push({ t: "num", v });
      i = j;
      continue;
    }
    if (/[a-z]/i.test(c)) {
      let j = i;
      while (j < src.length && /[a-z0-9]/i.test(src[j])) j++;
      out.push({ t: "id", v: src.slice(i, j).toLowerCase() });
      i = j;
      continue;
    }
    if ("+-*/^%();×÷".includes(c)) {
      out.push({ t: "op", v: c === "×" ? "*" : c === "÷" ? "/" : c === ";" ? "," : c });
      i++;
      continue;
    }
    throw new CalcError(`Caractere não suportado: "${c}"`);
  }
  return out;
}

export function calculate(expression: string): number {
  if (expression.length > 500) throw new CalcError("Expressão muito longa.");
  // vírgula como separador de argumentos só dentro de funções com ";" — aqui tratamos "max(1; 2)".
  const toks = tokenize(expression);
  let p = 0;
  const peek = () => toks[p];
  const eat = (v?: string) => {
    const t = toks[p];
    if (!t || (v !== undefined && !(t.t === "op" && t.v === v))) throw new CalcError(v ? `Esperado "${v}"` : "Expressão incompleta.");
    p++;
    return t;
  };
  const isOp = (v: string) => peek()?.t === "op" && peek()!.v === v;

  function expr(): number {
    let v = term();
    while (isOp("+") || isOp("-")) v = eat().v === "+" ? v + term() : v - term();
    return v;
  }
  function term(): number {
    let v = unary();
    while (isOp("*") || isOp("/") || isOp("%")) {
      const op = eat().v;
      const r = unary();
      if ((op === "/" || op === "%") && r === 0) throw new CalcError("Divisão por zero.");
      v = op === "*" ? v * r : op === "/" ? v / r : v % r;
    }
    return v;
  }
  function unary(): number {
    if (isOp("-")) { eat(); return -unary(); }
    if (isOp("+")) { eat(); return unary(); }
    return power();
  }
  function power(): number {
    const base = atom();
    if (isOp("^")) { eat(); return Math.pow(base, unary()); }
    return base;
  }
  function atom(): number {
    const t = peek();
    if (!t) throw new CalcError("Expressão incompleta.");
    if (t.t === "num") { p++; return t.v; }
    if (t.t === "op" && t.v === "(") { eat("("); const v = expr(); eat(")"); return v; }
    if (t.t === "id") {
      p++;
      if (Object.hasOwn(CONSTS, t.v) && !isOp("(")) return CONSTS[t.v];
      // hasOwn: nomes herdados (constructor, toString…) nunca viram função.
      const fn = Object.hasOwn(FUNCS, t.v) ? FUNCS[t.v] : undefined;
      if (!fn) throw new CalcError(`Função desconhecida: ${t.v}`);
      eat("(");
      const args = [expr()];
      while (isOp(",")) { eat(); args.push(expr()); }
      eat(")");
      return fn(...args);
    }
    throw new CalcError(`Símbolo inesperado: "${t.v}"`);
  }

  const result = expr();
  if (p < toks.length) throw new CalcError(`Símbolo inesperado: "${String(toks[p].v)}"`);
  if (!Number.isFinite(result)) throw new CalcError("Resultado não é um número finito.");
  return result;
}

/** Data e hora atuais em um fuso IANA (padrão America/Sao_Paulo). */
export function nowIn(timeZone = "America/Sao_Paulo", now = new Date()) {
  try {
    new Intl.DateTimeFormat("pt-BR", { timeZone }).format(now);
  } catch {
    throw new CalcError(`Fuso horário inválido: ${timeZone}. Use um nome IANA, ex.: America/Sao_Paulo, Europe/Lisbon, UTC.`);
  }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZoneName: "longOffset" })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  const offset = (parts.timeZoneName ?? "GMT").replace("GMT", "") || "+00:00";
  return {
    fuso: timeZone,
    data: `${parts.year}-${parts.month}-${parts.day}`,
    hora: `${parts.hour}:${parts.minute}:${parts.second}`,
    utc_offset: offset,
    dia_da_semana: new Intl.DateTimeFormat("pt-BR", { timeZone, weekday: "long" }).format(now),
    por_extenso: new Intl.DateTimeFormat("pt-BR", { timeZone, dateStyle: "full", timeStyle: "short" }).format(now),
    iso_utc: now.toISOString(),
  };
}
