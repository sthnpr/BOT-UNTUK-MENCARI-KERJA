async function request(path, options = {}) {
  const isFormData = options.body instanceof FormData;
  const res = await fetch(path, {
    ...options,
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

export const api = {
  // Profile & CV
  getProfile: () => request('/api/profile'),
  saveProfile: (body) => request('/api/profile', { method: 'PUT', body: JSON.stringify(body) }),
  uploadCvFile: (file) => {
    const form = new FormData();
    form.append('cv', file);
    return request('/api/profile/upload-cv', { method: 'POST', body: form });
  },
  parseCvText: (raw_cv_text) =>
    request('/api/profile/parse-text', { method: 'POST', body: JSON.stringify({ raw_cv_text }) }),
  getOriginalMasterPdfUrl: () => '/api/profile/original-pdf',

  // Settings
  getSettings: () => request('/api/settings'),
  saveSettings: (body) => request('/api/settings', { method: 'PUT', body: JSON.stringify(body) }),
  testAi: (body) => request('/api/settings/test-ai', { method: 'POST', body: JSON.stringify(body) }),
  testSmtp: (body) => request('/api/settings/test-smtp', { method: 'POST', body: JSON.stringify(body) }),
  testNotification: () => request('/api/settings/test-notification', { method: 'POST' }),

  // Jobs
  getJobs: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '' && v !== 'all') qs.set(k, String(v));
    });
    return request(`/api/jobs${qs.toString() ? `?${qs}` : ''}`);
  },
  searchJobs: (body = {}) => request('/api/jobs/search', { method: 'POST', body: JSON.stringify(body) }),
  seedDemoJobs: () => request('/api/jobs/seed-demo', { method: 'POST' }),
  parseJobUrl: (url) => request('/api/jobs/parse-url', { method: 'POST', body: JSON.stringify({ url }) }),
  createManualJob: (body) => request('/api/jobs/manual', { method: 'POST', body: JSON.stringify(body) }),
  importJobsCsv: (csv) => request('/api/jobs/import-csv', { method: 'POST', body: JSON.stringify({ csv }) }),
  findHrEmail: (jobId, company_domain = '') =>
    request(`/api/jobs/${jobId}/find-hr`, { method: 'POST', body: JSON.stringify({ company_domain }) }),
  updateJob: (jobId, patch) => request(`/api/jobs/${jobId}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteJob: (jobId) => request(`/api/jobs/${jobId}`, { method: 'DELETE' }),
  clearUnappliedJobs: () => request('/api/jobs/clear-unapplied', { method: 'DELETE' }),

  // Applications
  getApplications: (status = 'all') =>
    request(`/api/applications${status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : ''}`),
  tailorJob: (jobId, instruction = '') =>
    request(`/api/applications/tailor/${jobId}`, { method: 'POST', body: JSON.stringify({ instruction }) }),
  updateApplication: (id, body) =>
    request(`/api/applications/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  sendApplication: (id, body = {}) =>
    request(`/api/applications/${id}/send`, { method: 'POST', body: JSON.stringify(body) }),
  deleteApplication: (id) => request(`/api/applications/${id}`, { method: 'DELETE' }),
  getPdfUrl: (id, inline = false, forceOriginal = false) => {
    const qs = new URLSearchParams();
    if (inline) qs.set('inline', '1');
    if (forceOriginal) qs.set('original', '1');
    return `/api/applications/${id}/pdf${qs.toString() ? `?${qs}` : ''}`;
  },

  // Automation
  getAutomationStatus: () => request('/api/automation/status'),
  saveAutomationConfig: (body) =>
    request('/api/automation/config', { method: 'PUT', body: JSON.stringify(body) }),
  toggleAutomation: (enabled) =>
    request('/api/automation/toggle', { method: 'POST', body: JSON.stringify({ enabled }) }),
  runAutomationNow: (skipSearch = false) =>
    request('/api/automation/run-now', { method: 'POST', body: JSON.stringify({ skipSearch }) }),
  getLogs: (limit = 80) => request(`/api/automation/logs?limit=${limit}`),
  clearLogs: () => request('/api/automation/logs', { method: 'DELETE' }),
};
