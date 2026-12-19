// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRegistry } from '../hooks/useRegistry';
import DueQuickSendPanel from './wishes/DueQuickSendPanel';
import CampaignsMilestonesPanel from './wishes/CampaignsMilestonesPanel';
import TemplateStudioPanel from './wishes/TemplateStudioPanel';
import LogsPreferencesPanel from './wishes/LogsPreferencesPanel';
import WishPreviewModal from './wishes/WishPreviewModal';

const API_BASE = '/api';

const SUBTABS = [
  { id: 'due', label: 'Due & Quick Send' },
  { id: 'campaigns', label: 'Campaigns & Milestones' },
  { id: 'templates', label: 'Template Studio' },
  { id: 'logs', label: 'Logs & Preferences' },
];

export default function Wishes({
  settings,
  onStatus,
  onPatchSettings,
  onDueCountChange,
  isActive,
}) {
  const [activeSubTab, setActiveSubTab] = useState('due');
  const [templates, setTemplates] = useState([]);
  const [campaigns, setCampaigns] = useState([]);
  const [milestones, setMilestones] = useState([]);
  const [dueItems, setDueItems] = useState([]);
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [logSourceFilter, setLogSourceFilter] = useState('all');
  const [runningTaskId, setRunningTaskId] = useState(null);
  const [taskProgress, setTaskProgress] = useState({ progress: 0, status: '' });
  const [cancellingTask, setCancellingTask] = useState(false);
  const [previewModal, setPreviewModal] = useState(null);

  const onStatusRef = useRef(onStatus);
  const onDueCountChangeRef = useRef(onDueCountChange);
  const logSourceFilterRef = useRef(logSourceFilter);
  const runningTaskIdRef = useRef(null);
  const recentTerminalTasksRef = useRef(new Map());

  useEffect(() => {
    onStatusRef.current = onStatus;
  }, [onStatus]);

  useEffect(() => {
    onDueCountChangeRef.current = onDueCountChange;
  }, [onDueCountChange]);

  useEffect(() => {
    logSourceFilterRef.current = logSourceFilter;
  }, [logSourceFilter]);

  useEffect(() => {
    runningTaskIdRef.current = runningTaskId;
  }, [runningTaskId]);

  const {
    clients,
    distinctGroups,
    groupCounts,
  } = useRegistry({
    isActive,
    onError: () => onStatusRef.current?.('Failed to load client registry for Wishes.', 'error'),
  });

  const loadTemplates = useCallback(async (signal) => {
    try {
      const res = await fetch(`${API_BASE}/wishes/templates`, signal ? { signal } : undefined);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setTemplates(Array.isArray(data) ? data : []);
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('Failed to load wish templates:', err);
    }
  }, []);

  const loadCampaigns = useCallback(async (signal) => {
    try {
      const res = await fetch(`${API_BASE}/wishes/campaigns`, signal ? { signal } : undefined);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setCampaigns(Array.isArray(data) ? data : []);
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('Failed to load wish campaigns:', err);
    }
  }, []);

  const loadMilestones = useCallback(async (signal) => {
    try {
      const res = await fetch(`${API_BASE}/wishes/milestones`, signal ? { signal } : undefined);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setMilestones(Array.isArray(data) ? data : []);
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('Failed to load milestone rules:', err);
    }
  }, []);

  const loadDueItems = useCallback(async (signal) => {
    try {
      const res = await fetch(`${API_BASE}/wishes/due`, signal ? { signal } : undefined);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const items = Array.isArray(data?.items) ? data.items : [];
      setDueItems(items);
      onDueCountChangeRef.current?.(items.length);
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('Failed to load due wishes:', err);
    }
  }, []);

  const loadLogs = useCallback(async (sourceType = 'all', signal) => {
    setLogsLoading(true);
    try {
      const qs = new URLSearchParams({ limit: '200' });
      if (sourceType && sourceType !== 'all') {
        qs.set('source_type', sourceType);
      }
      const res = await fetch(
        `${API_BASE}/wishes/logs?${qs.toString()}`,
        signal ? { signal } : undefined
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setLogs(Array.isArray(data) ? data : []);
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('Failed to load wish logs:', err);
    } finally {
      if (!signal?.aborted) {
        setLogsLoading(false);
      }
    }
  }, []);

  const reloadBatchState = useCallback(async () => {
    await Promise.all([
      loadDueItems(),
      loadCampaigns(),
      loadMilestones(),
      loadLogs(logSourceFilterRef.current),
    ]);
  }, [loadDueItems, loadCampaigns, loadMilestones, loadLogs]);

  const reloadAfterMutation = useCallback(async () => {
    await Promise.all([
      loadTemplates(),
      loadCampaigns(),
      loadMilestones(),
      loadDueItems(),
      loadLogs(logSourceFilterRef.current),
    ]);
  }, [loadTemplates, loadCampaigns, loadMilestones, loadDueItems, loadLogs]);

  // Reload all 5 datasets whenever isActive transitions to true
  useEffect(() => {
    if (!isActive) return;
    const controller = new AbortController();
    Promise.all([
      loadTemplates(controller.signal),
      loadCampaigns(controller.signal),
      loadMilestones(controller.signal),
      loadDueItems(controller.signal),
    ]);
    return () => controller.abort();
  }, [isActive, loadTemplates, loadCampaigns, loadMilestones, loadDueItems]);

  useEffect(() => {
    if (!isActive) return;
    const controller = new AbortController();
    loadLogs(logSourceFilter, controller.signal);
    return () => controller.abort();
  }, [isActive, logSourceFilter, loadLogs]);

  // Maintain /ws/tasks connection while Wishes is active or a batch is running
  // so fast-finishing tasks cannot complete before runningTaskId state commits
  const hasRunningTask = Boolean(runningTaskId);
  useEffect(() => {
    if (!isActive && !hasRunningTask) return;
    let isUnmounted = false;
    let socket = null;
    let reconnectTimeout = null;
    const terminalCache = recentTerminalTasksRef.current;

    const connect = () => {
      if (isUnmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/tasks`;
      socket = new WebSocket(wsUrl);

      socket.onmessage = (event) => {
        if (isUnmounted) return;
        try {
          const data = JSON.parse(event.data);
          const { task_id: taskId, progress, status } = data;
          if (!taskId) return;
          const pct = typeof progress === 'number' ? progress : 0;

          if (pct === 100 || pct === -1) {
            terminalCache.set(taskId, { progress: pct, status: status || '' });
            if (terminalCache.size > 50) {
              const oldestKey = terminalCache.keys().next().value;
              terminalCache.delete(oldestKey);
            }
          }

          if (taskId !== runningTaskIdRef.current) return;

          setTaskProgress({ progress: pct, status: status || '' });
          if (pct === 100 || pct === -1) {
            terminalCache.delete(taskId);
            runningTaskIdRef.current = null;
            setRunningTaskId(null);
            setCancellingTask(false);
            onStatusRef.current?.(
              status || (pct === 100 ? 'Wish batch completed.' : 'Wish batch failed.'),
              pct === 100 ? 'success' : 'error'
            );
            reloadBatchState();
          }
        } catch (err) {
          console.error('Wishes WebSocket parse error:', err);
        }
      };

      socket.onclose = () => {
        if (isUnmounted) return;
        reconnectTimeout = setTimeout(connect, 1500);
      };

      socket.onerror = () => {
        try {
          socket?.close();
        } catch {
          // ignore close errors
        }
      };
    };

    connect();

    return () => {
      isUnmounted = true;
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      if (socket) {
        socket.onmessage = null;
        socket.onclose = null;
        socket.onerror = null;
        socket.close();
      }
    };
  }, [isActive, hasRunningTask, reloadBatchState]);

  const handleSendNow = useCallback(async (payload) => {
    try {
      const res = await fetch(`${API_BASE}/wishes/send-now`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || `Failed to start wish batch (HTTP ${res.status})`);
      }

      const taskId = data.task_id;
      const terminal = recentTerminalTasksRef.current.get(taskId);
      if (terminal) {
        recentTerminalTasksRef.current.delete(taskId);
        runningTaskIdRef.current = null;
        setRunningTaskId(null);
        setCancellingTask(false);
        onStatusRef.current?.(
          terminal.status ||
            (terminal.progress === 100 ? 'Wish batch completed.' : 'Wish batch failed.'),
          terminal.progress === 100 ? 'success' : 'error'
        );
        await reloadBatchState();
        return true;
      }

      runningTaskIdRef.current = taskId;
      setCancellingTask(false);
      setTaskProgress({ progress: 5, status: 'Starting email wish dispatch...' });
      setRunningTaskId(taskId);
      onStatusRef.current?.('Wish dispatch batch started.', 'info');
      return true;
    } catch (err) {
      onStatusRef.current?.(err.message || 'Failed to start wish dispatch.', 'error');
      return false;
    }
  }, [reloadBatchState]);

  const handleCancelBatch = async () => {
    const taskId = runningTaskIdRef.current || runningTaskId;
    if (!taskId || cancellingTask) return;
    setCancellingTask(true);
    try {
      const res = await fetch(`${API_BASE}/wishes/cancel/${taskId}`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || `Cancel request failed (HTTP ${res.status})`);
      }
      if (data.cancelled === false) {
        runningTaskIdRef.current = null;
        setRunningTaskId(null);
        onStatusRef.current?.('Batch is no longer active.', 'info');
        await reloadBatchState();
      } else {
        onStatusRef.current?.('Cancelling batch after current email...', 'info');
      }
    } catch (err) {
      onStatusRef.current?.(err.message || 'Failed to cancel batch.', 'error');
    } finally {
      setCancellingTask(false);
    }
  };

  const openPreviewModal = useCallback((payload, options = {}) => {
    setPreviewModal({
      payload,
      title: options.title || 'Wish Batch Dry-Run Preview',
      confirmLabel: options.confirmLabel || 'Confirm & Send Now',
      allowEmptyOnConfirm: Boolean(options.allowEmptyOnConfirm),
      onConfirmOverride: options.onConfirmOverride || null,
    });
  }, []);

  return (
    <div className="animate-fade-in">
      <div className="page-header">
        <h1 className="page-title">Client Wishes &amp; Occasions</h1>
        <p className="page-subtitle">
          Schedule festive greetings, automate birthday &amp; anniversary wishes, and preview recipients safely before sending.
        </p>
      </div>

      {/* LIVE RUNNING BATCH BANNER */}
      {runningTaskId && (
        <div
          className="wishes-due-banner"
          style={{
            marginBottom: '1.25rem',
            flexDirection: 'column',
            alignItems: 'stretch',
            gap: '0.65rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '1rem',
              flexWrap: 'wrap',
            }}
          >
            <div>
              <strong style={{ color: 'var(--primary)', fontSize: '0.92rem' }}>
                ✉️ Wish Batch Dispatching ({Math.max(0, taskProgress.progress)}%)
              </strong>
              <p className="text-muted" style={{ fontSize: '0.8rem', marginTop: '0.15rem' }}>
                {taskProgress.status || 'Processing email queue...'}
              </p>
            </div>
            <button
              type="button"
              className="danger-btn"
              style={{ padding: '0.45rem 0.9rem', fontSize: '0.82rem' }}
              disabled={cancellingTask}
              onClick={handleCancelBatch}
            >
              {cancellingTask ? 'Cancelling...' : '⏹ Cancel Batch'}
            </button>
          </div>
          <div className="progress-container">
            <div
              className="progress-bar animate-pulse"
              style={{ width: `${Math.max(5, Math.min(100, taskProgress.progress || 5))}%` }}
            />
          </div>
        </div>
      )}

      {/* SUB-TAB PILLS */}
      <nav className="wishes-subnav" aria-label="Wishes sections">
        {SUBTABS.map((tab) => {
          const isTabActive = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              className={`wishes-subnav-btn ${isTabActive ? 'active' : ''}`}
              onClick={() => setActiveSubTab(tab.id)}
            >
              {tab.label}
              {tab.id === 'due' && dueItems.length > 0 && (
                <span className="stat-chip accent" style={{ marginLeft: '0.45rem', padding: '1px 7px' }}>
                  {dueItems.length}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* ACTIVE SUB-TAB CONTENT */}
      {activeSubTab === 'due' && (
        <DueQuickSendPanel
          settings={settings}
          dueItems={dueItems}
          templates={templates}
          clients={clients}
          distinctGroups={distinctGroups}
          groupCounts={groupCounts}
          runningTaskId={runningTaskId}
          onStatus={onStatus}
          onPreviewPayload={openPreviewModal}
          onSendNow={handleSendNow}
          onMutated={reloadAfterMutation}
        />
      )}

      {activeSubTab === 'campaigns' && (
        <CampaignsMilestonesPanel
          settings={settings}
          templates={templates}
          campaigns={campaigns}
          milestones={milestones}
          clients={clients}
          distinctGroups={distinctGroups}
          groupCounts={groupCounts}
          runningTaskId={runningTaskId}
          onStatus={onStatus}
          onPatchSettings={onPatchSettings}
          onPreviewPayload={openPreviewModal}
          onSendNow={handleSendNow}
          onMutated={reloadAfterMutation}
        />
      )}

      {activeSubTab === 'templates' && (
        <TemplateStudioPanel
          settings={settings}
          templates={templates}
          onStatus={onStatus}
          onMutated={reloadAfterMutation}
        />
      )}

      {activeSubTab === 'logs' && (
        <LogsPreferencesPanel
          settings={settings}
          logs={logs}
          logsLoading={logsLoading}
          sourceFilter={logSourceFilter}
          onChangeSourceFilter={setLogSourceFilter}
          onReloadLogs={(filter) => loadLogs(filter)}
          onPatchSettings={onPatchSettings}
          onPreferencesSaved={() => loadDueItems()}
          onStatus={onStatus}
        />
      )}

      {/* DRY-RUN PREVIEW MODAL */}
      {previewModal && (
        <WishPreviewModal
          key={`${previewModal.payload?.source_type || 'quick'}-${previewModal.payload?.source_id || 'new'}-${previewModal.title}`}
          isOpen={Boolean(previewModal)}
          payload={previewModal.payload}
          title={previewModal.title}
          confirmLabel={previewModal.confirmLabel}
          allowEmptyOnConfirm={previewModal.allowEmptyOnConfirm}
          onConfirm={async (previewData) => {
            if (previewModal.onConfirmOverride) {
              await previewModal.onConfirmOverride(previewData);
              setPreviewModal(null);
              return;
            }
            const ok = await handleSendNow(previewModal.payload);
            if (ok) {
              setPreviewModal(null);
            }
          }}
          onClose={() => setPreviewModal(null)}
        />
      )}
    </div>
  );
}
