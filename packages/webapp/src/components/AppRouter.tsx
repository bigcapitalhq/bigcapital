import { createBrowserHistory } from 'history';
import { lazy, Suspense, useState } from 'react';
import { Route, Router, Switch } from 'react-router-dom';
import { SplashScreen } from './Dashboard/SplashScreen';
import { RegisterVerifyPage } from '@/containers/Authentication/RegisterVerifyPage';

const DashboardPrivatePages = lazy(
  () => import('@/components/Dashboard/PrivatePages'),
);
const AuthenticationPage = lazy(() =>
  import('@/containers/Authentication/AuthenticationPage').then((module) => ({
    default: module.AuthenticationPage,
  })),
);
const EmailConfirmation = lazy(() =>
  import('@/containers/Authentication/EmailConfirmation').then((module) => ({
    default: module.EmailConfirmation,
  })),
);
const PaymentPortalPage = lazy(() =>
  import('@/containers/PaymentPortal/PaymentPortalPage').then((module) => ({
    default: module.PaymentPortalPage,
  })),
);

export function AppRouter() {
  const [history] = useState(() => createBrowserHistory());

  return (
    <Suspense fallback={<SplashScreen />}>
      <Router history={history}>
        <Switch>
          <Route
            path="/auth/register/verify"
            children={<RegisterVerifyPage />}
          />
          <Route
            path="/auth/email_confirmation"
            children={<EmailConfirmation />}
          />
          <Route path="/auth" children={<AuthenticationPage />} />
          <Route path="/payment/:linkId" children={<PaymentPortalPage />} />
          <Route path="/" children={<DashboardPrivatePages />} />
        </Switch>
      </Router>
    </Suspense>
  );
}
