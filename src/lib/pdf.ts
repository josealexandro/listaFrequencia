import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

export interface LinhaPdf {
  nome: string;
  matricula?: string;
  presente: boolean;
  hora: string;
}

export interface DadosPdf {
  turmaNome: string;
  cursoNome?: string;
  dataChamada: string; // DD/MM/AAAA
  abertura: string; // HH:MM
  encerramento: string; // HH:MM
  mediadorNome: string;
  linhas: LinhaPdf[];
  totalPresentes: number;
  totalAusentes: number;
}

export interface LinhaPdfConsolidado {
  nome: string;
  frequencias: string[];
  faltasJustificadas: number;
  faltas: number;
}

export interface DadosPdfConsolidado {
  turmaNome: string;
  cursoNome?: string;
  periodo: string;
  datas: string[];
  linhas: LinhaPdfConsolidado[];
}

const A4: [number, number] = [595.28, 841.89];
const A4_PAISAGEM: [number, number] = [841.89, 595.28];
const M = 50;

function cortar(fonte: PDFFont, texto: string, largura: number, tam: number): string {
  if (fonte.widthOfTextAtSize(texto, tam) <= largura) return texto;
  let t = texto;
  while (t.length > 1 && fonte.widthOfTextAtSize(t + "...", tam) > largura) {
    t = t.slice(0, -1);
  }
  return t + "...";
}

/** Gera o PDF da chamada (aparência limpa, adequada para impressão). */
export async function gerarPdfChamada(d: DadosPdf): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);

  const cinza = rgb(0.42, 0.47, 0.55);
  const escuro = rgb(0.11, 0.15, 0.21);
  const linhaCor = rgb(0.82, 0.85, 0.89);
  const verde = rgb(0.09, 0.5, 0.24);
  const vermelho = rgb(0.72, 0.16, 0.16);

  let pagina: PDFPage = doc.addPage(A4);
  let y = A4[1] - M;

  // cabeçalho da tabela (usado também ao trocar de página)
  const colunas = [
    { titulo: "#", x: M, largura: 28 },
    { titulo: "Aluno", x: M + 28, largura: 205 },
    { titulo: "Matrícula", x: M + 233, largura: 85 },
    { titulo: "Situação", x: M + 318, largura: 85 },
    { titulo: "Horário", x: M + 403, largura: 92 },
  ];

  const desenharCabecalhoTabela = () => {
    pagina.drawRectangle({
      x: M,
      y: y - 6,
      width: A4[0] - 2 * M,
      height: 22,
      color: rgb(0.937, 0.953, 0.973),
    });
    for (const c of colunas) {
      pagina.drawText(c.titulo, {
        x: c.x + 6,
        y: y + 1,
        size: 10,
        font: negrito,
        color: escuro,
      });
    }
    y -= 22;
  };

  const novaPagina = () => {
    pagina = doc.addPage(A4);
    y = A4[1] - M;
    desenharCabecalhoTabela();
  };

  // ---------- título ----------
  pagina.drawText("RELATÓRIO DE CHAMADA", {
    x: M,
    y: y - 14,
    size: 16,
    font: negrito,
    color: escuro,
  });
  y -= 44;

  // ---------- informações ----------
  const info: [string, string][] = [
    ["Turma:", d.turmaNome],
    ["Curso:", d.cursoNome || "-"],
    ["Data:", d.dataChamada],
    ["Abertura / Encerramento:", `${d.abertura} / ${d.encerramento}`],
    ["Mediador responsável:", d.mediadorNome],
  ];
  for (const [rotulo, valor] of info) {
    pagina.drawText(rotulo, { x: M, y, size: 11, font: negrito, color: cinza });
    pagina.drawText(cortar(normal, valor, 380, 11), {
      x: M + 160,
      y,
      size: 11,
      font: normal,
      color: escuro,
    });
    y -= 17;
  }

  y -= 12;
  desenharCabecalhoTabela();

  // ---------- linhas ----------
  let indice = 0;
  for (const l of d.linhas) {
    if (y < M + 60) novaPagina();
    indice += 1;

    pagina.drawText(String(indice), {
      x: colunas[0].x + 6,
      y,
      size: 10,
      font: normal,
      color: cinza,
    });
    pagina.drawText(cortar(normal, l.nome, colunas[1].largura - 8, 10), {
      x: colunas[1].x + 6,
      y,
      size: 10,
      font: normal,
      color: escuro,
    });
    pagina.drawText(l.matricula || "-", {
      x: colunas[2].x + 6,
      y,
      size: 10,
      font: normal,
      color: cinza,
    });
    pagina.drawText(l.presente ? "PRESENTE" : "AUSENTE", {
      x: colunas[3].x + 6,
      y,
      size: 10,
      font: negrito,
      color: l.presente ? verde : vermelho,
    });
    pagina.drawText(l.presente ? l.hora : "-", {
      x: colunas[4].x + 6,
      y,
      size: 10,
      font: normal,
      color: escuro,
    });

    pagina.drawLine({
      start: { x: M, y: y - 6 },
      end: { x: A4[0] - M, y: y - 6 },
      thickness: 0.5,
      color: linhaCor,
    });
    y -= 20;
  }

  if (d.linhas.length === 0) {
    pagina.drawText("Nenhum aluno ativo nesta chamada.", {
      x: M + 6,
      y,
      size: 10,
      font: normal,
      color: cinza,
    });
    y -= 20;
  }

  // ---------- totais ----------
  if (y < M + 70) novaPagina();
  y -= 10;
  pagina.drawLine({
    start: { x: M, y: y + 10 },
    end: { x: A4[0] - M, y: y + 10 },
    thickness: 1,
    color: cinza,
  });
  pagina.drawText(
    `Total de alunos: ${d.linhas.length}    Presentes: ${d.totalPresentes}    Ausentes: ${d.totalAusentes}`,
    { x: M, y, size: 11, font: negrito, color: escuro },
  );
  y -= 24;
  pagina.drawText(
    `Documento gerado automaticamente pelo sistema em ${d.dataChamada}, fuso horário America/Recife.`,
    { x: M, y, size: 9, font: normal, color: cinza },
  );

  return doc.save();
}

