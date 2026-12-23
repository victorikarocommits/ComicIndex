import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

// Depois de um deploy novo, uma aba aberta com a versão antiga pode pedir
// um pedaço de código que não existe mais. Recarrega uma vez pra pegar a
// versão atual em vez de mostrar erro.
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  const last = Number(sessionStorage.getItem('comicindex:chunk-reload') || 0);
  if (Date.now() - last > 60000) {
    sessionStorage.setItem('comicindex:chunk-reload', String(Date.now()));
    window.location.reload();
  }
});

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
