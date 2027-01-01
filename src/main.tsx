import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './styles/studioWorkspace.css';
import './styles/studioFeatures.css';
import './styles/studioRedesign.css';
import './styles/cutShell.css';
import './styles/studioHome3Col.css';
import './styles/studioObsidianShell.css';
import './utils/bundledFonts';
import App from './App';
import { initStudioTheme } from './utils/studioTheme';

initStudioTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
