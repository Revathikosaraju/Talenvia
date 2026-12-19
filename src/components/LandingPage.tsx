import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CalendarClock,
  Check,
  FileLock2,
  ShieldCheck,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { BrandMark, Button, Card, Field, Modal, inputClass } from './ui/Primitives.tsx';

const HERO_IMG = '/src/assets/images/talenvia_hero_office_1797676228223.jpg';

export function LandingPage({
  onEnterAuth,
  careersSlug,
  onClearCareers,
}: {
  onEnterAuth: (mode?: 'signin' | 'register' | 'demo') => void;
  careersSlug?: string | null;
  onClearCareers?: () => void;
}) {
  if (careersSlug) {
    return <PublicCareersView slug={careersSlug} onBack={() => onClearCareers?.()} />;
  }

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-[#263C33] flex flex-col">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#FFFFFF]/95 backdrop-blur-sm border-b border-[#E1E7E3]">
        <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a href="#top" className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <BrandMark className="w-6 h-6" />
            <span className="text-[17px] font-semibold tracking-[-0.02em] text-[#263C33]">
              Talenvia
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-[13.5px] font-medium text-[#6B7971]">
            <a href="#platform" className="hover:text-[#263C33] transition-colors whitespace-nowrap shrink-0">
              Platform
            </a>
            <a href="#modules" className="hover:text-[#263C33] transition-colors whitespace-nowrap shrink-0">
              Modules
            </a>
            <a href="#security" className="hover:text-[#263C33] transition-colors whitespace-nowrap shrink-0">
              Security
            </a>
            <a href="#workflows" className="hover:text-[#263C33] transition-colors whitespace-nowrap shrink-0">
              Workflows
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <Button onClick={() => onEnterAuth('signin')} size="sm">
              Sign in
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split Section */}
        <section className="max-w-[1200px] mx-auto px-6 pt-14 pb-16 lg:pt-20 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-[12.5px] font-medium text-[#385E4D] mb-4">
                Workforce management for growing organizations
              </p>
              <h1
                className="text-[36px] sm:text-[44px] font-semibold leading-[1.12] tracking-[-0.03em] text-[#263C33]"
                style={{ textWrap: 'balance' }}
              >
                Structured HR operations in one calm workspace
              </h1>
              <p className="text-[15px] leading-[1.65] text-[#6B7971] mt-5 max-w-[52ch]">
                Register your organization, model departments and reporting lines, manage daily attendance and leave approvals, run hiring pipelines, and track performance reviews with strict tenant isolation.
              </p>
              <div className="flex flex-wrap items-center gap-3 mt-8">
                <Button onClick={() => onEnterAuth('register')}>
                  Register organization
                  <ArrowRight className="w-4 h-4" />
                </Button>
                <Button variant="secondary" onClick={() => onEnterAuth('demo')}>
                  Explore sample workspace
                </Button>
              </div>
              <p className="text-[12.5px] text-[#6B7971] mt-5">
                Multi-tenant PostgreSQL architecture · Role-based access control · Server-verified timestamps
              </p>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="relative w-full rounded-[10px] overflow-hidden border border-[#E1E7E3] bg-[#DCE8DE] min-h-[280px] lg:min-h-[380px]">
                <img
                  src={HERO_IMG}
                  alt="Calm modern Scandinavian corporate workspace with pale oak desks and sage plants"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover lg:h-full"
                />
              </div>
            </div>
          </div>

          {/* 4-Column Structural Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#E1E7E3] border border-[#E1E7E3] rounded-[10px] overflow-hidden mt-14">
            {[
              { label: 'Core modules', value: '12', note: 'People to analytics' },
              { label: 'Relational schema', value: '29 tables', note: 'PostgreSQL tenant-scoped' },
              { label: 'Permission roles', value: '5 tiers', note: 'Separated from job titles' },
              { label: 'Accessibility target', value: 'WCAG 2.2', note: 'AA contrast & keyboard focus' },
            ].map((item) => (
              <div key={item.label} className="bg-white p-5">
                <div className="text-[12px] font-medium text-[#6B7971]">{item.label}</div>
                <div className="text-[24px] font-semibold tracking-[-0.02em] text-[#263C33] mt-1 tabular-nums">
                  {item.value}
                </div>
                <div className="text-[12px] text-[#6B7971] mt-1">{item.note}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Platform Capabilities (Asymmetric Grid) */}
        <section id="platform" className="bg-white border-y border-[#E1E7E3]">
          <div className="max-w-[1200px] mx-auto px-6 py-16 lg:py-20">
            <div className="max-w-xl mb-12">
              <p className="text-[12.5px] font-medium text-[#385E4D] mb-2">Platform foundation</p>
              <h2 className="text-[28px] font-semibold tracking-[-0.02em] text-[#263C33]">
                Built around real organizational governance
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="md:col-span-2 p-7 border border-[#E1E7E3] rounded-[10px] bg-[#F6F8F7]">
                <Building2 className="w-5 h-5 text-[#385E4D] mb-4" />
                <h3 className="text-[18px] font-semibold text-[#263C33]">
                  01. Multi-organization isolation & hierarchy
                </h3>
                <p className="text-[13.5px] leading-[1.65] text-[#6B7971] mt-2 max-w-[60ch]">
                  Every workspace runs as an independent tenant verified on every backend request. Model departments, teams, configurable designations, office locations, and acyclic reporting trees that prevent circular manager assignments automatically.
                </p>
              </div>
              <div className="p-7 border border-[#E1E7E3] rounded-[10px] bg-white">
                <ShieldCheck className="w-5 h-5 text-[#385E4D] mb-4" />
                <h3 className="text-[18px] font-semibold text-[#263C33]">
                  02. Scoped RBAC
                </h3>
                <p className="text-[13.5px] leading-[1.65] text-[#6B7971] mt-2">
                  Job designations are strictly separated from application permissions across Owner, Admin, HR Admin, Manager, and Employee roles.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Module Inventory */}
        <section id="modules" className="max-w-[1200px] mx-auto px-6 py-16 lg:py-20">
          <div className="max-w-xl mb-10">
            <p className="text-[12.5px] font-medium text-[#385E4D] mb-2">Connected operations</p>
            <h2 className="text-[28px] font-semibold tracking-[-0.02em] text-[#263C33]">
              Every stage of the employee lifecycle
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              { icon: Users, title: 'People Directory', desc: 'Table and card views, search, filters, CSV import/export, and six-tab employee records with sensitive field masking.' },
              { icon: CalendarClock, title: 'Attendance & Time Off', desc: 'Server-timestamped check-ins, duplicate protection, correction approvals, and transactional leave balance updates.' },
              { icon: UserPlus, title: 'Recruitment & ATS', desc: 'Job openings, public careers page, Kanban pipeline with stage history, interviews, and one-step hire conversion.' },
              { icon: Check, title: 'Onboarding & Offboarding', desc: 'Structured task checklists with owners, due dates, progress tracking, and controlled status transitions.' },
              { icon: TrendingUp, title: 'Performance & Goals', desc: 'Goal progress tracking, review cycles, self-assessments, and confidential manager evaluations.' },
              { icon: FileLock2, title: 'Documents & Audit Logs', desc: 'Private document storage with MIME and size validation, verification states, and immutable change history.' },
            ].map((m) => (
              <div key={m.title} className="p-6 bg-white border border-[#E1E7E3] rounded-[10px]">
                <m.icon className="w-4 h-4 text-[#385E4D] mb-3.5" />
                <h3 className="text-[15.5px] font-semibold text-[#263C33]">{m.title}</h3>
                <p className="text-[13px] leading-[1.6] text-[#6B7971] mt-1.5">{m.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Security & Workflows */}
        <section id="security" className="bg-white border-t border-[#E1E7E3]">
          <div id="workflows" className="max-w-[1200px] mx-auto px-6 py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">
            <div>
              <p className="text-[12.5px] font-medium text-[#385E4D] mb-2">Security & reliability</p>
              <h2 className="text-[26px] font-semibold tracking-[-0.02em] text-[#263C33]">
                Server-enforced boundaries at every endpoint
              </h2>
              <p className="text-[13.5px] leading-[1.65] text-[#6B7971] mt-3 max-w-[54ch]">
                Frontend visibility follows role permissions, while the Node.js API validates authentication tokens, organization membership, file types, leave balances, and reporting hierarchy constraints directly against PostgreSQL.
              </p>
            </div>
            <div className="divide-y divide-[#E1E7E3] border-t border-b border-[#E1E7E3]">
              {[
                { title: 'Verified multi-tenant membership', detail: 'Every organization-scoped API call checks active membership before returning data.' },
                { title: 'Transactional leave approvals', detail: 'Balance deductions and status transitions commit atomically to prevent drift.' },
                { title: 'Audit-logged sensitive changes', detail: 'Role edits, invitations, status updates, and hiring conversions record actor and timestamp.' },
                { title: 'Isolated sample workspaces', detail: 'Exploring sample data creates a private copy scoped exclusively to your account.' },
              ].map((item) => (
                <div key={item.title} className="py-4">
                  <div className="text-[14px] font-medium text-[#263C33]">{item.title}</div>
                  <div className="text-[13px] text-[#6B7971] mt-0.5">{item.detail}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Quiet CTA Band */}
        <section className="max-w-[1200px] mx-auto px-6 py-14">
          <div className="bg-[#385E4D] text-white rounded-[10px] px-8 py-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <h2 className="text-[22px] font-semibold tracking-[-0.02em]">
                Ready to organize your workforce workspace?
              </h2>
              <p className="text-[13.5px] text-[#DCE8DE] mt-1.5">
                Start with a clean organization or launch a pre-populated Northstar Labs sample workspace.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                onClick={() => onEnterAuth('register')}
                className="px-4 py-2 text-[13px] font-medium rounded-lg bg-white text-[#263C33] hover:bg-[#F6F8F7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Get started
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E1E7E3] bg-white">
        <div className="max-w-[1200px] mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-[12.5px] text-[#6B7971]">
          <div className="inline-flex items-center gap-2">
            <BrandMark className="w-5 h-5" />
            <span className="font-medium text-[#263C33]">Talenvia</span>
            <span>·</span>
            <span>HR & Workforce Management</span>
          </div>
          <div>© {new Date().getUTCFullYear()} Talenvia. Built on PostgreSQL.</div>
        </div>
      </footer>
    </div>
  );
}

// Public Careers Board (accessible via ?careers=<org-slug>)
function PublicCareersView({ slug, onBack }: { slug: string; onBack: () => void }) {
  const [org, setOrg] = useState<{ name: string; headquarters: string; industry: string } | null>(null);
  const [jobs, setJobs] = useState<Array<{ id: string; title: string; location: string; employmentType: string; departmentName: string | null; salaryRange: string; description: string; requirements: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedJob, setSelectedJob] = useState<{ id: string; title: string } | null>(null);
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', portfolioUrl: '', coverNote: '', resumeFileName: '', resumeMimeType: '', resumeDataBase64: '' });
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    setLoading(true);
    fetch(`/api/public/careers/${encodeURIComponent(slug)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error('Careers board not found.');
        return r.json();
      })
      .then((data) => {
        setOrg(data.organization);
        setJobs(data.jobs);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [slug]);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('Resume must be 2 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const b64 = String(reader.result || '').split(',')[1] || '';
      setForm((f) => ({ ...f, resumeFileName: file.name, resumeMimeType: file.type, resumeDataBase64: b64 }));
    };
    reader.readAsDataURL(file);
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedJob) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`/api/public/careers/${encodeURIComponent(slug)}/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, jobOpeningId: selectedJob.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not submit application.');
      setSuccessMsg(data.message);
      setSelectedJob(null);
      setForm({ fullName: '', email: '', phone: '', portfolioUrl: '', coverNote: '', resumeFileName: '', resumeMimeType: '', resumeDataBase64: '' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-[#263C33]">
      <header className="bg-white border-b border-[#E1E7E3]">
        <div className="max-w-[960px] mx-auto px-6 h-16 flex items-center justify-between">
          <div className="inline-flex items-center gap-2.5">
            <BrandMark className="w-6 h-6" />
            <span className="font-semibold text-[16px]">{org?.name ?? 'Careers'}</span>
            <span className="text-[#6B7971] text-[13px]">· Open Positions</span>
          </div>
          <Button variant="secondary" size="sm" onClick={onBack}>
            Back to Talenvia
          </Button>
        </div>
      </header>
      <main className="max-w-[960px] mx-auto px-6 py-12">
        {successMsg && (
          <div className="mb-6 p-4 bg-white border border-[#43865F]/40 rounded-[10px] text-[13px] text-[#263C33]">
            {successMsg}
          </div>
        )}
        {error && (
          <div className="mb-6 p-4 bg-white border border-[#B95656]/40 rounded-[10px] text-[13px] text-[#B95656]">
            {error}
          </div>
        )}
        {loading ? (
          <div className="text-[13px] text-[#6B7971]">Loading open positions...</div>
        ) : (
          <div className="space-y-4">
            <h1 className="text-[26px] font-semibold tracking-[-0.02em]">
              Join {org?.name}
            </h1>
            <p className="text-[13.5px] text-[#6B7971] mb-6">
              {org?.headquarters} · {org?.industry} · {jobs.length} open role{jobs.length === 1 ? '' : 's'}
            </p>
            {jobs.length === 0 ? (
              <Card className="p-8 text-center text-[13px] text-[#6B7971]">
                There are no open positions at the moment.
              </Card>
            ) : (
              jobs.map((job) => (
                <Card key={job.id} className="p-6">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div>
                      <h2 className="text-[17px] font-semibold text-[#263C33]">{job.title}</h2>
                      <p className="text-[12.5px] text-[#6B7971] mt-1">
                        {job.departmentName ?? 'General'} · {job.location} · {job.employmentType}
                        {job.salaryRange ? ` · ${job.salaryRange}` : ''}
                      </p>
                    </div>
                    <Button size="sm" onClick={() => setSelectedJob({ id: job.id, title: job.title })}>
                      Apply now
                    </Button>
                  </div>
                  <p className="text-[13px] text-[#263C33] mt-3 leading-[1.6]">{job.description}</p>
                  {job.requirements && (
                    <p className="text-[12.5px] text-[#6B7971] mt-2">{job.requirements}</p>
                  )}
                </Card>
              ))
            )}
          </div>
        )}
      </main>

      <Modal
        open={Boolean(selectedJob)}
        onClose={() => setSelectedJob(null)}
        title={`Apply for ${selectedJob?.title ?? ''}`}
        subtitle="Your resume and application are kept private to the hiring team."
      >
        <form onSubmit={handleApply} className="space-y-4">
          <Field label="Full name">
            <input required className={inputClass} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Email address">
              <input required type="email" className={inputClass} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
            <Field label="Phone number">
              <input className={inputClass} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
          </div>
          <Field label="Portfolio or LinkedIn URL (optional)">
            <input type="url" placeholder="https://" className={inputClass} value={form.portfolioUrl} onChange={(e) => setForm({ ...form, portfolioUrl: e.target.value })} />
          </Field>
          <Field label="Resume (PDF, DOCX, TXT — max 2 MB)">
            <input type="file" accept=".pdf,.doc,.docx,.txt,.png,.jpg" onChange={handleFile} className="text-[12.5px] text-[#6B7971]" />
            {form.resumeFileName && <span className="text-[12px] text-[#43865F]">{form.resumeFileName}</span>}
          </Field>
          <Field label="Short cover note">
            <textarea rows={3} className={inputClass} value={form.coverNote} onChange={(e) => setForm({ ...form, coverNote: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setSelectedJob(null)}>Cancel</Button>
            <Button type="submit" loading={submitting}>Submit application</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
