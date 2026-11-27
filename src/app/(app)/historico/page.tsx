"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/lib/auth";
import { dataYMD, formatarData, formatarHora } from "@/lib/format";
import {
  baixarRelatorio,
  baixarRelatorioConsolidado,
  carregarPresencas,
  montarRelatorioConsolidado,
  type RelatorioConsolidado,
} from "@/lib/relatorio";
import type { Aluno, Chamada, Turma } from "@/lib/tipos";

export default function HistoricoPage() {
  const { perfil } = useAuth();
  const [chamadas, setChamadas] = useState<Chamada[]>([]);
  const [turmas, setTurmas] = useState<Turma[]>([]);
  const [alunos, setAlunos] = useState<Aluno[]>([]);
  const [filtroTurma, setFiltroTurma] = useState("");
  const [filtroData, setFiltroData] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [baixando, setBaixando] = useState("");
  const [gerandoConsolidado, setGerandoConsolidado] = useState(false);
  const [carregandoConsolidado, setCarregandoConsolidado] = useState(false);
  const [consolidado, setConsolidado] = useState<RelatorioConsolidado | null>(null);

  const carregar = useCallback(async () => {
    if (!perfil) return;
    setCarregando(true);
    const [c, t, a] = await Promise.all([
      getDocs(query(collection(db, "chamadas"), where("mediadorId", "==", perfil.uid))),
      getDocs(query(collection(db, "turmas"), where("mediadorId", "==", perfil.uid))),
      getDocs(query(collection(db, "alunos"), where("mediadorId", "==", perfil.uid))),
    ]);
    const lista = c.docs
      .map((d) => ({ id: d.id, ...d.data() }) as Chamada)
      .filter((x) => x.status === "encerrada" || x.status === "cancelada")
      .sort(
        (a, b) =>
          (b.abertaEm?.toMillis?.() ?? 0) - (a.abertaEm?.toMillis?.() ?? 0),
      );
    setChamadas(lista);
    setTurmas(t.docs.map((d) => ({ id: d.id, ...d.data() }) as Turma));
    setAlunos(a.docs.map((d) => ({ id: d.id, ...d.data() }) as Aluno));
    setCarregando(false);
  }, [perfil]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const visiveis = useMemo(
    () =>
      chamadas.filter(
        (c) =>
          (!filtroTurma || c.turmaId === filtroTurma) &&
          (!filtroData || dataYMD(c.abertaEm) === filtroData),
      ),
    [chamadas, filtroTurma, filtroData],
  );

  const turmaSelecionada = useMemo(
    () => turmas.find((t) => t.id === filtroTurma) ?? null,
    [turmas, filtroTurma],
  );

  const chamadasConsolidadas = useMemo(
    () =>
      chamadas.filter((c) => c.turmaId === filtroTurma && c.status === "encerrada"),
    [chamadas, filtroTurma],
  );

  useEffect(() => {
    let cancelado = false;

    async function carregarConsolidado() {
      if (!filtroTurma) {
        setConsolidado(null);
        return;
      }

      if (chamadasConsolidadas.length === 0) {
        setConsolidado({ datas: [], linhas: [], periodo: "-" });
        return;
      }

      setCarregandoConsolidado(true);
      try {
        const presencasLista = await Promise.all(
          chamadasConsolidadas.map(async (c) => [c.id, await carregarPresencas(c.id)] as const),
        );
        if (cancelado) return;
        const presencasPorChamada = new Map(presencasLista);
        const alunosTurma = alunos.filter((a) => a.turmaId === filtroTurma);
        setConsolidado(
          montarRelatorioConsolidado(
            chamadasConsolidadas,
            presencasPorChamada,
            alunosTurma,
          ),
        );
      } catch {
        if (!cancelado) {
          setConsolidado(null);
          setErro("Não foi possível montar o relatório consolidado da turma.");
        }
      } finally {
        if (!cancelado) setCarregandoConsolidado(false);
      }
    }

    carregarConsolidado();
    return () => {
      cancelado = true;
    };
  }, [alunos, chamadasConsolidadas, filtroTurma]);

  async function baixar(c: Chamada) {
    setErro("");
    setBaixando(c.id);
    try {
      const presencas = await carregarPresencas(c.id);
      await baixarRelatorio(c, presencas);
    } catch {
      setErro("Não foi possível gerar o PDF desta chamada.");
    } finally {
      setBaixando("");
    }
  }

  async function baixarConsolidado() {
    if (!turmaSelecionada || chamadasConsolidadas.length === 0) return;
    setErro("");
    setGerandoConsolidado(true);
    try {
      await baixarRelatorioConsolidado(
        {
          turmaNome: turmaSelecionada.nome,
          cursoNome: chamadasConsolidadas[0]?.cursoNome || turmaSelecionada.curso,
        },
        chamadasConsolidadas,
        alunos.filter((a) => a.turmaId === turmaSelecionada.id),
      );
    } catch {
      setErro("Não foi possível gerar o PDF consolidado desta turma.");
    } finally {
      setGerandoConsolidado(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800">Histórico de chamadas</h1>
        <p className="text-sm text-slate-500">
          Da mais recente para a mais antiga. Os registros anteriores são mantidos.
        </p>
      </div>

      <div className="card">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Turma</label>
            <select
              className="input"
              value={filtroTurma}
              onChange={(e) => setFiltroTurma(e.target.value)}
            >
              <option value="">Todas as turmas</option>
              {turmas.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nome}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Data da chamada</label>
            <input
              type="date"
              className="input"
              value={filtroData}
              onChange={(e) => setFiltroData(e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="card">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-semibold text-slate-800">Relatório consolidado por turma</h2>
            <p className="text-sm text-slate-500">
              Ordena os alunos alfabeticamente e usa apenas as chamadas encerradas,
              com as datas como colunas.
            </p>
          </div>
          <button
            className="btn-primario w-full sm:w-auto"
            onClick={baixarConsolidado}
            disabled={!turmaSelecionada || chamadasConsolidadas.length === 0 || gerandoConsolidado}
          >
            {gerandoConsolidado ? "Gerando PDF..." : "Baixar PDF consolidado"}
          </button>
        </div>

        {!turmaSelecionada && (
          <p className="mt-4 text-sm text-slate-500">
            Selecione uma turma para montar o consolidado.
          </p>
        )}

        {turmaSelecionada && chamadasConsolidadas.length === 0 && (
          <p className="mt-4 text-sm text-slate-500">
            Esta turma ainda não possui chamadas encerradas para consolidar.
          </p>
        )}

        {turmaSelecionada && chamadasConsolidadas.length > 0 && (
          <>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950">
                <p className="text-sm text-slate-500">Turma</p>
                <p className="font-semibold text-slate-800">{turmaSelecionada.nome}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950">
                <p className="text-sm text-slate-500">Chamadas encerradas</p>
                <p className="font-semibold text-slate-800">{chamadasConsolidadas.length}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-950">
                <p className="text-sm text-slate-500">Período</p>
                <p className="font-semibold text-slate-800">
                  {carregandoConsolidado ? "Carregando..." : consolidado?.periodo || "-"}
                </p>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="tabela min-w-max">
                <thead>
                  <tr>
                    <th>Aluno</th>
                    {(consolidado?.datas || []).map((data) => (
                      <th key={data}>{data}</th>
                    ))}
                    <th>FJ</th>
                    <th>F</th>
                  </tr>
                </thead>
                <tbody>
                  {carregandoConsolidado && (
                    <tr>
                      <td
                        colSpan={Math.max(3, (consolidado?.datas.length || 0) + 3)}
                        className="text-center text-slate-400"
                      >
                        Montando prévia do consolidado...
                      </td>
                    </tr>
                  )}
                  {!carregandoConsolidado &&
                    (consolidado?.linhas || []).map((linha) => (
                      <tr key={linha.nome}>
                        <td className="font-medium">{linha.nome}</td>
                        {linha.frequencias.map((valor, index) => (
                          <td key={`${linha.nome}-${index}`}>{valor}</td>
                        ))}
                        <td>{linha.faltasJustificadas}</td>
                        <td>{linha.faltas}</td>
                      </tr>
                    ))}
                  {!carregandoConsolidado && (consolidado?.linhas.length || 0) === 0 && (
                    <tr>
                      <td
                        colSpan={Math.max(3, (consolidado?.datas.length || 0) + 3)}
                        className="text-center text-slate-400"
                      >
                        Nenhum dado consolidado encontrado para esta turma.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {erro && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erro}</p>
      )}

      <div className="card">
        <h2 className="mb-3 font-semibold text-slate-800">
          Chamadas ({visiveis.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="tabela">
            <thead>
              <tr>
                <th>Turma</th>
                <th>Data</th>
                <th>Abertura / Encerramento</th>
                <th>Presenças</th>
                <th>Situação</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((c) => (
                <tr key={c.id}>
                  <td className="font-medium">
                    {c.turmaNome}
                    {c.cursoNome ? (
                      <span className="block text-xs text-slate-400">
                        {c.cursoNome}
                      </span>
                    ) : null}
                  </td>
                  <td>{formatarData(c.abertaEm)}</td>
                  <td>
                    {formatarHora(c.abertaEm)} / {formatarHora(c.encerradaEm)}
                  </td>
                  <td>
                    {c.totalPresentes ?? 0} / {c.totalAlunos}
                  </td>
                  <td>
                    <span
                      className={
                        "badge " +
                        (c.status === "encerrada"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-amber-50 text-amber-700")
                      }
                    >
                      {c.status === "encerrada" ? "Encerrada" : "Cancelada"}
                    </span>
                  </td>
                  <td className="text-right whitespace-nowrap">
                    <Link
                      href={`/chamadas/${c.id}`}
                      className="text-sm font-semibold text-marca-600"
                    >
                      Resumo
                    </Link>
                    <button
                      className="ml-3 text-sm font-semibold text-slate-600"
                      onClick={() => baixar(c)}
                      disabled={baixando === c.id}
                    >
                      {baixando === c.id ? "Gerando..." : "Baixar PDF"}
                    </button>
                  </td>
                </tr>
              ))}
              {!carregando && visiveis.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center text-slate-400">
                    Nenhuma chamada encontrada.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
