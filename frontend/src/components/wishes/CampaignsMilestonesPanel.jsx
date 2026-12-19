// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import ConfirmDialog from '../ConfirmDialog';

const API_BASE = '/api';
const PLACEHOLDER_TOKENS = ['{name}', '{company}', '{group}', '{occasion}', '{year}'];

export default function CampaignsMilestonesPanel({
  settings,
  templates,
  campaigns,
  milestones,
  clients,
  distinctGroups,
  groupCounts,
  runningTaskId,
  onStatus,
  onPatchSettings,
  onPreviewPayload,
  onSendNow,
  onMutated,
}) {
  const senders = useMemo(() => settings?.senders || [], [settings]);
  const [ruleEdits, setRuleEdits] = useState({});
  const [savingRuleId, setSavingRuleId] = useState('');
  const [togglingCampaignId, setTogglingCampaignId] = useState('');
  const [campaignModal, setCampaignModal] = useState(null); // null | { mode: 'create' | 'edit', campaign?: obj }
  const [confirmDeleteCampaign, setConfirmDeleteCampaign] = useState(null);
  const [deletingCampaign, setDeletingCampaign] = useState(false);

  const senderMap = useMemo(() => {
    const map = new Map();
    for (const s of senders) map.set(s.id, s);
    return map;
  }, [senders]);

  const templateMap = useMemo(() => {
    const map = new Map();
    for (const t of templates) map.set(t.id, t);
    return map;
  }, [templates]);

  const getRuleDraft = (rule) => ({
    ...rule,
    ...(ruleEdits[rule.id] || {}),
  });

  const updateRuleField = (ruleId, field, value) => {
    setRuleEdits((prev) => ({
      ...prev,
      [ruleId]: {
        ...(prev[ruleId] || {}),
        [field]: value,
      },
    }));
  };

  const buildMilestonePayload = (draft) => ({
    source_type: 'milestone',
    source_id: draft.id,
    occasion_type: draft.occasion_type,
    title: draft.label,
    occasion: draft.occasion_type === 'birthday' ? 'Happy Birthday' : 'Happy Anniversary',
    template_id: draft.template_id || '',
    sender_id: draft.sender_id || '',
    include_cc: Boolean(draft.include_cc),
  });

  const handleMilestoneDeliveryChange = (draft, nextMode) => {
    if (nextMode === 'prompt') {
      updateRuleField(draft.id, 'delivery_mode', 'prompt');
      return;
    }
    if (!draft.sender_id) {
      onStatus?.('Select a sender profile before enabling Auto-Send.', 'error');
      return;
    }
    onPreviewPayload?.(buildMilestonePayload(draft), {
      title: `Confirm Auto-Send Dry-Run: ${draft.label}`,
      confirmLabel: 'Confirm Preview & Enable Auto',
      allowEmptyOnConfirm: true,
      onConfirmOverride: async () => {
        updateRuleField(draft.id, 'delivery_mode', 'auto');
        onStatus?.(`Auto-Send verified for "${draft.label}". Click Save Rule to persist.`, 'info');
      },
    });
  };

  const handleSaveRule = async (draft) => {
    if (savingRuleId) return;
    setSavingRuleId(draft.id);
    try {
      const res = await fetch(`${API_BASE}/wishes/milestones/${draft.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: draft.label,
          enabled: Boolean(draft.enabled),
          template_id: draft.template_id || '',
          sender_id: draft.sender_id || '',
          include_cc: Boolean(draft.include_cc),
          delivery_mode: draft.delivery_mode || 'prompt',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || `Failed to save rule (HTTP ${res.status})`);
      }
      setRuleEdits((prev) => {
        const next = { ...prev };
        delete next[draft.id];
        return next;
      });
      onStatus?.(`Saved milestone rule: ${draft.label}`, 'success');
      await onMutated?.();
    } catch (err) {
      onStatus?.(err.message || 'Failed to save milestone rule.', 'error');
    } finally {
      setSavingRuleId('');
    }
  };

  const buildCampaignPayload = (c) => ({
    source_type: 'campaign',
    source_id: c.id,
    title: c.title,
    occasion: c.occasion || c.title,
    template_id: c.template_id || '',
    sender_id: c.sender_id || '',
    target_mode: c.target_mode || 'all',
    target_groups: c.target_groups || [],
    target_client_ids: c.target_client_ids || [],
    include_cc: Boolean(c.include_cc),
    custom_subject: c.custom_subject || '',
    custom_body: c.custom_body || '',
    attachment_path: c.attachment_path || '',
    attachment_name: c.attachment_name || '',
  });

  const handleToggleCampaignPause = async (c) => {
    if (togglingCampaignId) return;
    const nextStatus = c.status === 'paused' ? 'scheduled' : 'paused';
    setTogglingCampaignId(c.id);
    try {
      const res = await fetch(`${API_BASE}/wishes/campaigns/${c.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || `Failed to update campaign (HTTP ${res.status})`);
      }
      onStatus?.(
        nextStatus === 'paused' ? `Paused "${c.title}".` : `Resumed "${c.title}".`,
        'success'
      );
      await onMutated?.();
    } catch (err) {
      onStatus?.(err.message || 'Failed to update campaign status.', 'error');
    } finally {
      setTogglingCampaignId('');
    }
  };

  const handleConfirmDeleteCampaign = async () => {
    if (!confirmDeleteCampaign || deletingCampaign) return;
    setDeletingCampaign(true);
    try {
      const res = await fetch(`${API_BASE}/wishes/campaigns/${confirmDeleteCampaign.id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || `Failed to delete campaign (HTTP ${res.status})`);
      }
      onStatus?.(`Deleted campaign "${confirmDeleteCampaign.title}".`, 'success');
      setConfirmDeleteCampaign(null);
      await onMutated?.();
    } catch (err) {
      onStatus?.(err.message || 'Failed to delete campaign.', 'error');
    } finally {
      setDeletingCampaign(false);
    }
  };

  const alwaysPrompt = settings?.wishes_always_prompt_scheduled !== false;

  const getStatusBadgeClass = (status) => {
    switch (status) {
      case 'scheduled':
        return 'wishes-status-badge--scheduled';
      case 'paused':
        return 'wishes-status-badge--paused';
      case 'completed':
        return 'wishes-status-badge--completed';
      default:
        return 'wishes-status-badge--draft';
    }
  };

  const formatTargetSummary = (c) => {
    if (c.target_mode === 'groups') {
      const count = (c.target_groups || []).length;
      return count > 0 ? `Groups: ${c.target_groups.join(', ')}` : 'Groups (none)';
    }
    if (c.target_mode === 'clients') {
      const count = (c.target_client_ids || []).length;
      return `${count} Selected Client${count === 1 ? '' : 's'}`;
    }
    return 'All Clients';
  };

  return (
    <div className="animate-fade-in">
      {/* MASTER SAFETY TOGGLE */}
      <div className="glass-panel no-pop mb-2" style={{ padding: '1.25rem 1.5rem' }}>
        <div className="toggle-row" style={{ padding: 0 }}>
          <div>
            <p style={{ fontWeight: 600, fontSize: '0.96rem', color: 'var(--text-light)', marginBottom: '0.2rem' }}>
              Always prompt before scheduled sends
            </p>
            <p className="text-muted" style={{ fontSize: '0.8rem' }}>
              Global safety lock: when enabled, even campaigns and milestone rules set to <strong>Auto</strong> wait in the Due Queue for manual confirmation.
            </p>
          </div>
          <label className="toggle-switch">
            <input
              type="checkbox"
              checked={alwaysPrompt}
              onChange={async (e) => {
                const ok = await onPatchSettings?.({
                  wishes_always_prompt_scheduled: e.target.checked,
                });
                if (ok) {
                  onStatus?.(
                    e.target.checked
                      ? 'Master prompt safety enabled — scheduled sends require confirmation.'
                      : 'Master prompt safety disabled — Auto rules may dispatch automatically at send hour.',
                    'info'
                  );
                  await onMutated?.();
                } else {
                  onStatus?.('Failed to update scheduled send preference.', 'error');
                }
              }}
            />
            <span className="toggle-slider" />
          </label>
        </div>
      </div>

      {/* PERSONAL MILESTONE RULES */}
      <div className="glass-panel no-pop mb-2" style={{ padding: '1.5rem' }}>
        <div style={{ marginBottom: '1rem' }}>
          <h3 style={{ marginBottom: '0.25rem' }}>Personal Milestone Rules</h3>
          <p className="text-muted" style={{ fontSize: '0.82rem' }}>
            Automate greetings for client birthdays and anniversaries stored in your Registry.
          </p>
        </div>

        <div className="wishes-card-grid">
          {milestones.map((rule) => {
            const draft = getRuleDraft(rule);
            const isDirty = Boolean(ruleEdits[rule.id]);
            const isAuto = draft.delivery_mode === 'auto';
            return (
              <div key={rule.id} className="wishes-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginBottom: '0.85rem' }}>
                  <div>
                    <h4 style={{ fontSize: '1.02rem', marginBottom: '0.15rem' }}>
                      {rule.occasion_type === 'birthday' ? '🎂 ' : '🥂 '}
                      {draft.label}
                    </h4>
                    <span
                      className={`wishes-mode-badge ${
                        isAuto ? 'wishes-mode-badge--auto' : 'wishes-mode-badge--prompt'
                      }`}
                    >
                      {isAuto ? 'Auto' : 'Prompt'}
                    </span>
                  </div>
                  <label className="toggle-switch" title={`Enable ${draft.label}`}>
                    <input
                      type="checkbox"
                      checked={Boolean(draft.enabled)}
                      onChange={(e) => updateRuleField(rule.id, 'enabled', e.target.checked)}
                    />
                    <span className="toggle-slider" />
                  </label>
                </div>

                <div className="form-group" style={{ marginBottom: '0.85rem' }}>
                  <label style={{ fontSize: '0.78rem' }}>Sender Profile</label>
                  <select
                    value={draft.sender_id || ''}
                    onChange={(e) => updateRuleField(rule.id, 'sender_id', e.target.value)}
                  >
                    <option value="">Select sender...</option>
                    {senders.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.company_name || 'Sender'} ({s.email})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group" style={{ marginBottom: '0.85rem' }}>
                  <label style={{ fontSize: '0.78rem' }}>Wish Template</label>
                  <select
                    value={draft.template_id || ''}
                    onChange={(e) => updateRuleField(rule.id, 'template_id', e.target.value)}
                  >
                    <option value="">Select template...</option>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.occasion_type})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid-2" style={{ gap: '0.75rem', marginBottom: '0.85rem' }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: '0.78rem' }}>Delivery Mode</label>
                    <select
                      value={draft.delivery_mode || 'prompt'}
                      onChange={(e) => handleMilestoneDeliveryChange(draft, e.target.value)}
                    >
                      <option value="prompt">Prompt before sending</option>
                      <option value="auto">Auto-send (requires preview)</option>
                    </select>
                  </div>

                  <div className="form-group" style={{ marginBottom: 0, justifyContent: 'flex-end' }}>
                    <label className="dm-checkbox-label" style={{ padding: '0.45rem 0.65rem', border: '1px solid var(--border-subtle)', borderRadius: '8px' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(draft.include_cc)}
                        onChange={(e) => updateRuleField(rule.id, 'include_cc', e.target.checked)}
                      />
                      <span style={{ fontSize: '0.82rem' }}>Include CC</span>
                    </label>
                  </div>
                </div>

                {rule.last_run_at && (
                  <p className="text-muted" style={{ fontSize: '0.74rem', marginBottom: '0.75rem' }}>
                    Last run: {new Date(rule.last_run_at).toLocaleString()}
                  </p>
                )}

                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: 'auto' }}>
                  <button
                    type="button"
                    className="primary-btn"
                    style={{ width: 'auto', padding: '0.5rem 0.9rem', fontSize: '0.82rem' }}
                    disabled={savingRuleId === rule.id}
                    onClick={() => handleSaveRule(draft)}
                  >
                    {savingRuleId === rule.id ? 'Saving...' : isDirty ? 'Save Rule *' : 'Save Rule'}
                  </button>
                  <button
                    type="button"
                    className="secondary-btn"
                    style={{ padding: '0.5rem 0.85rem', fontSize: '0.82rem' }}
                    disabled={Boolean(runningTaskId)}
                    onClick={() =>
                      onPreviewPayload?.(buildMilestonePayload(draft), {
                        title: `Preview Today: ${draft.label}`,
                      })
                    }
                  >
                    👁️ Preview Today
                  </button>
                  <button
                    type="button"
                    className="secondary-btn"
                    style={{ padding: '0.5rem 0.85rem', fontSize: '0.82rem' }}
                    disabled={Boolean(runningTaskId)}
                    onClick={() => {
                      if (!draft.sender_id) {
                        onStatus?.('Select and save a sender profile first.', 'error');
                        return;
                      }
                      onSendNow?.(buildMilestonePayload(draft));
                    }}
                  >
                    ✉️ Send Due Now
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* SCHEDULED CAMPAIGNS */}
      <div className="glass-panel no-pop" style={{ padding: '1.5rem' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '1rem',
            marginBottom: '1.15rem',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h3 style={{ marginBottom: '0.25rem' }}>Scheduled Campaigns</h3>
            <p className="text-muted" style={{ fontSize: '0.82rem' }}>
              Plan festive greetings, FY openings, and annual client touchpoints.
            </p>
          </div>
          <button
            type="button"
            className="primary-btn"
            style={{ width: 'auto', padding: '0.6rem 1.15rem', fontSize: '0.88rem' }}
            onClick={() => setCampaignModal({ mode: 'create' })}
          >
            + New Campaign
          </button>
        </div>

        {campaigns.length === 0 ? (
          <div className="wishes-preview-box" style={{ textAlign: 'center', padding: '2rem' }}>
            <p className="text-muted" style={{ fontSize: '0.9rem' }}>
              No scheduled campaigns yet. Click <strong>+ New Campaign</strong> to plan your next occasion dispatch.
            </p>
          </div>
        ) : (
          <div className="wishes-card-grid">
            {campaigns.map((c) => {
              const sender = senderMap.get(c.sender_id);
              const tpl = templateMap.get(c.template_id);
              const isAuto = c.delivery_mode === 'auto';
              const canPauseResume = c.status === 'scheduled' || c.status === 'paused';

              return (
                <div key={c.id} className="wishes-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                    <div>
                      <h4 style={{ fontSize: '1rem', marginBottom: '0.2rem' }}>{c.title}</h4>
                      <p className="text-muted" style={{ fontSize: '0.8rem' }}>
                        {c.occasion || c.title}
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      <span className={`wishes-status-badge ${getStatusBadgeClass(c.status)}`}>
                        {c.status}
                      </span>
                      <span
                        className={`wishes-mode-badge ${
                          isAuto ? 'wishes-mode-badge--auto' : 'wishes-mode-badge--prompt'
                        }`}
                      >
                        {isAuto ? 'Auto' : 'Prompt'}
                      </span>
                    </div>
                  </div>

                  <div className="wishes-chip-row" style={{ marginTop: '0.75rem', marginBottom: '0.75rem' }}>
                    <span className="stat-chip">📅 {c.scheduled_date || 'Unscheduled'}</span>
                    <span className="stat-chip">
                      {c.recurrence === 'yearly' ? '🔁 Yearly' : '1️⃣ One-time'}
                    </span>
                    <span className="stat-chip accent">{formatTargetSummary(c)}</span>
                    {c.attachment_name && <span className="stat-chip">📎 {c.attachment_name}</span>}
                  </div>

                  <div className="text-muted" style={{ fontSize: '0.76rem', marginBottom: '0.85rem', lineHeight: 1.5 }}>
                    <div>Sender: {sender ? `${sender.company_name || 'Sender'} (${sender.email})` : 'Unassigned'}</div>
                    <div>Template: {tpl ? tpl.name : c.custom_body ? 'Custom Message' : 'None'}</div>
                    {c.snoozed_until && <div>Snoozed until: {c.snoozed_until}</div>}
                  </div>

                  <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginTop: 'auto' }}>
                    <button
                      type="button"
                      className="secondary-btn"
                      style={{ padding: '0.45rem 0.75rem', fontSize: '0.78rem' }}
                      disabled={Boolean(runningTaskId)}
                      onClick={() =>
                        onPreviewPayload?.(buildCampaignPayload(c), {
                          title: `Campaign Preview: ${c.title}`,
                        })
                      }
                    >
                      👁️ Preview
                    </button>
                    <button
                      type="button"
                      className="primary-btn"
                      style={{ width: 'auto', padding: '0.45rem 0.85rem', fontSize: '0.78rem' }}
                      disabled={Boolean(runningTaskId)}
                      onClick={() => {
                        if (!c.sender_id) {
                          onStatus?.('Assign a sender profile to this campaign before sending.', 'error');
                          return;
                        }
                        onSendNow?.(buildCampaignPayload(c));
                      }}
                    >
                      ✉️ Send Now
                    </button>
                    {canPauseResume && (
                      <button
                        type="button"
                        className="secondary-btn"
                        style={{ padding: '0.45rem 0.75rem', fontSize: '0.78rem' }}
                        disabled={togglingCampaignId === c.id}
                        onClick={() => handleToggleCampaignPause(c)}
                      >
                        {c.status === 'paused' ? '▶ Resume' : '⏸ Pause'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="secondary-btn"
                      style={{ padding: '0.45rem 0.75rem', fontSize: '0.78rem' }}
                      onClick={() => setCampaignModal({ mode: 'edit', campaign: c })}
                    >
                      ✏️ Edit
                    </button>
                    <button
                      type="button"
                      className="secondary-btn danger-outline-btn"
                      style={{ padding: '0.45rem 0.75rem', fontSize: '0.78rem' }}
                      onClick={() => setConfirmDeleteCampaign(c)}
                    >
                      🗑 Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* CREATE / EDIT CAMPAIGN MODAL */}
      {campaignModal && (
        <CampaignFormModal
          key={campaignModal.campaign?.id || 'new-campaign'}
          mode={campaignModal.mode}
          initialCampaign={campaignModal.campaign}
          senders={senders}
          templates={templates}
          clients={clients}
          distinctGroups={distinctGroups}
          groupCounts={groupCounts}
          defaultIncludeCc={Boolean(settings?.wishes_include_cc_default)}
          onStatus={onStatus}
          onPreviewPayload={onPreviewPayload}
          onSaved={async () => {
            setCampaignModal(null);
            await onMutated?.();
          }}
          onClose={() => setCampaignModal(null)}
        />
      )}

      {/* DELETE CAMPAIGN CONFIRM DIALOG */}
      <ConfirmDialog
        isOpen={Boolean(confirmDeleteCampaign)}
        icon="🗑️"
        title="Delete Scheduled Campaign?"
        message={
          confirmDeleteCampaign ? (
            <>
              Are you sure you want to delete <strong>{confirmDeleteCampaign.title}</strong>? Historical wish logs will be preserved.
            </>
          ) : (
            ''
          )
        }
        confirmLabel="Yes, Delete"
        cancelLabel="Cancel"
        variant="danger"
        loading={deletingCampaign}
        onConfirm={handleConfirmDeleteCampaign}
        onCancel={() => setConfirmDeleteCampaign(null)}
      />
    </div>
  );
}

function CampaignFormModal({
  mode,
  initialCampaign,
  senders,
  templates,
  clients,
  distinctGroups,
  groupCounts,
  defaultIncludeCc,
  onStatus,
  onPreviewPayload,
  onSaved,
  onClose,
}) {
  const isEdit = mode === 'edit' && Boolean(initialCampaign);
  const titleId = useId();
  const [title, setTitle] = useState(initialCampaign?.title || '');
  const [occasion, setOccasion] = useState(initialCampaign?.occasion || '');
  const [scheduledDate, setScheduledDate] = useState(initialCampaign?.scheduled_date || '');
  const [recurrence, setRecurrence] = useState(initialCampaign?.recurrence || 'none');
  const [senderId, setSenderId] = useState(initialCampaign?.sender_id || senders[0]?.id || '');
  const [templateId, setTemplateId] = useState(
    initialCampaign ? (initialCampaign.template_id || '') : (templates[0]?.id || '')
  );
  const [targetMode, setTargetMode] = useState(initialCampaign?.target_mode || 'all');
  const [targetGroups, setTargetGroups] = useState(initialCampaign?.target_groups || []);
  const [targetClientIds, setTargetClientIds] = useState(initialCampaign?.target_client_ids || []);
  const [includeCc, setIncludeCc] = useState(
    initialCampaign ? Boolean(initialCampaign.include_cc) : defaultIncludeCc
  );
  const [deliveryMode, setDeliveryMode] = useState(initialCampaign?.delivery_mode || 'prompt');
  const [status, setStatus] = useState(initialCampaign?.status || 'scheduled');
  const [customSubject, setCustomSubject] = useState(initialCampaign?.custom_subject || '');
  const [customBody, setCustomBody] = useState(initialCampaign?.custom_body || '');
  const [attachmentPath, setAttachmentPath] = useState(initialCampaign?.attachment_path || '');
  const [attachmentName, setAttachmentName] = useState(initialCampaign?.attachment_name || '');
  const [clientSearch, setClientSearch] = useState('');
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [saving, setSaving] = useState(false);

  const subjectInputRef = useRef(null);
  const bodyTextareaRef = useRef(null);
  const focusedFieldRef = useRef('body');
  const fileInputRef = useRef(null);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !saving) onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saving, onClose]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.group_of || '').toLowerCase().includes(q)
    );
  }, [clients, clientSearch]);

  const groupSet = useMemo(() => new Set(targetGroups), [targetGroups]);
  const clientSet = useMemo(() => new Set(targetClientIds), [targetClientIds]);

  const insertToken = (token) => {
    const targetField = focusedFieldRef.current === 'subject' ? 'subject' : 'body';
    const el = targetField === 'subject' ? subjectInputRef.current : bodyTextareaRef.current;
    const currentVal = targetField === 'subject' ? customSubject : customBody;
    const setter = targetField === 'subject' ? setCustomSubject : setCustomBody;

    if (el && typeof el.selectionStart === 'number') {
      const start = el.selectionStart;
      const end = el.selectionEnd ?? start;
      const nextVal = currentVal.slice(0, start) + token + currentVal.slice(end);
      setter(nextVal);
      requestAnimationFrame(() => {
        el.focus();
        const cursor = start + token.length;
        el.setSelectionRange(cursor, cursor);
      });
    } else {
      setter(`${currentVal}${token}`);
    }
  };

  const handleAttachmentUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAttachment(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(`${API_BASE}/wishes/attachments`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || `Upload failed (HTTP ${res.status})`);
      setAttachmentPath(data.attachment_path || '');
      setAttachmentName(data.attachment_name || file.name);
      onStatus?.(`Uploaded attachment: ${data.attachment_name || file.name}`, 'success');
    } catch (err) {
      onStatus?.(err.message || 'Failed to upload attachment.', 'error');
    } finally {
      setUploadingAttachment(false);
    }
  };

  const buildDraftPayload = () => ({
    source_type: 'campaign',
    source_id: isEdit ? initialCampaign.id : '',
    title: title.trim() || 'Campaign Preview',
    occasion: occasion.trim() || title.trim() || 'Greetings',
    template_id: templateId,
    sender_id: senderId,
    target_mode: targetMode,
    target_groups: targetMode === 'groups' ? targetGroups : [],
    target_client_ids: targetMode === 'clients' ? targetClientIds : [],
    include_cc: includeCc,
    custom_subject: customSubject,
    custom_body: customBody,
    attachment_path: attachmentPath,
    attachment_name: attachmentName,
  });

  const handleDeliveryModeChange = (nextMode) => {
    if (nextMode === 'prompt') {
      setDeliveryMode('prompt');
      return;
    }
    if (!senderId) {
      onStatus?.('Select a sender profile before enabling Auto-Send.', 'error');
      return;
    }
    onPreviewPayload?.(buildDraftPayload(), {
      title: `Confirm Auto-Send Dry-Run: ${title.trim() || 'Campaign'}`,
      confirmLabel: 'Confirm Preview & Enable Auto',
      allowEmptyOnConfirm: true,
      onConfirmOverride: async () => {
        setDeliveryMode('auto');
        onStatus?.('Auto-Send confirmed via dry-run preview.', 'success');
      },
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;
    if (!title.trim()) {
      onStatus?.('Campaign title is required.', 'error');
      return;
    }
    if (!scheduledDate.trim()) {
      onStatus?.('Scheduled date (YYYY-MM-DD or MM-DD) is required.', 'error');
      return;
    }
    if (targetMode === 'groups' && targetGroups.length === 0) {
      onStatus?.('Select at least one group.', 'error');
      return;
    }
    if (targetMode === 'clients' && targetClientIds.length === 0) {
      onStatus?.('Select at least one client.', 'error');
      return;
    }

    setSaving(true);
    try {
      const bodyPayload = {
        title: title.trim(),
        occasion: occasion.trim() || title.trim(),
        template_id: templateId,
        sender_id: senderId,
        target_mode: targetMode,
        target_groups: targetMode === 'groups' ? targetGroups : [],
        target_client_ids: targetMode === 'clients' ? targetClientIds : [],
        include_cc: includeCc,
        scheduled_date: scheduledDate.trim(),
        recurrence,
        delivery_mode: deliveryMode,
        attachment_path: attachmentPath,
        attachment_name: attachmentName,
        custom_subject: customSubject,
        custom_body: customBody,
        status,
      };
      const url = isEdit
        ? `${API_BASE}/wishes/campaigns/${initialCampaign.id}`
        : `${API_BASE}/wishes/campaigns`;
      const res = await fetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || `Failed to save campaign (HTTP ${res.status})`);
      }
      onStatus?.(
        isEdit ? `Updated campaign "${title.trim()}".` : `Created campaign "${title.trim()}".`,
        'success'
      );
      await onSaved?.();
    } catch (err) {
      onStatus?.(err.message || 'Failed to save campaign.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose?.();
      }}
    >
      <form className="modal-form glass-panel no-pop wishes-modal-wide" onSubmit={handleSubmit}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h3 id={titleId}>{isEdit ? 'Edit Scheduled Campaign' : 'Create Scheduled Campaign'}</h3>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close campaign form"
            onClick={() => !saving && onClose?.()}
            disabled={saving}
          >
            ✕
          </button>
        </div>

        <div className="grid-2">
          <div className="form-group">
            <label htmlFor="cmp-title">Campaign Title *</label>
            <input
              id="cmp-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Diwali Client Greetings 2026"
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="cmp-occasion">Occasion Label</label>
            <input
              id="cmp-occasion"
              type="text"
              value={occasion}
              onChange={(e) => setOccasion(e.target.value)}
              placeholder="e.g., Diwali"
            />
          </div>
        </div>

        <div className="grid-2">
          <div className="form-group">
            <label htmlFor="cmp-date">Scheduled Date * (YYYY-MM-DD or MM-DD)</label>
            <input
              id="cmp-date"
              type="text"
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
              placeholder="2026-11-08 or 11-08"
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="cmp-recurrence">Recurrence</label>
            <select
              id="cmp-recurrence"
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value)}
            >
              <option value="none">One-time</option>
              <option value="yearly">Yearly</option>
            </select>
          </div>
        </div>

        <div className="grid-2">
          <div className="form-group">
            <label htmlFor="cmp-sender">Sender Profile</label>
            <select
              id="cmp-sender"
              value={senderId}
              onChange={(e) => setSenderId(e.target.value)}
            >
              <option value="">Select sender...</option>
              {senders.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.company_name || 'Sender'} ({s.email})
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="cmp-template">Wish Template</label>
            <select
              id="cmp-template"
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
            >
              <option value="">None (use custom message below)</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.occasion_type})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid-2">
          <div className="form-group">
            <label htmlFor="cmp-delivery">Delivery Mode</label>
            <select
              id="cmp-delivery"
              value={deliveryMode}
              onChange={(e) => handleDeliveryModeChange(e.target.value)}
            >
              <option value="prompt">Prompt before sending</option>
              <option value="auto">Auto-send (requires dry-run preview)</option>
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="cmp-status">Campaign Status</label>
            <select
              id="cmp-status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="scheduled">Scheduled</option>
              <option value="paused">Paused</option>
              <option value="draft">Draft</option>
              {isEdit && initialCampaign?.status === 'completed' && (
                <option value="completed">Completed</option>
              )}
            </select>
          </div>
        </div>

        {/* Target Audience */}
        <div className="form-group">
          <label>Target Audience</label>
          <div className="wishes-target-pills">
            {[
              { id: 'all', label: `All Clients (${clients.length})` },
              { id: 'groups', label: `Groups (${distinctGroups.length})` },
              { id: 'clients', label: `Selected Clients (${targetClientIds.length})` },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`wishes-subnav-btn ${targetMode === opt.id ? 'active' : ''}`}
                onClick={() => setTargetMode(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {targetMode === 'groups' && (
            <div className="wishes-chip-row" style={{ marginTop: '0.65rem' }}>
              {distinctGroups.length === 0 ? (
                <span className="text-muted" style={{ fontSize: '0.82rem' }}>
                  No groups found in Registry.
                </span>
              ) : (
                distinctGroups.map((g) => {
                  const active = groupSet.has(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      className={`wishes-subnav-btn ${active ? 'active' : ''}`}
                      onClick={() =>
                        setTargetGroups((prev) =>
                          prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]
                        )
                      }
                    >
                      {active ? '✓ ' : ''}
                      {g} ({groupCounts.get(g) || 0})
                    </button>
                  );
                })
              )}
            </div>
          )}

          {targetMode === 'clients' && (
            <div style={{ marginTop: '0.65rem' }}>
              <input
                type="text"
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                placeholder="Search clients..."
                style={{ marginBottom: '0.45rem' }}
              />
              <div className="wishes-client-picker">
                {filteredClients.map((c) => (
                  <label key={c.id} className="wishes-client-picker-row">
                    <input
                      type="checkbox"
                      className="registry-checkbox"
                      checked={clientSet.has(c.id)}
                      onChange={() =>
                        setTargetClientIds((prev) =>
                          prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                        )
                      }
                    />
                    <span style={{ flex: 1, fontSize: '0.82rem' }}>
                      {c.name} <span className="text-muted">({c.email || 'No email'})</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="toggle-row" style={{ padding: '0.35rem 0 1rem' }}>
          <div>
            <p style={{ fontWeight: 500, fontSize: '0.88rem', color: 'var(--text-light)' }}>
              Include CC Recipients
            </p>
            <p className="text-muted" style={{ fontSize: '0.75rem' }}>
              Include client CC emails during campaign dispatch.
            </p>
          </div>
          <label className="toggle-switch">
            <input
              type="checkbox"
              checked={includeCc}
              onChange={(e) => setIncludeCc(e.target.checked)}
            />
            <span className="toggle-slider" />
          </label>
        </div>

        {/* Custom Subject/Body Overrides */}
        <div className="form-group">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.45rem' }}>
            <label htmlFor="cmp-custom-subject" style={{ marginBottom: 0 }}>
              Custom Subject Override (Optional)
            </label>
            <div className="wishes-chip-row">
              {PLACEHOLDER_TOKENS.map((tok) => (
                <button
                  key={tok}
                  type="button"
                  className="token-chip-btn"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertToken(tok)}
                >
                  +{tok}
                </button>
              ))}
            </div>
          </div>
          <input
            ref={subjectInputRef}
            id="cmp-custom-subject"
            type="text"
            value={customSubject}
            onFocus={() => {
              focusedFieldRef.current = 'subject';
            }}
            onChange={(e) => setCustomSubject(e.target.value)}
            placeholder="Leave blank to use selected template's subject"
          />
        </div>

        <div className="form-group">
          <label htmlFor="cmp-custom-body">Custom Body Override (Optional)</label>
          <textarea
            ref={bodyTextareaRef}
            id="cmp-custom-body"
            rows="4"
            value={customBody}
            onFocus={() => {
              focusedFieldRef.current = 'body';
            }}
            onChange={(e) => setCustomBody(e.target.value)}
            placeholder="Leave blank to use selected template's body"
          />
        </div>

        {/* Attachment */}
        <div className="form-group">
          <label>Campaign Banner Attachment (Optional)</label>
          <input
            ref={fileInputRef}
            type="file"
            accept=".png,.jpg,.jpeg,.webp,.gif,.pdf"
            style={{ display: 'none' }}
            onChange={handleAttachmentUpload}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="secondary-btn"
              disabled={uploadingAttachment}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploadingAttachment ? 'Uploading...' : '📎 Upload Attachment'}
            </button>
            {attachmentName && (
              <>
                <span className="stat-chip accent">📎 {attachmentName}</span>
                <button
                  type="button"
                  className="secondary-btn danger-outline-btn"
                  style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem' }}
                  onClick={() => {
                    setAttachmentPath('');
                    setAttachmentName('');
                  }}
                >
                  Remove Attachment
                </button>
              </>
            )}
          </div>
        </div>

        <div className="modal-actions">
          <button type="button" className="secondary-btn" onClick={() => !saving && onClose?.()} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="primary-btn" style={{ width: 'auto' }} disabled={saving}>
            {saving ? 'Saving...' : isEdit ? 'Save Campaign' : 'Create Campaign'}
          </button>
        </div>
      </form>
    </div>
  );
}
