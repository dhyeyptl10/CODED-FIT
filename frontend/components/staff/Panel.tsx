import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { errorMessage } from '@/services/api';

export function usePanel<T>(fetcher: (q: string) => Promise<T>, query = '') {
  const [version, setVersion] = useState(0);
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setData(null);
    setError('');
    fetcher(query).then(r => { if (active) setData(r); })
      .catch(e => { if (active) setError(errorMessage(e)); });
    return () => { active = false; };
  }, [fetcher, query, version]);
  return { data, error, reload: () => setVersion(n => n + 1) };
}

export function PanelState({ error, data, empty }: { error: string; data: unknown; empty?: string }) {
  if (error) return <p className="cf-error" role="alert">{error}</p>;
  if (!data || empty) return <div className="ops-empty" role="status">{empty || 'Loading…'}</div>;
  return null;
}

export function Pager({ page, pages, setPage }: { page: number; pages?: number; setPage: (n: number) => void }) {
  if (!pages || (pages <= 1 && page === 1)) return null;
  return <div className="ops-actions justify-end">
    <button className="ops-button" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft size={15}/> Previous</button>
    <span>Page {page} of {pages}</span>
    <button className="ops-button" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next <ChevronRight size={15}/></button>
  </div>;
}

export function SearchBox({ value, onSearch, label }: { value: string; onSearch: (q: string) => void; label: string }) {
  const [text, setText] = useState(value);
  useEffect(() => { setText(value); }, [value]);
  return <form className="ops-search" role="search" onSubmit={e => { e.preventDefault(); onSearch(text.trim()); }}>
    <input value={text} onChange={e => setText(e.target.value)} aria-label={label} maxLength={60} placeholder={label}/>
    {(value || text) && <button type="button" aria-label="Clear search" onClick={() => { setText(''); onSearch(''); }}><X size={15}/></button>}
    <button aria-label="Search"><Search size={17}/></button>
  </form>;
}
