'use client';
import { useState } from 'react';
import { useApi } from '@/lib/hooks';
import { api, fmtDate, kes } from '@/lib/api';
import { Badge, Button, Card, PageHeader, Select, Spinner, Stat, Table, Td, useToast } from '@/components/ui';

export default function Platform() {
  const schools = useApi<any[]>('/platform/schools');
  const stats = useApi<any>('/platform/stats');
  const toast = useToast();
  const [actAs] = useState(() => (typeof window !== 'undefined' ? sessionStorage.getItem('kilelo.actAs') : null));
  return (
    <>
      <PageHeader title="Kilelo Platform" subtitle="All subscribing schools." actions={actAs && <Button variant="outline" onClick={() => { sessionStorage.removeItem('kilelo.actAs'); location.reload(); }}>Stop acting as school</Button>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Schools" value={stats.data?.schools ?? '…'} accent />
        <Stat label="Active learners" value={stats.data?.students?.toLocaleString() ?? '…'} />
        <Stat label="Fees processed" value={kes(stats.data?.payments)} />
        <Stat label="Messages sent" value={stats.data?.messages?.toLocaleString() ?? '…'} />
      </div>
      <Card pad={false}>
        {schools.loading ? <Spinner /> : (
          <Table head={['School', 'Code', 'County', 'Learners', 'Staff', 'Plan', 'Expires', '']}>
            {schools.data?.map((s) => (
              <tr key={s.id}>
                <Td className="font-medium">{s.name}</Td><Td className="font-mono text-xs">{s.code}</Td><Td>{s.county ?? '—'}</Td><Td>{s.students}</Td><Td>{s.staff}</Td>
                <Td><Select className="w-32" value={s.plan} onChange={async (e) => { await api.patch(`/platform/schools/${s.id}`, { plan: e.target.value }); toast('Plan updated'); schools.reload(); }}
                  options={['TRIAL', 'BASIC', 'PRO', 'SUSPENDED'].map((p) => ({ value: p, label: p }))} /></Td>
                <Td>{s.planExpiresAt ? fmtDate(s.planExpiresAt) : <Badge>none</Badge>}</Td>
                <Td><Button size="sm" variant="outline" onClick={() => { sessionStorage.setItem('kilelo.actAs', s.id); location.href = '/app'; }}>Open</Button></Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
