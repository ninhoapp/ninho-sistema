// Confere que o painel diz a MESMA coisa que o app sobre noite x soneca.
// Os sonos abaixo são de verdade (18/11 a 04/12 de 2026), do banco, no fuso de
// Brasília; o app guarda o mesmo fixture em
// Ninho-expo/src/features/sleep/__fixtures__/sonoReal.ts e o testa no jest
// (sonoReal.test.ts). Mude os dois juntos.
//
//   node scripts/conferir-sono-real.cjs
//
// Existe porque o painel chamava o sono das 19h50 de 03/12 de 4ª soneca e o
// app, de noite (reclamação da consultora, 04/12/2026).

const path = require("path");
const raiz = path.join(__dirname, "..");
const jiti = require(path.join(raiz, "node_modules/jiti"))(__filename, { alias: { "@": raiz }, interopDefault: true });
const R = jiti(path.join(raiz, "lib/consultoras-rotina.ts"));

const SONOS = [
  ["2026-11-17 22:15", "2026-11-18 03:40", "noite"],
  ["2026-11-18 05:12", "2026-11-18 07:52", "noite"],
  ["2026-11-18 09:57", "2026-11-18 10:48", "soneca"],
  ["2026-11-18 12:50", "2026-11-18 13:40", "soneca"],
  ["2026-11-18 15:42", "2026-11-18 17:26", null],
  ["2026-11-18 19:21", "2026-11-18 19:53", null],
  ["2026-11-18 20:55", "2026-11-19 04:59", "noite"],
  ["2026-11-19 05:30", "2026-11-19 06:58", "noite"],
  ["2026-11-19 08:42", "2026-11-19 09:31", null],
  ["2026-11-19 11:18", "2026-11-19 12:20", "soneca"],
  ["2026-11-19 15:12", "2026-11-19 15:55", "soneca"],
  ["2026-11-19 17:44", "2026-11-19 19:03", null],
  ["2026-11-19 21:40", "2026-11-20 05:25", "noite"],
  ["2026-11-20 06:00", "2026-11-20 06:36", "noite"],
  ["2026-11-20 09:20", "2026-11-20 10:44", "soneca"],
  ["2026-11-20 12:25", "2026-11-20 15:00", "soneca"],
  ["2026-11-20 17:40", "2026-11-20 18:42", "soneca"],
  ["2026-11-20 20:42", "2026-11-21 06:52", "noite"],
  ["2026-11-21 09:03", "2026-11-21 09:55", "soneca"],
  ["2026-11-21 12:07", "2026-11-21 12:54", null],
  ["2026-11-21 14:52", "2026-11-21 16:25", "soneca"],
  ["2026-11-21 19:17", "2026-11-21 19:50", "noite"],
  ["2026-11-21 21:22", "2026-11-22 06:45", "noite"],
  ["2026-11-22 09:03", "2026-11-22 10:22", "soneca"],
  ["2026-11-22 12:46", "2026-11-22 13:00", "soneca"],
  ["2026-11-22 13:40", "2026-11-22 13:55", null],
  ["2026-11-22 15:05", "2026-11-22 16:35", "soneca"],
  ["2026-11-22 18:51", "2026-11-22 19:24", "soneca"],
  ["2026-11-22 21:27", "2026-11-23 07:19", "noite"],
  ["2026-11-23 09:10", "2026-11-23 10:33", "soneca"],
  ["2026-11-23 12:39", "2026-11-23 13:13", "soneca"],
  ["2026-11-23 14:38", "2026-11-23 15:49", "soneca"],
  ["2026-11-23 15:54", "2026-11-23 16:36", null],
  ["2026-11-23 19:26", "2026-11-23 20:21", "noite"],
  ["2026-11-23 21:10", "2026-11-24 07:24", "noite"],
  ["2026-11-24 09:23", "2026-11-24 10:21", null],
  ["2026-11-24 12:21", "2026-11-24 14:20", "soneca"],
  ["2026-11-24 16:40", "2026-11-24 17:45", "soneca"],
  ["2026-11-24 20:22", "2026-11-24 21:34", "noite"],
  ["2026-11-24 22:23", "2026-11-25 06:11", "noite"],
  ["2026-11-25 08:36", "2026-11-25 10:07", "soneca"],
  ["2026-11-25 12:26", "2026-11-25 12:58", null],
  ["2026-11-25 13:04", "2026-11-25 13:51", "soneca"],
  ["2026-11-25 16:18", "2026-11-25 17:27", "soneca"],
  ["2026-11-25 19:31", "2026-11-25 19:50", "soneca"],
  ["2026-11-25 21:15", "2026-11-26 07:30", "noite"],
  ["2026-11-26 09:36", "2026-11-26 10:05", "soneca"],
  ["2026-11-26 11:31", "2026-11-26 12:21", "soneca"],
  ["2026-11-26 14:34", "2026-11-26 15:02", "soneca"],
  ["2026-11-26 15:13", "2026-11-26 16:27", "soneca"],
  ["2026-11-26 17:44", "2026-11-26 18:09", "soneca"],
  ["2026-11-27 09:23", "2026-11-27 10:47", "soneca"],
  ["2026-11-27 12:47", "2026-11-27 13:50", "soneca"],
  ["2026-11-27 16:02", "2026-11-27 16:55", "soneca"],
  ["2026-11-27 18:53", "2026-11-27 19:27", "soneca"],
  ["2026-11-27 21:16", "2026-11-28 06:16", "noite"],
  ["2026-11-28 08:15", "2026-11-28 10:15", "soneca"],
  ["2026-11-28 12:20", "2026-11-28 13:07", "soneca"],
  ["2026-11-28 15:32", "2026-11-28 17:29", "soneca"],
  ["2026-11-28 19:34", "2026-11-28 20:25", "noite"],
  ["2026-11-28 21:40", "2026-11-29 06:32", null],
  ["2026-11-29 08:20", "2026-11-29 10:15", "soneca"],
  ["2026-11-29 12:24", "2026-11-29 13:03", "soneca"],
  ["2026-11-29 14:36", "2026-11-29 16:16", "soneca"],
  ["2026-11-29 18:57", "2026-11-29 19:59", null],
  ["2026-11-29 21:30", "2026-11-30 08:20", "noite"],
  ["2026-11-30 11:04", "2026-11-30 11:40", "soneca"],
  ["2026-11-30 14:06", "2026-11-30 15:21", "soneca"],
  ["2026-11-30 17:19", "2026-11-30 18:20", "soneca"],
  ["2026-11-30 21:28", "2026-12-01 08:05", "noite"],
  ["2026-12-01 10:18", "2026-12-01 10:25", null],
  ["2026-12-01 10:20", "2026-12-01 11:04", "soneca"],
  ["2026-12-01 12:40", "2026-12-01 13:15", "soneca"],
  ["2026-12-01 16:18", "2026-12-01 18:39", "soneca"],
  ["2026-12-01 21:16", "2026-12-02 08:30", "noite"],
  ["2026-12-02 10:40", "2026-12-02 11:36", "soneca"],
  ["2026-12-02 13:32", "2026-12-02 14:25", "soneca"],
  ["2026-12-02 16:58", "2026-12-02 17:38", "soneca"],
  ["2026-12-02 19:48", "2026-12-02 20:35", "noite"],
  ["2026-12-02 21:35", "2026-12-03 08:20", "noite"],
  ["2026-12-03 10:17", "2026-12-03 10:41", "soneca"],
  ["2026-12-03 12:50", "2026-12-03 14:50", "soneca"],
  ["2026-12-03 17:00", "2026-12-03 17:33", "soneca"],
  ["2026-12-03 19:50", "2026-12-03 20:15", "noite"],
  ["2026-12-03 21:34", "2026-12-04 07:20", "noite"],
  ["2026-12-04 09:25", "2026-12-04 10:19", "soneca"],
  ["2026-12-04 12:15", "2026-12-04 14:15", "soneca"],
  ["2026-12-04 16:10", "2026-12-04 16:58", "soneca"],
  ["2026-12-04 19:55", "2026-12-04 20:19", "noite"],
  ["2026-12-04 20:45", "2026-12-04 21:00", "noite"],
];

