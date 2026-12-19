import React, { useCallback, useEffect, useState } from 'react';
import { Check, Download, FileText, Trash2, Upload, X } from 'lucide-react';
import { Button, Card, EmptyState, Field, Modal, PageHeader, SkeletonRows, StatusText, inputClass } from '../ui/Primitives.tsx';
import { authFetch } from '../../lib/firebase.ts';
import type { EmployeeRow, OrgMembership } from '../../types.ts';

interface DocRow {
  id: string;
  employeeName: string;
  category: string;
  title: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  verificationStatus: string;
  version: number;
  createdAt: string;
}

export function DocumentsModule({
  activeOrg,
  onToast,
}: {
  activeOrg: OrgMembership;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const canManage =
    ['owner', 'admin', 'hr_admin'].includes(activeOrg.roleKey) ||
    activeOrg.permissionKeys.includes('documents.manage');

  const [docs, setDocs] = useState<DocRow[]>([]);
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ employeeId: '', category: 'Contract', title: '', fileName: '', mimeType: '', fileDataBase64: '' });
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [dRes, eRes] = await Promise.all([authFetch('/api/documents'), authFetch('/api/employees?pageSize=100')]);
      if (dRes.ok) setDocs((await dRes.json()).documents || []);
      if (eRes.ok) setEmployees((await eRes.json()).employees || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      onToast('error', 'File exceeds the 2 MB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const b64 = String(reader.result || '').split(',')[1] || '';
      setForm((f) => ({
        ...f,
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        fileDataBase64: b64,
        title: f.title || file.name.replace(/\.[^.]+$/, ''),
      }));
    };
    reader.readAsDataURL(file);
  };

  const uploadDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fileDataBase64) {
      onToast('error', 'Select a file to upload.');
      return;
    }
    setUploading(true);
    try {
      const res = await authFetch('/api/documents', {
        method: 'POST',
        body: JSON.stringify({ ...form, employeeId: form.employeeId || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed.');
      onToast('success', 'Document uploaded securely.');
      setOpen(false);
      setForm({ employeeId: '', category: 'Contract', title: '', fileName: '', mimeType: '', fileDataBase64: '' });
      load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const downloadDoc = async (doc: DocRow) => {
    const res = await authFetch(`/api/documents/${doc.id}/download`);
    if (!res.ok) {
      onToast('error', 'Not authorized to download this document.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const verifyDoc = async (id: string, status: 'verified' | 'rejected') => {
    const res = await authFetch(`/api/documents/${id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      onToast('success', `Document marked ${status}.`);
      load();
    }
  };

  const removeDoc = async (id: string) => {
    await authFetch(`/api/documents/${id}`, { method: 'DELETE' });
    onToast('success', 'Document deleted.');
    load();
  };

  const filtered = categoryFilter ? docs.filter((d) => d.category === categoryFilter) : docs;

  return (
    <div>
      <PageHeader
        title="Documents"
        subtitle="Private employee document vault with authorized downloads and verification"
        actions={
          <>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-1.5 text-[12.5px] bg-white border border-[#E1E7E3] rounded-lg"
            >
              <option value="">All categories</option>
              <option>Contract</option>
              <option>Identity</option>
              <option>Policy</option>
              <option>Certification</option>
              <option>Payroll</option>
            </select>
            <Button size="sm" onClick={() => setOpen(true)}>
              <Upload className="w-3.5 h-3.5" />
              Upload document
            </Button>
          </>
        }
      />

      <Card className="overflow-hidden">
        {loading ? (
          <SkeletonRows rows={5} />
        ) : filtered.length === 0 ? (
          <EmptyState icon={<FileText className="w-5 h-5" />} title="No documents in vault" description="Upload contracts, identity proofs, certifications, or company policies." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F6F8F7] border-b border-[#E1E7E3] text-[12px] font-medium text-[#6B7971]">
                  <th className="py-2.5 px-5">Document</th>
                  <th className="py-2.5 px-4">Employee</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4 text-right">Size</th>
                  <th className="py-2.5 px-4">Verification</th>
                  <th className="py-2.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E1E7E3] text-[13px]">
                {filtered.map((d) => (
                  <tr key={d.id} className="hover:bg-[#F9FBFA]">
                    <td className="py-3 px-5">
                      <div className="font-medium text-[#263C33]">{d.title}</div>
                      <div className="text-[11.5px] font-mono text-[#6B7971]">{d.fileName}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">{d.employeeName}</td>
                    <td className="py-3 px-4 text-[#6B7971]">{d.category}</td>
                    <td className="py-3 px-4 text-right font-mono text-[12px] text-[#6B7971] tabular-nums">
                      {(d.fileSizeBytes / 1024).toFixed(1)} KB
                    </td>
                    <td className="py-3 px-4"><StatusText status={d.verificationStatus} /></td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button onClick={() => downloadDoc(d)} className="text-[#385E4D] hover:opacity-80 cursor-pointer" title="Download" aria-label={`Download ${d.title}`}>
                          <Download className="w-4 h-4" />
                        </button>
                        {canManage && d.verificationStatus === 'pending' && (
                          <>
                            <button onClick={() => verifyDoc(d.id, 'verified')} className="text-[#43865F] hover:opacity-80 cursor-pointer" title="Verify" aria-label={`Verify ${d.title}`}>
                              <Check className="w-4 h-4" />
                            </button>
                            <button onClick={() => verifyDoc(d.id, 'rejected')} className="text-[#B95656] hover:opacity-80 cursor-pointer" title="Reject" aria-label={`Reject ${d.title}`}>
                              <X className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        {canManage && (
                          <button onClick={() => removeDoc(d.id)} className="text-[#6B7971] hover:text-[#B95656] cursor-pointer" title="Delete" aria-label={`Delete ${d.title}`}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Upload private document" subtitle="Permitted types: PDF, DOCX, PNG, JPG, TXT, CSV (max 2 MB).">
        <form onSubmit={uploadDoc} className="space-y-4">
          {canManage && (
            <Field label="Employee">
              <select className={inputClass} value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })}>
                <option value="">Assign to myself</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.fullName}</option>)}
              </select>
            </Field>
          )}
          <div className="grid grid-cols-2 gap-4">
            <Field label="Category">
              <select className={inputClass} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                <option>Contract</option><option>Identity</option><option>Policy</option><option>Certification</option><option>Payroll</option>
              </select>
            </Field>
            <Field label="Document title">
              <input required className={inputClass} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </Field>
          </div>
          <Field label="Select file">
            <input type="file" accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.txt,.csv" onChange={handleFile} className="text-[12.5px] text-[#6B7971]" />
            {form.fileName && <span className="text-[12px] text-[#43865F]">{form.fileName}</span>}
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" loading={uploading}>Upload securely</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
