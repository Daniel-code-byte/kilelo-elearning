'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { ChevronRight } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { kes } from '@/lib/api';
import { Card, Empty, ErrorBox, Spinner } from '@/components/ui';

export default function PortalHome() {
  const router = useRouter();
  const { data, loading, error } = useApi<any[]>('/portal/children');
  useEffect(() => { if (data?.length === 1) router.replace(`/portal/student/${data[0].id}`); }, [data, router]);
  if (loading) return <Spinner />;
  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (!data?.length) return <Empty>No learners are linked to this account. Please contact the school.</Empty>;
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-bold text-navy-900">My children</h1>
      {data.map((c) => (
        <Link key={c.id} href={`/portal/student/${c.id}`}>
          <Card className="hover:border-gold-400">
            <div className="flex items-center justify-between">
              <div><div className="font-semibold text-navy-900">{c.name}</div><div className="text-sm text-slate-500">{c.admNo} • {c.className} {c.stream}</div></div>
              <div className="flex items-center gap-3"><div className="text-right text-sm"><div className="text-xs text-slate-500">Fee balance</div><div className={c.feeBalance > 0 ? 'font-semibold text-red-600' : 'font-semibold text-emerald-600'}>{kes(c.feeBalance)}</div></div><ChevronRight className="h-5 w-5 text-slate-400" /></div>
            </div>
          </Card>
        </Link>
      ))}
    </div>
  );
}
