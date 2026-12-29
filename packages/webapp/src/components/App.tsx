import '@/style/App.scss';
import { AppIntlLoader } from './AppIntlLoader';
import { AppLayout } from './AppLayout';
import { AppQueryDevtools } from './AppQueryDevtools';
import { AppQueryProvider } from './AppQueryProvider';
import { AppRouter } from './AppRouter';

export default function App() {
  return (
    <AppQueryProvider>
      <AppIntlLoader>
        <AppLayout>
          <AppRouter />
        </AppLayout>
      </AppIntlLoader>

      <AppQueryDevtools />
    </AppQueryProvider>
  );
}
