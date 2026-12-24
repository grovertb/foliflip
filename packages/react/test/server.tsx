import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import * as pages from './app.tsx';
import * as cases from './cases.tsx';

export function html(name: string) {
  const App = { ...pages, ...cases }[name as keyof typeof pages];
  return renderToString(<StrictMode><App /></StrictMode>);
}