export async function gerarPdfConsolidado(
  d: DadosPdfConsolidado,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);

  const cinza = rgb(0.42, 0.47, 0.55);
  const escuro = rgb(0.11, 0.15, 0.21);
  const linhaCor = rgb(0.82, 0.85, 0.89);
  const azulClaro = rgb(0.937, 0.953, 0.973);

  const margem = 28;
  const larguraPagina = A4_PAISAGEM[0];
  const alturaPagina = A4_PAISAGEM[1];
  const larguraNome = 265;
  const larguraData = 44;
  const larguraTotal = 38;
  const larguraUtil =
    larguraPagina - margem * 2 - larguraNome - larguraTotal * 2;
  const datasPorPagina = Math.max(1, Math.floor(larguraUtil / larguraData));
  const gruposDatas: Array<{ inicio: number; fim: number }> = [];
  for (let i = 0; i < d.datas.length; i += datasPorPagina) {
    gruposDatas.push({ inicio: i, fim: Math.min(i + datasPorPagina, d.datas.length) });
  }
  if (gruposDatas.length === 0) {
    gruposDatas.push({ inicio: 0, fim: 0 });
  }

  const linhasPorPagina = 22;

  const desenharPagina = (
    grupo: { inicio: number; fim: number },
    linhas: LinhaPdfConsolidado[],
    indiceGrupo: number,
  ) => {
    const pagina = doc.addPage(A4_PAISAGEM);
    let y = alturaPagina - margem;

    pagina.drawText("RELATORIO CONSOLIDADO DE FREQUENCIA", {
      x: margem,
      y: y - 8,
      size: 16,
      font: negrito,
      color: escuro,
    });
    y -= 28;

    const info: [string, string][] = [
      ["Turma:", d.turmaNome],
      ["Curso:", d.cursoNome || "-"],
      ["Periodo:", d.periodo],
      [
        "Datas nesta pagina:",
        grupo.fim > grupo.inicio
          ? `${d.datas[grupo.inicio]} a ${d.datas[grupo.fim - 1]}`
          : "-",
      ],
    ];
    for (const [rotulo, valor] of info) {
      pagina.drawText(rotulo, {
        x: margem,
        y,
        size: 10,
        font: negrito,
        color: cinza,
      });
      pagina.drawText(cortar(normal, valor, 520, 10), {
        x: margem + 118,
        y,
        size: 10,
        font: normal,
        color: escuro,
      });
      y -= 14;
    }

    if (gruposDatas.length > 1) {
      pagina.drawText(`Parte ${indiceGrupo + 1} de ${gruposDatas.length}`, {
        x: larguraPagina - margem - 90,
        y: alturaPagina - margem - 8,
        size: 9,
        font: normal,
        color: cinza,
      });
    }

    y -= 8;
    const cabecalhoY = y;
    pagina.drawRectangle({
      x: margem,
      y: cabecalhoY - 6,
      width: larguraPagina - margem * 2,
      height: 22,
      color: azulClaro,
    });

    let x = margem;
    pagina.drawText("Aluno", {
      x: x + 6,
      y: cabecalhoY,
      size: 10,
      font: negrito,
      color: escuro,
    });
    x += larguraNome;

    for (let i = grupo.inicio; i < grupo.fim; i += 1) {
      pagina.drawText(d.datas[i], {
        x: x + 4,
        y: cabecalhoY,
        size: 9,
        font: negrito,
        color: escuro,
      });
      x += larguraData;
    }

    pagina.drawText("FJ", {
      x: x + 7,
      y: cabecalhoY,
      size: 10,
      font: negrito,
      color: escuro,
    });
    x += larguraTotal;
    pagina.drawText("F", {
      x: x + 10,
      y: cabecalhoY,
      size: 10,
      font: negrito,
      color: escuro,
    });

    y -= 24;

    for (const linha of linhas) {
      let linhaX = margem;
      pagina.drawText(cortar(normal, linha.nome, larguraNome - 10, 10), {
        x: linhaX + 6,
        y,
        size: 10,
        font: normal,
        color: escuro,
      });
      linhaX += larguraNome;

      for (let i = grupo.inicio; i < grupo.fim; i += 1) {
        const valor = linha.frequencias[i] || "";
        pagina.drawText(valor, {
          x: linhaX + 14,
          y,
          size: 10,
          font: valor ? negrito : normal,
          color: escuro,
        });
        linhaX += larguraData;
      }

      pagina.drawText(String(linha.faltasJustificadas), {
        x: linhaX + 12,
        y,
        size: 10,
        font: normal,
        color: escuro,
      });
      linhaX += larguraTotal;
      pagina.drawText(String(linha.faltas), {
        x: linhaX + 14,
        y,
        size: 10,
        font: normal,
        color: escuro,
      });

      pagina.drawLine({
        start: { x: margem, y: y - 6 },
        end: { x: larguraPagina - margem, y: y - 6 },
        thickness: 0.5,
        color: linhaCor,
      });
      y -= 20;
    }

    if (linhas.length === 0) {
      pagina.drawText("Nenhum registro consolidado encontrado para esta turma.", {
        x: margem + 6,
        y,
        size: 10,
        font: normal,
        color: cinza,
      });
      y -= 20;
    }

    pagina.drawText(
      "P = Presenca   F = Falta   FJ = Falta justificada (quando aplicavel)",
      {
        x: margem,
        y: margem - 4,
        size: 9,
        font: normal,
        color: cinza,
      },
    );
  };

  for (let grupoIndex = 0; grupoIndex < gruposDatas.length; grupoIndex += 1) {
    const grupo = gruposDatas[grupoIndex];
    for (let i = 0; i < d.linhas.length || i === 0; i += linhasPorPagina) {
      const trecho =
        d.linhas.length === 0 ? [] : d.linhas.slice(i, i + linhasPorPagina);
      desenharPagina(grupo, trecho, grupoIndex);
      if (d.linhas.length === 0) break;
    }
  }

  return doc.save();
}

/** Dispara o download do PDF no navegador. */
export function baixarPdf(bytes: Uint8Array, nomeArquivo: string): void {
  const blob = new Blob([bytes as BlobPart], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
