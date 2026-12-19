import React, { useCallback, useEffect, useState } from 'react';
import { Briefcase, ExternalLink, Plus, UserCheck } from 'lucide-react';
import { Button, Card, EmptyState, Field, Modal, PageHeader, StatusText, inputClass } from '../ui/Primitives.tsx';
import { authFetch } from '../../lib/firebase.ts';
import type { Department, OrgMembership } from '../../types.ts';

interface JobRow {
  id: string;
  title: string;
  departmentName: string | null;
  location: string;
  employmentType: string;
  openingsCount: number;
  salaryRange: string;
  status: string;
  description: string;
}

interface AppRow {
  id: string;
  jobTitle: string;
  candidateName: string;
  candidateEmail: string;
  source: string;
  stage: string;
  rating: number;
  coverNote: string;
  convertedEmployeeId: string | null;
  stageHistory: Array<{ stage: string; changedBy: string; at: string }>;
}

interface InterviewRow {
  id: string;
  applicationId: string;
  candidateName: string;
  jobTitle: string;
  interviewerName: string | null;
  scheduledAt: string;
  durationMinutes: number;
  mode: string;
  status: string;
  feedback: string;
  recommendation: string;
}

const STAGES = ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected'] as const;

export function RecruitmentModule({
  activeOrg,
  onToast,
  onOpenCareers,
}: {
  activeOrg: OrgMembership;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
  onOpenCareers: (slug: string) => void;
}) {
  const [tab, setTab] = useState<'pipeline' | 'jobs' | 'interviews'>('pipeline');
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [applications, setApplications] = useState<AppRow[]>([]);
  const [interviews, setInterviews] = useState<InterviewRow[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [careersSlug, setCareersSlug] = useState(activeOrg.slug);
  const [loading, setLoading] = useState(true);

  const [jobOpen, setJobOpen] = useState(false);
  const [jobForm, setJobForm] = useState({ title: '', departmentId: '', location: 'Hybrid', employmentType: 'Full-time', openingsCount: '1', salaryRange: '', description: '', requirements: '' });
  const [ivOpen, setIvOpen] = useState<AppRow | null>(null);
  const [ivForm, setIvForm] = useState({ scheduledAt: '', durationMinutes: '45', mode: 'Video', locationOrLink: '' });
  const [fbOpen, setFbOpen] = useState<InterviewRow | null>(null);
  const [fbForm, setFbForm] = useState({ feedback: '', recommendation: 'hire' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [rRes, dRes] = await Promise.all([authFetch('/api/recruitment/overview'), authFetch('/api/departments')]);
      if (rRes.ok) {
        const d = await rRes.json();
        setJobs(d.jobs || []);
        setApplications(d.applications || []);
        setInterviews(d.interviews || []);
        if (d.careersSlug) setCareersSlug(d.careersSlug);
      }
      if (dRes.ok) setDepartments((await dRes.json()).departments || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const createJob = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/recruitment/jobs', {
      method: 'POST',
      body: JSON.stringify({
        ...jobForm,
        departmentId: jobForm.departmentId || null,
        openingsCount: Number(jobForm.openingsCount) || 1,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      onToast('error', data.error || 'Failed to post vacancy.');
      return;
    }
    onToast('success', 'Job opening published.');
    setJobOpen(false);
    setJobForm({ title: '', departmentId: '', location: 'Hybrid', employmentType: 'Full-time', openingsCount: '1', salaryRange: '', description: '', requirements: '' });
    load();
  };

  const moveStage = async (appId: string, stage: string) => {
    const res = await authFetch(`/api/recruitment/applications/${appId}/stage`, {
      method: 'PATCH',
      body: JSON.stringify({ stage }),
    });
    if (!res.ok) {
      onToast('error', 'Failed to update stage.');
      return;
    }
    onToast('success', `Moved candidate to ${stage}.`);
    load();
  };

  const convertToEmployee = async (app: AppRow) => {
    const res = await authFetch(`/api/recruitment/applications/${app.id}/convert`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      onToast('error', data.error || 'Conversion failed.');
      return;
    }
    onToast('success', `${app.candidateName} converted to employee with onboarding checklist.`);
    load();
  };

  const scheduleInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ivOpen) return;
    const res = await authFetch('/api/recruitment/interviews', {
      method: 'POST',
      body: JSON.stringify({
        applicationId: ivOpen.id,
        scheduledAt: ivForm.scheduledAt,
        durationMinutes: Number(ivForm.durationMinutes),
        mode: ivForm.mode,
        locationOrLink: ivForm.locationOrLink,
      }),
    });
    if (!res.ok) {
      onToast('error', 'Failed to schedule interview.');
      return;
    }
    onToast('success', 'Interview scheduled.');
    setIvOpen(null);
    load();
  };

  const submitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbOpen) return;
    const res = await authFetch(`/api/recruitment/interviews/${fbOpen.id}/feedback`, {
      method: 'PATCH',
      body: JSON.stringify(fbForm),
    });
    if (!res.ok) {
      onToast('error', 'Failed to save feedback.');
      return;
    }
    onToast('success', 'Interview feedback recorded.');
    setFbOpen(null);
    load();
  };

  return (
    <div>
      <PageHeader
        title="Recruitment"
        subtitle="Manage vacancies, candidate pipelines, interviews, and employee conversion"
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => onOpenCareers(careersSlug)}>
              <ExternalLink className="w-3.5 h-3.5" />
              Public careers page
            </Button>
            <Button size="sm" onClick={() => setJobOpen(true)}>
              <Plus className="w-3.5 h-3.5" />
              New opening
            </Button>
          </>
        }
      />

      <div className="flex items-center gap-1 p-1 bg-white border border-[#E1E7E3] rounded-lg w-fit mb-5">
        {[
          { id: 'pipeline', label: `Pipeline (${applications.length})` },
          { id: 'jobs', label: `Openings (${jobs.length})` },
          { id: 'interviews', label: `Interviews (${interviews.length})` },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3 py-1.5 text-[12.5px] font-medium rounded-md cursor-pointer ${
              tab === t.id ? 'bg-[#DCE8DE] text-[#263C33]' : 'text-[#6B7971]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-[13px] text-[#6B7971]">Loading recruitment pipeline...</div>
      ) : tab === 'pipeline' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 overflow-x-auto pb-2">
          {STAGES.filter((s) => s !== 'rejected').map((stage) => {
            const items = applications.filter((a) => a.stage === stage);
            return (
              <div key={stage} className="bg-[#EDF2EF]/70 border border-[#E1E7E3] rounded-[10px] p-3 min-w-[230px]">
                <div className="flex items-center justify-between px-1 pb-2.5 mb-2 border-b border-[#E1E7E3]">
                  <span className="text-[12.5px] font-semibold capitalize text-[#263C33]">{stage}</span>
                  <span className="font-mono text-[11.5px] text-[#6B7971] tabular-nums">{items.length}</span>
                </div>
                <div className="space-y-2.5">
                  {items.length === 0 ? (
                    <div className="text-[12px] text-[#6B7971] px-1 py-4 text-center">Empty stage</div>
                  ) : (
                    items.map((a) => (
                      <div key={a.id} className="bg-white border border-[#E1E7E3] rounded-lg p-3 space-y-2">
                        <div>
                          <div className="text-[13px] font-semibold text-[#263C33]">{a.candidateName}</div>
                          <div className="text-[11.5px] text-[#6B7971] truncate">{a.jobTitle}</div>
                        </div>
                        <div className="flex items-center justify-between text-[11.5px] text-[#6B7971]">
                          <span>{a.source}</span>
                          {a.rating > 0 && <span className="font-mono tabular-nums">{a.rating}/5</span>}
                        </div>
                        <div className="pt-2 border-t border-[#E1E7E3] flex flex-wrap gap-1.5">
                          <select
                            value={a.stage}
                            onChange={(e) => moveStage(a.id, e.target.value)}
                            className="text-[11.5px] px-2 py-1 bg-[#F6F8F7] border border-[#E1E7E3] rounded cursor-pointer flex-1"
                            aria-label={`Move ${a.candidateName} stage`}
                          >
                            {STAGES.map((s) => (
                              <option key={s} value={s}>Move: {s}</option>
                            ))}
                          </select>
                          {a.stage === 'interview' && (
                            <button
                              onClick={() => setIvOpen(a)}
                              className="text-[11.5px] font-medium text-[#385E4D] hover:underline px-1 cursor-pointer"
                            >
                              Schedule
                            </button>
                          )}
                          {(a.stage === 'offer' || a.stage === 'hired') && !a.convertedEmployeeId && (
                            <button
                              onClick={() => convertToEmployee(a)}
                              className="w-full mt-1 inline-flex items-center justify-center gap-1 text-[11.5px] font-medium text-white bg-[#385E4D] hover:bg-[#2d4d3f] rounded py-1 cursor-pointer"
                            >
                              <UserCheck className="w-3 h-3" />
                              Convert to employee
                            </button>
                          )}
                          {a.convertedEmployeeId && (
                            <span className="text-[11.5px] text-[#43865F] font-medium">Converted</span>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : tab === 'jobs' ? (
        <Card className="overflow-hidden">
          {jobs.length === 0 ? (
            <EmptyState icon={<Briefcase className="w-5 h-5" />} title="No open positions" description="Create a job vacancy to publish it to your careers board." />
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F6F8F7] border-b border-[#E1E7E3] text-[12px] font-medium text-[#6B7971]">
                  <th className="py-2.5 px-5">Position</th>
                  <th className="py-2.5 px-4">Department</th>
                  <th className="py-2.5 px-4">Location</th>
                  <th className="py-2.5 px-4 text-right">Seats</th>
                  <th className="py-2.5 px-4">Range</th>
                  <th className="py-2.5 px-5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E1E7E3] text-[13px]">
                {jobs.map((j) => (
                  <tr key={j.id}>
                    <td className="py-3 px-5 font-medium text-[#263C33]">{j.title}</td>
                    <td className="py-3 px-4 text-[#6B7971]">{j.departmentName ?? '—'}</td>
                    <td className="py-3 px-4 text-[#6B7971]">{j.location}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">{j.openingsCount}</td>
                    <td className="py-3 px-4 text-[#6B7971]">{j.salaryRange || '—'}</td>
                    <td className="py-3 px-5"><StatusText status={j.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      ) : (
        <Card className="overflow-hidden">
          {interviews.length === 0 ? (
            <EmptyState icon={<Briefcase className="w-5 h-5" />} title="No interviews scheduled" description="Schedule an interview from any candidate card in the pipeline." />
          ) : (
            <div className="divide-y divide-[#E1E7E3]">
              {interviews.map((iv) => (
                <div key={iv.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="text-[14px] font-semibold text-[#263C33]">{iv.candidateName} — {iv.jobTitle}</div>
                    <div className="text-[12.5px] text-[#6B7971] mt-0.5 tabular-nums">
                      {new Date(iv.scheduledAt).toLocaleString()} · {iv.durationMinutes} min · {iv.mode}
                    </div>
                    {iv.feedback && <p className="text-[12.5px] text-[#263C33] mt-1.5">Feedback: {iv.feedback}</p>}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <StatusText status={iv.recommendation || iv.status} />
                    {iv.status === 'scheduled' && (
                      <Button size="sm" variant="secondary" onClick={() => setFbOpen(iv)}>
                        Record feedback
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* New Job Modal */}
      <Modal open={jobOpen} onClose={() => setJobOpen(false)} title="Create job opening" maxWidth="max-w-xl">
        <form onSubmit={createJob} className="space-y-4">
          <Field label="Job title">
            <input required className={inputClass} value={jobForm.title} onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Department">
              <select className={inputClass} value={jobForm.departmentId} onChange={(e) => setJobForm({ ...jobForm, departmentId: e.target.value })}>
                <option value="">Select department</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
            <Field label="Location">
              <input className={inputClass} value={jobForm.location} onChange={(e) => setJobForm({ ...jobForm, location: e.target.value })} />
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <Field label="Type">
              <select className={inputClass} value={jobForm.employmentType} onChange={(e) => setJobForm({ ...jobForm, employmentType: e.target.value })}>
                <option>Full-time</option><option>Part-time</option><option>Contract</option><option>Intern</option>
              </select>
            </Field>
            <Field label="Openings">
              <input type="number" min={1} className={inputClass} value={jobForm.openingsCount} onChange={(e) => setJobForm({ ...jobForm, openingsCount: e.target.value })} />
            </Field>
            <Field label="Salary range">
              <input placeholder="$90k–$115k" className={inputClass} value={jobForm.salaryRange} onChange={(e) => setJobForm({ ...jobForm, salaryRange: e.target.value })} />
            </Field>
          </div>
          <Field label="Description">
            <textarea required rows={3} className={inputClass} value={jobForm.description} onChange={(e) => setJobForm({ ...jobForm, description: e.target.value })} />
          </Field>
          <Field label="Requirements">
            <textarea rows={2} className={inputClass} value={jobForm.requirements} onChange={(e) => setJobForm({ ...jobForm, requirements: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setJobOpen(false)}>Cancel</Button>
            <Button type="submit">Publish vacancy</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(ivOpen)} onClose={() => setIvOpen(null)} title={`Schedule interview — ${ivOpen?.candidateName ?? ''}`}>
        <form onSubmit={scheduleInterview} className="space-y-4">
          <Field label="Date and time">
            <input required type="datetime-local" className={inputClass} value={ivForm.scheduledAt} onChange={(e) => setIvForm({ ...ivForm, scheduledAt: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Duration (min)">
              <input required type="number" min={15} max={180} className={inputClass} value={ivForm.durationMinutes} onChange={(e) => setIvForm({ ...ivForm, durationMinutes: e.target.value })} />
            </Field>
            <Field label="Mode">
              <select className={inputClass} value={ivForm.mode} onChange={(e) => setIvForm({ ...ivForm, mode: e.target.value })}>
                <option>Video</option><option>In-person</option><option>Phone</option>
              </select>
            </Field>
          </div>
          <Field label="Meeting link or room">
            <input className={inputClass} value={ivForm.locationOrLink} onChange={(e) => setIvForm({ ...ivForm, locationOrLink: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setIvOpen(null)}>Cancel</Button>
            <Button type="submit">Schedule</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(fbOpen)} onClose={() => setFbOpen(null)} title={`Interview feedback — ${fbOpen?.candidateName ?? ''}`}>
        <form onSubmit={submitFeedback} className="space-y-4">
          <Field label="Recommendation">
            <select className={inputClass} value={fbForm.recommendation} onChange={(e) => setFbForm({ ...fbForm, recommendation: e.target.value })}>
              <option value="strong_hire">Strong hire</option>
              <option value="hire">Hire</option>
              <option value="hold">Hold</option>
              <option value="no_hire">No hire</option>
            </select>
          </Field>
          <Field label="Structured notes">
            <textarea required rows={4} className={inputClass} value={fbForm.feedback} onChange={(e) => setFbForm({ ...fbForm, feedback: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setFbOpen(null)}>Cancel</Button>
            <Button type="submit">Save feedback</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
