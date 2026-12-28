import { TooltipProvider } from '@/Components/ui/tooltip';
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import './App.css';
import Workspace from './Components/Workspace';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <TooltipProvider>
      <Workspace />
    </TooltipProvider>
  </React.StrictMode>
);
