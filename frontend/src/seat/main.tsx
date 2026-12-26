import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { HelpKeyed } from '../helpKey';
import { I18nProvider } from '../i18n/provider';
import { lazily } from '../lazily';
import { machineLanguage } from '../machines/language';
import { SEAT_ROUTES } from './routes';
import './seat.css';

const BuiltInHelp = lazily(() => import('../helpBuiltIn'), 'BuiltInHelp');

const router = createBrowserRouter([
  {
    element: <HelpKeyed />,
    children: [
      ...SEAT_ROUTES,
      {
        path: '/help/:section?/:article?',
        element: (
          <Suspense>
            <BuiltInHelp place="seat" />
          </Suspense>
        ),
      },
    ],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider unchosen={machineLanguage()}>
        <RouterProvider router={router} />
      </I18nProvider>
    </QueryClientProvider>
  </StrictMode>,
);
