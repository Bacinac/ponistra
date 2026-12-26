import { Navigate, type RouteObject } from 'react-router';
import { SEAT_PAGES } from './pages';
import { PersonPage } from './person';
import { Seat } from './Seat';

export const SEAT_ROUTES: RouteObject[] = [
  {
    path: '/',
    element: <Seat />,
    children: [
      { index: true, element: <Navigate to="/settings/network" replace /> },
      ...SEAT_PAGES.map(({ path, page: Page }) => ({
        path: `settings/${path}`,
        element: <Page />,
      })),
      { path: 'settings/person', element: <PersonPage /> },
      { path: '*', element: <Navigate to="/settings/network" replace /> },
    ],
  },
];
