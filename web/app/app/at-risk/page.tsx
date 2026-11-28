'use client';
import Link from 'next/link';
import { useApi } from '@/lib/hooks';
import { Badge, Card, ErrorBox, PageHeader, Spinner, Table, Td } from '@/components/ui';

export default function AtRisk() {
  const { data, loading, error } = useApi<any[]>('/analytics/at-risk');
  return (
    <>
      <PageHeader title="At-Risk Learners" subtitle="Early warning from falling grades, poor attendance this term and large fee balances." />
      {loading ? <Spinner /> : error ? <ErrorBox>{error}</ErrorBox> : (
        <Card pad={false}>
          <Table head={['Learner', 'Class', 'Risk', 'Why']} empty={!data?.length}>
            {data?.map((r) => (
              <tr key={r.studentId}>
                <Td><Link href={`/app/students/${r.studentId}`} className="font-medium text-navy-900 hover:underline">{r.name}</Link><div className="text-xs text-slate-500">{r.admNo}</div></Td>
                <Td>{r.className} {r.stream}</Td>
                <Td><Badge tone={r.level === 'HIGH' ? 'red' : r.level === 'MEDIUM' ? 'amber' : 'slate'}>{r.level} • {r.riskScore}</Badge></Td>
                <Td className="text-sm">{r.reasons.join(' • ')}</Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
    </>
  );
}
