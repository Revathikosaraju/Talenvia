import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download, Printer } from 'lucide-react';
import { Button, Card, EmptyState, PageHeader } from '../ui/Primitives.tsx';
import { authFetch } from '../../lib/firebase.ts';

const REPORT_TYPES = [
  { id: 'headcount', label: 'Headcount' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'leave', label: 'Leave utilization' },
  { id: 'recruitment', label: 'Recruitment funnel' },
  { id: 'onboarding', label: 'Onboarding' },
  { id: 'performance', label: 'Performance' },
] as const;

export function ReportsModule({
  onToast,
}: {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [active, setActive] = useState<string>('headcount');
  const [report, setReport] = useState<{ title: string; columns: string[]; rows: string[][] } | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch(`/api/reports/${active}`);
      if (!res.ok) throw new Error('Could not generate report.');
      setReport(await res.json());
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Report generation failed.');
    } finally {
      setLoading(false);
    }
  }, [active, onToast]);

  useEffect(() => {
    load();
  }, [load]);

  const exportCsv = () => {
    if (!report) return;
    const esc = (v: string) => (v.includes(',') || v.includes('"') || v.includes('\n') ? `"${v.replace(/"/g, '""')}"` : v);
    const csv = [report.columns.map(esc).join(','), ...report.rows.map((r) => r.map(esc).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `talenvia-${active}-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('success', `${report.title} exported as CSV.`);
  };

  return (
    <div>
      <PageHeader
        title="Reports"
        subtitle="Real-time workforce reports generated directly from PostgreSQL records"
        actions={
          <div className="flex items-center gap-2 no-print">
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer className="w-3.5 h-3.5" />
              Print view
            </Button>
            <Button size="sm" onClick={exportCsv} disabled={!report || report.rows.length === 0}>
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E1E7E3] rounded-lg w-fit mb-5 no-print">
        {REPORT_TYPES.map((r) => (
          <button
            key={r.id}
            onClick={() => setActive(r.id)}
            className={`px-3 py-1.5 text-[12.5px] font-medium rounded-md whitespace-nowrap cursor-pointer ${
              active === r.id ? 'bg-[#DCE8DE] text-[#263C33]' : 'text-[#6B7971] hover:text-[#263C33]'
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E1E7E3] flex items-center justify-between">
          <h2 className="text-[15.5px] font-semibold text-[#263C33]">{report?.title ?? 'Report'}</h2>
          <span className="font-mono text-[12px] text-[#6B7971] tabular-nums">{report?.rows.length ?? 0} rows</span>
        </div>
        {loading ? (
          <div className="p-8 text-[13px] text-[#6B7971]">Generating report...</div>
        ) : !report || report.rows.length === 0 ? (
          <EmptyState icon={<BarChart3 className="w-5 h-5" />} title="No rows in this report" description="Add records in the corresponding module to populate this report." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F6F8F7] border-b border-[#E1E7E3] text-[12px] font-medium text-[#6B7971]">
                  {report.columns.map((c) => (
                    <th key={c} className="py-2.5 px-5 whitespace-nowrap">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E1E7E3] text-[13px]">
                {report.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-[#F9FBFA]">
                    {row.map((cell, ci) => (
                      <td key={ci} className="py-2.5 px-5 whitespace-nowrap tabular-nums text-[#263C33]">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
