import '@/style/App.scss';
import AppIntlLoader from './AppIntlLoader';
import { AppLayout } from './AppLayout';
import { AppQueryDevtools } from './AppQueryDevtools';
import { AppQueryProvider } from './AppQueryProvider';
import { AppRouter } from './AppRouter';
import { SplashScreen } from './Dashboard/SplashScreen';

export default function App() {
  return (
    <AppQueryProvider>
      <SplashScreen />

      <AppIntlLoader>
        <AppLayout>
          <AppRouter />
        </AppLayout>
      </AppIntlLoader>

      <AppQueryDevtools />
    </AppQueryProvider>
  );
}