const ms = (s) => new Date(s.replace(" ", "T") + ":00-03:00").getTime();
const hhmm = (x) => new Date(x - 3 * 3600000).toISOString().slice(11, 16);
const AGORA = ms("2026-12-04 22:00");

const regs = SONOS.map(([a, b, p]) => ({
  tipo: "sleep",
  inicio: new Date(ms(a)).toISOString(),
  fim: new Date(ms(b)).toISOString(),
  detalhe: p ? { periodo: p } : {},
}));

const { periodos, perfil } = R.periodosDaRotina(regs, AGORA);
const sonecasDe = (dia) => SONOS.filter(([a]) => a.startsWith(dia) && periodos.get(ms(a)) === "soneca").map(([a]) => a.slice(11));

const ESPERADO = [
  // dia, hora em que a noite começa, sonecas do dia
  //
  // Regra do dono (06/12/2026): o que a pessoa marcou no registro vale
  // sempre, aqui e no app; nada é deduzido por cima. Marcou errado, ela
  // corrige no registro. Nestes 4 dias o sono do fim da tarde está gravado
  // como "noite", então é ele que começa a noite.
  ["2026-11-21", "19:17", ["09:03", "12:07", "14:52"]],
  ["2026-11-28", "19:34", ["08:15", "12:20", "15:32"]],
  ["2026-12-02", "19:48", ["10:40", "13:32", "16:58"]],
  // O dia da reclamação da consultora: o sono das 19h50 está gravado como
  // "noite". No painel ele aparecia como 4ª soneca por uma regra que só ele
  // tinha (a noite começava no 1º sono de 90 min ou mais) — essa saiu.
  ["2026-12-03", "19:50", ["10:17", "12:50", "17:00"]],
  // Sono do fim do dia SEM marca: aí sim a regra decide, e tem de decidir
  // igual nos dois lados. O das 19h21 vira soneca.
  ["2026-11-18", "20:55", ["09:57", "12:50", "15:42", "19:21"]],
];

let erros = 0;
const conferir = (nome, foi, esperado) => {
  const ok = JSON.stringify(foi) === JSON.stringify(esperado);
  if (!ok) erros++;
  console.log(`${ok ? "ok  " : "ERRO"} ${nome}: ${JSON.stringify(foi)}${ok ? "" : " (esperado " + JSON.stringify(esperado) + ")"}`);
};

conferir("perfil do bebê", [perfil.acordaMin, perfil.despertarMaxMin, perfil.manhas], [442, 60, 12]);
for (const [dia, comeca, sonecas] of ESPERADO) {
  const n = R.noiteDe(regs, dia, AGORA);
  conferir(`${dia} noite começa`, n.dormiu ? hhmm(n.dormiu) : null, comeca);
  conferir(`${dia} sonecas`, sonecasDe(dia), sonecas);
}

console.log(erros ? erros + " diferenca(s)." : "Tudo igual ao app.");
process.exit(erros ? 1 : 0);
