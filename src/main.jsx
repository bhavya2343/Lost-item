import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './LpuApp.jsx';
import 'leaflet/dist/leaflet.css';
import './lpu.css';
import './explorer.css';
import './account.css';
import './admin.css';

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
