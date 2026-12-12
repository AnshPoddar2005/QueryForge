import { RouterProvider } from './shell/router.jsx';
import AppShell from './shell/AppShell.jsx';

export default function App() {
  return (
    <RouterProvider>
      <AppShell />
    </RouterProvider>
  );
}
