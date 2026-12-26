import { StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { HelpKeyed } from '../helpKey';
import { I18nProvider } from '../i18n/provider';
import { lazily } from '../lazily';
import { installTheme } from '../theme';
import { machineLanguage } from './language';
import { MachinePage } from './MachinePage';
import { MACHINE_ROUTES } from './routes';
import './machine.css';

installTheme();

const BuiltInHelp = lazily(() => import('../helpBuiltIn'), 'BuiltInHelp');

const router = createBrowserRouter([
  {
    element: <HelpKeyed />,
    children: [
      { path: '/', element: <MachinePage />, children: MACHINE_ROUTES },
      {
        path: '/help/:section?/:article?',
        element: (
          <Suspense>
            <BuiltInHelp place="machine" />
          </Suspense>
        ),
      },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider unchosen={machineLanguage()}>
      <RouterProvider router={router} />
    </I18nProvider>
  </StrictMode>,
);
