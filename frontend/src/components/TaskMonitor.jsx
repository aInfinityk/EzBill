// Copyright (c) 2026 Chirag Kumar. All Rights Reserved. Proprietary & Confidential.
import { useState, useEffect } from 'react';

export default function TaskMonitor() {
  const [tasks, setTasks] = useState({});
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let socket;
    let reconnectTimeout;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      // In Vite dev mode with our new proxy, /ws will be forwarded to the backend port 8000
      const wsUrl = `${protocol}//${window.location.host}/ws/tasks`;
      
      socket = new WebSocket(wsUrl);

      socket.onopen = () => {
        console.log("Task Monitor: Connected to real-time engine.");
        setConnected(true);
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          const { task_id, progress, status } = data;

          setTasks(prev => {
            const newTasks = { ...prev };
            newTasks[task_id] = { 
              progress, 
              status, 
              date: prev[task_id]?.date || Date.now(),
              lastUpdate: Date.now() 
            };
            
            // Auto-cleanup completed/failed tasks after 12 seconds
            if (progress === 100 || progress === -1) {
              setTimeout(() => {
                setTasks(p => {
                  const copy = { ...p };
                  delete copy[task_id];
                  return copy;
                });
              }, 12000);
            }
            return newTasks;
          });
        } catch (err) {
          console.error("Task Monitor: Failed to parse sync message.", err);
        }
      };

      socket.onclose = () => {
        setConnected(false);
        console.log("Task Monitor: Connection lost. Silently reconnecting...");
        reconnectTimeout = setTimeout(connect, 3000);
      };

      socket.onerror = (err) => {
        socket.close();
      };
    };

    connect();

    return () => {
      if (socket) socket.close();
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
    };
  }, []);

  const dismissTask = (id) => {
    setTasks(prev => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  };

  const taskList = Object.entries(tasks).sort((a, b) => b[1].date - a[1].date);

  if (taskList.length === 0) {
    // If we're not connected but have no tasks, show a subtle indicator
    if (!connected) return <div style={{ position: 'fixed', bottom: '1rem', right: '1rem', opacity: 0.3, fontSize: '0.65rem', color: '#fff' }}>Connecting...</div>;
    return null;
  }

  return (
    <div className="task-monitor-container">
      {taskList.map(([id, task]) => {
        const isError = task.progress === -1;
        const isSuccess = task.progress === 100;

        return (
          <div key={id} className={`task-card ${isError ? 'error' : ''} ${isSuccess ? 'success' : ''}`}>
            <button 
              className="icon-btn" 
              style={{ position: 'absolute', top: '0.25rem', right: '0.25rem', fontSize: '0.6rem', padding: '0.2rem' }}
              onClick={() => dismissTask(id)}
              title="Dismiss"
            >
              ❌
            </button>
            <div className="task-info">
              <span className="task-status">
                {isError ? "Task Failed" : (isSuccess ? "Process Complete" : task.status)}
              </span>
              <span className="task-percent">
                {isError ? 'Error' : `${task.progress}%`}
              </span>
            </div>
            
            <div className="progress-container">
              <div 
                className={`progress-bar ${isError ? 'error' : ''} ${isSuccess ? 'success' : 'animate-pulse'}`} 
                style={{ width: `${Math.max(0, task.progress)}%` }}
              ></div>
            </div>
            
            {/* Added descriptive narration below the bar if in progress */}
            {!isSuccess && !isError && (
              <div style={{ marginTop: '0.5rem', fontSize: '0.7rem', color: 'rgba(255,255,255,0.4)', fontStyle: 'italic' }}>
                {task.status}...
              </div>
            )}
            
            {isError && (
              <div style={{ marginTop: '0.5rem', fontSize: '0.7rem', color: '#f87171' }}>
                {task.status}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
