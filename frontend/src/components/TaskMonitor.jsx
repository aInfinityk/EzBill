// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useState, useEffect, useRef } from 'react';

export default function TaskMonitor() {
  const [tasks, setTasks] = useState({});
  const [connected, setConnected] = useState(false);
  const cleanupTimersRef = useRef({});

  useEffect(() => {
    let socket = null;
    let reconnectTimeout = null;
    let isUnmounted = false;
    let retryDelay = 1500;

    const connect = () => {
      if (isUnmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/tasks`;

      socket = new WebSocket(wsUrl);

      socket.onopen = () => {
        if (isUnmounted) return;
        retryDelay = 1500;
        setConnected(true);
      };

      socket.onmessage = (event) => {
        if (isUnmounted) return;
        try {
          const data = JSON.parse(event.data);
          const { task_id, progress, status } = data;

          setTasks((prev) => ({
            ...prev,
            [task_id]: {
              progress,
              status,
              date: prev[task_id]?.date || Date.now(),
              lastUpdate: Date.now(),
            },
          }));

          if (progress === 100 || progress === -1) {
            if (cleanupTimersRef.current[task_id]) {
              clearTimeout(cleanupTimersRef.current[task_id]);
            }
            cleanupTimersRef.current[task_id] = setTimeout(() => {
              delete cleanupTimersRef.current[task_id];
              if (!isUnmounted) {
                setTasks((p) => {
                  const copy = { ...p };
                  delete copy[task_id];
                  return copy;
                });
              }
            }, 12000);
          }
        } catch (err) {
          console.error('Task Monitor: Failed to parse sync message.', err);
        }
      };

      socket.onclose = () => {
        if (isUnmounted) return;
        setConnected(false);
        reconnectTimeout = setTimeout(connect, retryDelay);
        retryDelay = Math.min(retryDelay * 2, 15000);
      };

      socket.onerror = () => {
        try {
          socket.close();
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
        socket.onopen = null;
        socket.onmessage = null;
        socket.onclose = null;
        socket.onerror = null;
        socket.close();
      }
      Object.values(cleanupTimersRef.current).forEach(clearTimeout);
      cleanupTimersRef.current = {};
    };
  }, []);

  const dismissTask = (id) => {
    if (cleanupTimersRef.current[id]) {
      clearTimeout(cleanupTimersRef.current[id]);
      delete cleanupTimersRef.current[id];
    }
    setTasks((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  };

  const taskList = Object.entries(tasks).sort((a, b) => b[1].date - a[1].date);

  if (taskList.length === 0) {
    if (!connected) {
      return (
        <div
          style={{
            position: 'fixed',
            bottom: '1rem',
            right: '1rem',
            opacity: 0.55,
            fontSize: '0.68rem',
            color: 'var(--text-muted)',
          }}
        >
          Connecting...
        </div>
      );
    }
    return null;
  }

  return (
    <div className="task-monitor-container" aria-live="polite">
      {taskList.map(([id, task]) => {
        const isError = task.progress === -1;
        const isSuccess = task.progress === 100;

        return (
          <div key={id} className={`task-card ${isError ? 'error' : ''} ${isSuccess ? 'success' : ''}`}>
            <button
              type="button"
              className="icon-btn"
              style={{ position: 'absolute', top: '0.25rem', right: '0.25rem', fontSize: '0.6rem', padding: '0.2rem' }}
              onClick={() => dismissTask(id)}
              title="Dismiss"
              aria-label="Dismiss task"
            >
              ❌
            </button>
            <div className="task-info">
              <span className="task-status">
                {isError ? 'Task Failed' : isSuccess ? 'Process Complete' : task.status}
              </span>
              <span className="task-percent">{isError ? 'Error' : `${task.progress}%`}</span>
            </div>

            <div className="progress-container">
              <div
                className={`progress-bar ${isError ? 'error' : ''} ${isSuccess ? 'success' : 'animate-pulse'}`}
                style={{ width: `${Math.max(0, task.progress)}%` }}
              />
            </div>

            {!isSuccess && !isError && (
              <div style={{ marginTop: '0.5rem', fontSize: '0.7rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                {task.status}...
              </div>
            )}

            {isError && (
              <div className="status-text-danger" style={{ marginTop: '0.5rem', fontSize: '0.7rem' }}>
                {task.status}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
