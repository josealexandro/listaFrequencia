import { collection, getDocs } from "firebase/firestore";
import { db } from "./firebase";
import {
  dataYMD,
  formatarData,
  formatarHora,
  nomeArquivoPdf,
  nomeArquivoPdfConsolidado,
} from "./format";
import {
  baixarPdf,
  gerarPdfChamada,
  gerarPdfConsolidado,
  type DadosPdf,
  type DadosPdfConsolidado,
  type LinhaPdf,
  type LinhaPdfConsolidado,
} from "./pdf";
import type { Aluno, Chamada, Presenca } from "./tipos";

/** Lê as presenças registradas em uma chamada. */
export async function carregarPresencas(chamadaId: string): Promise<Presenca[]> {
  const snap = await getDocs(collection(db, "chamadas", chamadaId, "presencas"));
  const lista = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Presenca);
  lista.sort(
    (a, b) =>
      (a.confirmadoEm?.toMillis?.() ?? 0) - (b.confirmadoEm?.toMillis?.() ?? 0),
  );
  return lista;
}

/** Monta as linhas (presente/ausente + horário) da chamada. */
export function montarLinhas(chamada: Chamada, presencas: Presenca[]): LinhaPdf[] {
  const mapa = new Map(presencas.map((p) => [p.alunoId, p]));
  return chamada.alunos.map((a) => {
    const p = mapa.get(a.id);
    return {
      nome: a.nome,
      matricula: a.matricula,
      presente: Boolean(p),
      hora: p ? formatarHora(p.confirmadoEm) : "-",
    };
  });
}

/**
 * Gera o PDF da chamada e dispara o download com o nome padrão
 * NOME_DA_TURMA_ANO-MES-DIA_HORARIO.pdf
 */
export async function baixarRelatorio(
  chamada: Chamada,
  presencas: Presenca[],
): Promise<void> {
  const linhas = montarLinhas(chamada, presencas);
  const totalPresentes = linhas.filter((l) => l.presente).length;

  const dados: DadosPdf = {
    turmaNome: chamada.turmaNome,
    cursoNome: chamada.cursoNome,
    dataChamada: formatarData(chamada.abertaEm),
    abertura: formatarHora(chamada.abertaEm),
    encerramento: chamada.encerradaEm ? formatarHora(chamada.encerradaEm) : "-",
    mediadorNome: chamada.mediadorNome,
    linhas,
    totalPresentes,
    totalAusentes: linhas.length - totalPresentes,
  };

  const bytes = await gerarPdfChamada(dados);
  baixarPdf(bytes, nomeArquivoPdf(chamada.turmaNome, chamada.abertaEm));
}

export interface RelatorioConsolidado {
  datas: string[];
  linhas: LinhaPdfConsolidado[];
  periodo: string;
}

export function montarRelatorioConsolidado(
  chamadas: Chamada[],
  presencasPorChamada: Map<string, Presenca[]>,
  alunosDaTurma: Aluno[],
): RelatorioConsolidado {
  const encerradas = chamadas
    .filter((c) => c.status === "encerrada")
    .sort(
      (a, b) =>
        (a.abertaEm?.toMillis?.() ?? 0) - (b.abertaEm?.toMillis?.() ?? 0),
    );

  const alunosMapa = new Map<
    string,
    { id: string; nome: string; dataEntrada?: string; matricula?: string }
  >();

  for (const aluno of alunosDaTurma) {
    alunosMapa.set(aluno.id, {
      id: aluno.id,
      nome: aluno.nome,
      dataEntrada: aluno.dataEntrada,
      matricula: aluno.matricula,
    });
  }

  for (const chamada of encerradas) {
    for (const aluno of chamada.alunos) {
      if (!alunosMapa.has(aluno.id)) {
        alunosMapa.set(aluno.id, {
          id: aluno.id,
          nome: aluno.nome,
          matricula: aluno.matricula,
        });
      }
    }
  }

  const alunosOrdenados = Array.from(alunosMapa.values()).sort((a, b) =>
    a.nome.localeCompare(b.nome, "pt-BR"),
  );

  const datas = encerradas.map((c) => formatarData(c.abertaEm));
  const linhas: LinhaPdfConsolidado[] = alunosOrdenados.map((aluno) => {
    const frequencias = encerradas.map((chamada) => {
      const ymdChamada = dataYMD(chamada.abertaEm);

      if (aluno.dataEntrada && ymdChamada && ymdChamada < aluno.dataEntrada) {
        return "";
      }

      if (!chamada.alunoIds.includes(aluno.id)) {
        return "";
      }

      const presencas = presencasPorChamada.get(chamada.id) || [];
      return presencas.some((p) => p.alunoId === aluno.id) ? "P" : "F";
    });

    return {
      nome: aluno.nome,
      frequencias,
      faltasJustificadas: 0,
      faltas: frequencias.filter((v) => v === "F").length,
    };
  });

  const periodo =
    encerradas.length > 0
      ? `${formatarData(encerradas[0].abertaEm)} a ${formatarData(
          encerradas[encerradas.length - 1].abertaEm,
        )}`
      : "-";

  return { datas, linhas, periodo };
}

export async function baixarRelatorioConsolidado(
  turma: Pick<Chamada, "turmaNome" | "cursoNome">,
  chamadas: Chamada[],
  alunosDaTurma: Aluno[],
): Promise<void> {
  const encerradas = chamadas
    .filter((c) => c.status === "encerrada")
    .sort(
      (a, b) =>
        (a.abertaEm?.toMillis?.() ?? 0) - (b.abertaEm?.toMillis?.() ?? 0),
    );

  const presencas = await Promise.all(
    encerradas.map(async (chamada) => [chamada.id, await carregarPresencas(chamada.id)] as const),
  );
  const presencasPorChamada = new Map(presencas);
  const consolidado = montarRelatorioConsolidado(
    encerradas,
    presencasPorChamada,
    alunosDaTurma,
  );

  const dados: DadosPdfConsolidado = {
    turmaNome: turma.turmaNome,
    cursoNome: turma.cursoNome,
    periodo: consolidado.periodo,
    datas: consolidado.datas,
    linhas: consolidado.linhas,
  };

  const bytes = await gerarPdfConsolidado(dados);
  baixarPdf(
    bytes,
    nomeArquivoPdfConsolidado(
      turma.turmaNome,
      encerradas[0]?.abertaEm,
      encerradas[encerradas.length - 1]?.abertaEm,
    ),
  );
}
