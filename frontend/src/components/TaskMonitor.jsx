import { useState, useEffect } from 'react';

export default function TaskMonitor() {
  const [tasks, setTasks] = useState({});
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let socket;
    let reconnectTimeout;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      // In Vite dev mode with proxy, /ws will be forwarded to port 8000
      const wsUrl = `${protocol}//${window.location.host}/ws/tasks`;
      
      socket = new WebSocket(wsUrl);

      socket.onopen = () => {
        console.log("WebSocket connected to Task Monitor");
        setConnected(true);
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          const { task_id, progress, status } = data;

          setTasks(prev => {
            const newTasks = { ...prev };
            newTasks[task_id] = { progress, status, date: Date.now() };
            
            // Auto-remove completed or failed tasks after 10s
            if (progress === 100 || progress === -1) {
              setTimeout(() => {
                setTasks(p => {
                  const copy = { ...p };
                  delete copy[task_id];
                  return copy;
                });
              }, 10000);
            }
            return newTasks;
          });
        } catch (err) {
          console.error("Failed to parse WebSocket message:", err);
        }
      };

      socket.onclose = () => {
        setConnected(false);
        console.log("WebSocket disconnected. Retrying in 3s...");
        reconnectTimeout = setTimeout(connect, 3000);
      };

      socket.onerror = (err) => {
        console.error("WebSocket error:", err);
        socket.close();
      };
    };

    connect();

    return () => {
      if (socket) socket.close();
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
    };
  }, []);

  const taskList = Object.entries(tasks).sort((a, b) => b[1].date - a[1].date);

  if (taskList.length === 0) {
    if (!connected) return <div style={{ position: 'fixed', bottom: '1rem', right: '1rem', opacity: 0.5, fontSize: '0.7rem' }}>Reconnecting to tasks...</div>;
    return null;
  }

  return (
    <div className="task-monitor-container">
      {taskList.map(([id, task]) => {
        const isError = task.progress === -1;
        const isSuccess = task.progress === 100;

        return (
          <div key={id} className={`task-card ${isError ? 'error' : ''} ${isSuccess ? 'success' : ''}`}>
            <div className="task-info">
              <span className="task-status">{task.status}</span>
              <span className="task-percent">{isError ? '❌' : `${task.progress}%`}</span>
            </div>
            <div className="progress-container">
              <div 
                className={`progress-bar ${isError ? 'error' : ''} ${isSuccess ? 'success' : 'animate-pulse'}`} 
                style={{ width: `${Math.max(0, task.progress)}%` }}
              ></div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
