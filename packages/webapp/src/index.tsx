// @ts-nocheck
import 'regenerator-runtime/runtime';
import './wdyr';
import { OverlaysProvider } from '@blueprintjs/core';
import React from 'react';
import ReactDOM from 'react-dom';
import { Provider } from 'react-redux';
import { BrowserRouter } from 'react-router-dom';
import { PersistGate } from 'redux-persist/integration/react';
import '@/services/yup';
import App from '@/components/App';
import { AppLoading } from '@/components/Loading';
import * as serviceWorker from '@/serviceWorker';
import { store, persistor } from '@/store/create-store';

ReactDOM.render(
  <Provider store={store}>
    <PersistGate loading={<AppLoading />} persistor={persistor}>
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
