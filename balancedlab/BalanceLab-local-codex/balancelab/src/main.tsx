import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { Classroom } from './components/Classroom';
import './styles.css';
import './foundation.css';
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode>{location.pathname==='/classroom'?<Classroom/>:<App/>}</React.StrictMode>);
