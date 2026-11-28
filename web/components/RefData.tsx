'use client';
import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '@/lib/api';

export type Stream = { id: string; name: string; classId: string; classTeacherId: string | null; classTeacher?: { id: string; name: string } | null };
export type Klass = { id: string; name: string; level: number; curriculum: 'CBC' | 'EIGHT_FOUR_FOUR'; streams: Stream[] };
export type Subject = { id: string; name: string; code: string; curriculum: 'CBC' | 'EIGHT_FOUR_FOUR'; compulsory: boolean; topics: { id: string; name: string; classLevel: number | null }[] };
export type Term = { id: string; year: number; number: number; startDate: string; endDate: string; nextTermOpens: string | null; current: boolean };

type Refs = { classes: Klass[]; subjects: Subject[]; terms: Term[]; reload: () => void; streamLabel: (id?: string | null) => string };
const Ctx = createContext<Refs>({ classes: [], subjects: [], terms: [], reload: () => {}, streamLabel: () => '' });
export const useRefs = () => useContext(Ctx);

export function RefDataProvider({ children }: { children: ReactNode }) {
  const [classes, setClasses] = useState<Klass[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [terms, setTerms] = useState<Term[]>([]);
  const reload = useCallback(() => {
    api.get<Klass[]>('/academics/classes').then(setClasses).catch(() => {});
    api.get<Subject[]>('/academics/subjects').then(setSubjects).catch(() => {});
    api.get<Term[]>('/academics/terms').then(setTerms).catch(() => {});
  }, []);
  useEffect(() => { reload(); }, [reload]);
  const streamLabel = (id?: string | null) => {
    for (const c of classes) { const s = c.streams.find((x) => x.id === id); if (s) return `${c.name} ${s.name}`; }
    return '—';
  };
  return <Ctx.Provider value={{ classes, subjects, terms, reload, streamLabel }}>{children}</Ctx.Provider>;
}

export const streamOptions = (classes: Klass[]) => classes.flatMap((c) => c.streams.map((s) => ({ value: s.id, label: `${c.name} ${s.name}` })));
export const classOptions = (classes: Klass[]) => classes.map((c) => ({ value: c.id, label: c.name }));
