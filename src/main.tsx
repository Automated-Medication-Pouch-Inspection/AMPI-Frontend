import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { App } from './app/App';
import { AppProviders } from './contexts/AppProviders';
import './styles/global.css';

// 화면 목록은 App의 <Routes>에 있다. 데이터 라우터로 감싸야 저장하지 않은 입력이 있을 때 이동을 막는 useBlocker를 쓸 수 있다(S-04).
const router = createBrowserRouter([{ path: '*', element: <App /> }]);

createRoot(document.getElementById('root')!).render(<StrictMode><AppProviders><RouterProvider router={router} /></AppProviders></StrictMode>);
