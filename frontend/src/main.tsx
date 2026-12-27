import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/ibm-plex-sans';
import './styles/tokens.css';
import './styles/base.css';
import './styles/layout.css';
import './styles/components.css';
import './styles/pages.css';
import './styles/new-features.css';
import './styles/round4.css';
import './styles/round6.css';
import './styles/round7.css';
import './styles/round8.css';
import './styles/round9.css';
import './styles/round12.css';
import './styles/round13.css';
import { applyInitialPreferences } from './preferences/PreferencesContext';
import App from './App';

applyInitialPreferences();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
