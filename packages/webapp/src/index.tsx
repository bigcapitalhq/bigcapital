// @ts-nocheck
import 'regenerator-runtime/runtime';
import './wdyr';
import { OverlaysProvider } from '@blueprintjs/core';
import {
  defaultNextIconPathsLoader,
  iconNameToIconNextName,
  Icons,
  IconVariant,
} from '@blueprintjs/icons/next';
import React from 'react';
import ReactDOM from 'react-dom';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router-dom';
import { PersistGate } from 'redux-persist/integration/react';
import '@/services/yup';
import App from '@/components/App';
import { SplashScreen } from '@/components/Dashboard/SplashScreen';
import * as serviceWorker from '@/serviceWorker';
import { store, persistor } from '@/store/create-store';

Icons.setLoaderOptions({
  /**
   * Use Next outlines for icon names supplied internally by the table and other Blueprint controls.
   */
  loader: (name) =>
    defaultNextIconPathsLoader(
      iconNameToIconNextName(name),
      IconVariant.OUTLINED,
    ),
});

ReactDOM.render(
  <Provider store={store}>
    <PersistGate loading={<SplashScreen />} persistor={persistor}>
      <BrowserRouter>
        <OverlaysProvider>
          <App />
        </OverlaysProvider>
      </BrowserRouter>
    </PersistGate>
  </Provider>,
  document.getElementById('root'),
);

// If you want your app to work offline and load faster, you can change
// unregister() to register() below. Note this comes with some pitfalls.
// Learn more about service workers: https://bit.ly/CRA-PWA
serviceWorker.unregister();
