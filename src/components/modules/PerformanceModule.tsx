import React, { useCallback, useEffect, useState } from 'react';
import { Plus, TrendingUp } from 'lucide-react';
import { Button, Card, EmptyState, Field, Modal, PageHeader, StatusText, inputClass } from '../ui/Primitives.tsx';
import { authFetch } from '../../lib/firebase.ts';
import type { EmployeeRow, OrgMembership } from '../../types.ts';

interface GoalRow {
  id: string;
  employeeName: string;
  title: string;
  description: string;
  cycle: string;
  targetDate: string;
  progress: number;
  status: string;
}

interface ReviewRow {
  id: string;
  employeeName: string;
  cycle: string;
  selfAssessment: string;
  managerFeedback: string;
  trainingRecommendation: string;
  overallRating: number;
  status: string;
}

export function PerformanceModule({
  activeOrg,
  onToast,
}: {
  activeOrg: OrgMembership;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const canManage =
    ['owner', 'admin', 'hr_admin', 'manager'].includes(activeOrg.roleKey) ||
    activeOrg.permissionKeys.includes('performance.manage');

  const [tab, setTab] = useState<'goals' | 'reviews'>('goals');
  const [goals, setGoals] = useState<GoalRow[]>([]);
  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [goalOpen, setGoalOpen] = useState(false);
  const [goalForm, setGoalForm] = useState({ employeeId: '', title: '', description: '', cycle: '2026 H2', targetDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) });
  const [revOpen, setRevOpen] = useState(false);
  const [revForm, setRevForm] = useState({ cycle: '2026 H2', selfAssessment: '' });
  const [evalTarget, setEvalTarget] = useState<ReviewRow | null>(null);
  const [evalForm, setEvalForm] = useState({ managerFeedback: '', trainingRecommendation: '', overallRating: '4' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, eRes] = await Promise.all([authFetch('/api/performance'), authFetch('/api/employees?pageSize=100')]);
      if (pRes.ok) {
        const d = await pRes.json();
        setGoals(d.goals || []);
        setReviews(d.reviews || []);
      }
      if (eRes.ok) setEmployees((await eRes.json()).employees || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const createGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/performance/goals', {
      method: 'POST',
      body: JSON.stringify({ ...goalForm, employeeId: goalForm.employeeId || undefined }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast('error', data.error || 'Could not create goal.');
      return;
    }
    onToast('success', 'Goal created.');
    setGoalOpen(false);
    setGoalForm({ ...goalForm, title: '', description: '' });
    load();
  };

  const updateProgress = async (id: string, progress: number) => {
    const res = await authFetch(`/api/performance/goals/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ progress }),
    });
    if (res.ok) {
      setGoals((prev) => prev.map((g) => (g.id === id ? { ...g, progress, status: progress >= 100 ? 'completed' : g.status } : g)));
    }
  };

  const submitSelfReview = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/performance/reviews', { method: 'POST', body: JSON.stringify(revForm) });
    const data = await res.json();
    if (!res.ok) {
      onToast('error', data.error || 'Failed to submit self-assessment.');
      return;
    }
    onToast('success', 'Self-assessment submitted.');
    setRevOpen(false);
    setRevForm({ ...revForm, selfAssessment: '' });
    load();
  };

  const submitEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evalTarget) return;
    const res = await authFetch(`/api/performance/reviews/${evalTarget.id}/evaluate`, {
      method: 'PATCH',
      body: JSON.stringify({ ...evalForm, overallRating: Number(evalForm.overallRating) }),
    });
    if (!res.ok) {
      onToast('error', 'Failed to complete review.');
      return;
    }
    onToast('success', 'Performance evaluation saved.');
    setEvalTarget(null);
    load();
  };

  return (
    <div>
      <PageHeader
        title="Performance"
        subtitle="Track employee goals, self-assessments, and confidential review feedback"
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setRevOpen(true)}>
              Submit self-assessment
            </Button>
            <Button size="sm" onClick={() => setGoalOpen(true)}>
              <Plus className="w-3.5 h-3.5" />
              New goal
            </Button>
          </>
        }
      />

      <div className="flex items-center gap-1 p-1 bg-white border border-[#E1E7E3] rounded-lg w-fit mb-5">
        <button onClick={() => setTab('goals')} className={`px-3 py-1.5 text-[12.5px] font-medium rounded-md cursor-pointer ${tab === 'goals' ? 'bg-[#DCE8DE] text-[#263C33]' : 'text-[#6B7971]'}`}>
          Goals ({goals.length})
        </button>
        <button onClick={() => setTab('reviews')} className={`px-3 py-1.5 text-[12.5px] font-medium rounded-md cursor-pointer ${tab === 'reviews' ? 'bg-[#DCE8DE] text-[#263C33]' : 'text-[#6B7971]'}`}>
          Reviews ({reviews.length})
        </button>
      </div>

      {loading ? (
        <div className="text-[13px] text-[#6B7971]">Loading performance records...</div>
      ) : tab === 'goals' ? (
        goals.length === 0 ? (
          <Card>
            <EmptyState icon={<TrendingUp className="w-5 h-5" />} title="No goals tracked" description="Create goals to measure progress across performance cycles." />
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {goals.map((g) => (
              <Card key={g.id} className="p-5 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[14.5px] font-semibold text-[#263C33]">{g.title}</div>
                    <div className="text-[12px] text-[#6B7971] mt-0.5">
                      {g.employeeName} · {g.cycle} · Due {g.targetDate}
                    </div>
                  </div>
                  <StatusText status={g.status} />
                </div>
                {g.description && <p className="text-[13px] text-[#6B7971]">{g.description}</p>}
                <div className="pt-2">
                  <div className="flex items-center justify-between text-[12px] mb-1.5">
                    <span className="text-[#6B7971]">Progress</span>
                    <span className="font-mono font-semibold text-[#263C33] tabular-nums">{g.progress}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={g.progress}
                    onChange={(e) => updateProgress(g.id, Number(e.target.value))}
                    className="w-full accent-[#385E4D] cursor-pointer"
                    aria-label={`Progress for ${g.title}`}
                  />
                </div>
              </Card>
            ))}
          </div>
        )
      ) : reviews.length === 0 ? (
        <Card>
          <EmptyState icon={<TrendingUp className="w-5 h-5" />} title="No performance reviews" description="Submit a self-assessment to begin the review cycle." />
        </Card>
      ) : (
        <div className="space-y-4">
          {reviews.map((r) => (
            <Card key={r.id} className="p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E1E7E3]">
                <div>
                  <div className="text-[15px] font-semibold text-[#263C33]">{r.employeeName} · {r.cycle}</div>
                  <div className="text-[12px] text-[#6B7971]">
                    Confidential review · {r.overallRating > 0 ? `Rating ${r.overallRating}/5` : 'Pending evaluation'}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <StatusText status={r.status} />
                  {canManage && r.status !== 'completed' && (
                    <Button size="sm" variant="secondary" onClick={() => setEvalTarget(r)}>
                      Evaluate
                    </Button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 text-[13px]">
                <div>
                  <div className="text-[11.5px] font-medium text-[#6B7971] mb-1">Self-assessment</div>
                  <p className="text-[#263C33] leading-[1.6]">{r.selfAssessment || '—'}</p>
                </div>
                <div>
                  <div className="text-[11.5px] font-medium text-[#6B7971] mb-1">Manager feedback</div>
                  <p className="text-[#263C33] leading-[1.6]">{r.managerFeedback || 'Awaiting manager feedback.'}</p>
                  {r.trainingRecommendation && (
                    <p className="text-[12px] text-[#6B7971] mt-2">Recommended training: {r.trainingRecommendation}</p>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={goalOpen} onClose={() => setGoalOpen(false)} title="Create performance goal">
        <form onSubmit={createGoal} className="space-y-4">
          {canManage && (
            <Field label="Employee">
              <select className={inputClass} value={goalForm.employeeId} onChange={(e) => setGoalForm({ ...goalForm, employeeId: e.target.value })}>
                <option value="">Assign to myself</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
              </select>
            </Field>
          )}
          <Field label="Goal title">
            <input required className={inputClass} value={goalForm.title} onChange={(e) => setGoalForm({ ...goalForm, title: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Cycle">
              <input className={inputClass} value={goalForm.cycle} onChange={(e) => setGoalForm({ ...goalForm, cycle: e.target.value })} />
            </Field>
            <Field label="Target date">
              <input required type="date" className={inputClass} value={goalForm.targetDate} onChange={(e) => setGoalForm({ ...goalForm, targetDate: e.target.value })} />
            </Field>
          </div>
          <Field label="Description">
            <textarea rows={2} className={inputClass} value={goalForm.description} onChange={(e) => setGoalForm({ ...goalForm, description: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setGoalOpen(false)}>Cancel</Button>
            <Button type="submit">Create goal</Button>
          </div>
        </form>
      </Modal>

      <Modal open={revOpen} onClose={() => setRevOpen(false)} title="Submit self-assessment">
        <form onSubmit={submitSelfReview} className="space-y-4">
          <Field label="Review cycle">
            <input required className={inputClass} value={revForm.cycle} onChange={(e) => setRevForm({ ...revForm, cycle: e.target.value })} />
          </Field>
          <Field label="Your key outcomes and reflections">
            <textarea required rows={4} className={inputClass} value={revForm.selfAssessment} onChange={(e) => setRevForm({ ...revForm, selfAssessment: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRevOpen(false)}>Cancel</Button>
            <Button type="submit">Submit assessment</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(evalTarget)} onClose={() => setEvalTarget(null)} title={`Evaluate ${evalTarget?.employeeName ?? ''}`}>
        <form onSubmit={submitEvaluation} className="space-y-4">
          <Field label="Overall rating (1–5)">
            <select className={inputClass} value={evalForm.overallRating} onChange={(e) => setEvalForm({ ...evalForm, overallRating: e.target.value })}>
              <option value="5">5 — Exceptional</option>
              <option value="4">4 — Exceeds expectations</option>
              <option value="3">3 — Meets expectations</option>
              <option value="2">2 — Needs development</option>
              <option value="1">1 — Below expectations</option>
            </select>
          </Field>
          <Field label="Confidential manager feedback">
            <textarea required rows={4} className={inputClass} value={evalForm.managerFeedback} onChange={(e) => setEvalForm({ ...evalForm, managerFeedback: e.target.value })} />
          </Field>
          <Field label="Training recommendation (optional)">
            <input className={inputClass} value={evalForm.trainingRecommendation} onChange={(e) => setEvalForm({ ...evalForm, trainingRecommendation: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEvalTarget(null)}>Cancel</Button>
            <Button type="submit">Save evaluation</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
