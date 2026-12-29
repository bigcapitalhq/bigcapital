import * as FF from 'fp-ts/function';
import { AppLoading } from '../Loading';
import { withDashboard } from '@/containers/Dashboard/withDashboard';

interface SplashScreenProps {
  splashScreenLoading: boolean;
}

function SplashScreenComponent({ splashScreenLoading }: SplashScreenProps) {
  return splashScreenLoading ? <AppLoading /> : null;
}

export const SplashScreen = FF.pipe(
  SplashScreenComponent,
  withDashboard(({ splashScreenLoading }) => ({
    splashScreenLoading,
  })),
);
