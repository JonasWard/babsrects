import { ConfigProvider } from 'antd';
import 'antd/dist/antd.variable.min.css';
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import './App.css';
import Workspace from './Components/Workspace';

ConfigProvider.config({ theme: { primaryColor: '#c4512d' } });

ReactDOM.render(
  <React.StrictMode>
    <Workspace />
  </React.StrictMode>,
  document.getElementById('root')
);
