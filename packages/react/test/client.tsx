import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import * as pages from './app.tsx';
import * as cases from './cases.tsx';

const box = document.getElementById('app')!;
const App = { ...pages, ...cases }[box.dataset.app as keyof typeof pages];
const app = <StrictMode><App /></StrictMode>;
if (box.firstChild) hydrateRoot(box, app, { onRecoverableError: (e) => console.error('hydration', e) });
else createRoot(box).render(app);
