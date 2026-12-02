import { useFiltros } from "@/hooks/useFiltros";
import { formatCurrency } from "@/utils/formatCurrency";

export interface ValoresFiltro {
  busca: string;
  regiao: string;
  categoria: string;
  precoMax: number;
  somenteEstoque: boolean;
}

interface ProductFiltersProps {
  valores: ValoresFiltro;
  onAlterar: (valores: ValoresFiltro) => void;
}

const TODAS = "Todas";
export const PRECO_MAXIMO = 1000;

export default function ProductFilters({ valores, onAlterar }: ProductFiltersProps) {
  const { regioes, categorias } = useFiltros();
  return (
    <aside className="space-y-6">
      <label className="block text-xs font-bold uppercase tracking-[.12em] text-[#888]">
        Buscar
        <input
          value={valores.busca}
          onChange={(evento) => onAlterar({ ...valores, busca: evento.target.value })}
          placeholder="Nome, técnica ou artesão"
          className="mt-3 w-full border border-beige-dark bg-white px-3 py-2 text-sm"
        />
      </label>
      <label className="block text-xs font-bold uppercase tracking-[.12em] text-[#888]">
        Região de Pernambuco
        <select
          value={valores.regiao}
          onChange={(evento) => onAlterar({ ...valores, regiao: evento.target.value })}
          className="mt-3 w-full border border-beige-dark bg-white px-3 py-2 text-sm"
        >
          <option>{TODAS}</option>
          {regioes.map((regiao) => (
            <option key={regiao}>{regiao}</option>
          ))}
        </select>
      </label>
      <label className="block text-xs font-bold uppercase tracking-[.12em] text-[#888]">
        Categoria
        <select
          value={valores.categoria}
          onChange={(evento) => onAlterar({ ...valores, categoria: evento.target.value })}
          className="mt-3 w-full border border-beige-dark bg-white px-3 py-2 text-sm"
        >
          <option>{TODAS}</option>
          {categorias.map((categoria) => (
            <option key={categoria}>{categoria}</option>
          ))}
        </select>
      </label>
      <label className="block text-xs font-bold uppercase tracking-[.12em] text-[#888]">
        Preço máximo — {formatCurrency(valores.precoMax)}
        <input
          type="range"
          min={50}
          max={PRECO_MAXIMO}
          step={50}
          value={valores.precoMax}
          onChange={(evento) => onAlterar({ ...valores, precoMax: Number(evento.target.value) })}
          className="mt-3 w-full accent-terracotta"
        />
      </label>
      <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.12em] text-[#888]">
        <input type="checkbox" checked={valores.somenteEstoque} onChange={(evento) => onAlterar({ ...valores, somenteEstoque: evento.target.checked })} className="accent-terracotta" />
        Somente em estoque
      </label>
      <button type="button" onClick={() => onAlterar(FILTRO_PADRAO)} className="text-xs font-semibold uppercase tracking-[.08em] text-terracotta hover:underline">
        Limpar filtros
      </button>
    </aside>
  );
}

export const FILTRO_PADRAO: ValoresFiltro = { busca: "", regiao: TODAS, categoria: TODAS, precoMax: PRECO_MAXIMO, somenteEstoque: false };
